import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  Square,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  AGENT_DEFINITIONS,
  EXAMPLE_PROMPTS,
  INITIAL_LIFECYCLE_STEPS,
} from '../data/seedData.ts';
import { streamSsePost } from '../lib/sse.ts';
import { extractQuickSessionFact, formatRelativeTime } from '../lib/storage.ts';
import type {
  AgentId,
  ConcreteAgentId,
  ExecutionRecord,
  LifecycleStep,
  SafetyEvaluation,
  SessionMemoryState,
  StepStatus,
  ToolCallTrace,
} from '../types/agent.ts';
import { MarkdownMessage } from './MarkdownMessage.tsx';

interface WorkspaceViewProps {
  selectedAgent: AgentId;
  onSelectAgent: (agent: AgentId) => void;
  initialPrompt: string;
  onClearInitialPrompt: () => void;
  session: SessionMemoryState;
  onUpdateSession: (updater: (prev: SessionMemoryState) => SessionMemoryState) => void;
  onClearMemory: () => void;
  onNewSession: () => void;
  onRecordExecution: (record: ExecutionRecord) => void;
  onAgentStatusChange: (agentId: ConcreteAgentId, status: 'Active' | 'Idle' | 'Processing') => void;
}

function StepStatusLabel({ status }: { status: StepStatus }) {
  switch (status) {
    case 'processing':
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#4338CA]">
          <Loader2 className="h-3.5 w-3.5 animate-spin-slow" />
          Processing
        </span>
      );
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#15803D]">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Completed
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#B91C1C]">
          <XCircle className="h-3.5 w-3.5" />
          Failed
        </span>
      );
    case 'awaiting_confirmation':
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#B45309]">
          <AlertTriangle className="h-3.5 w-3.5" />
          Awaiting Approval
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] text-slate-500">
          <Clock className="h-3.5 w-3.5 text-slate-400" />
          Pending
        </span>
      );
  }
}

export function WorkspaceView({
  selectedAgent,
  onSelectAgent,
  initialPrompt,
  onClearInitialPrompt,
  session,
  onUpdateSession,
  onClearMemory,
  onNewSession,
  onRecordExecution,
  onAgentStatusChange,
}: WorkspaceViewProps) {
  const [prompt, setPrompt] = useState('');
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<LifecycleStep[]>(INITIAL_LIFECYCLE_STEPS);
  const [toolTrace, setToolTrace] = useState<ToolCallTrace[]>([]);
  const [thoughts, setThoughts] = useState<Array<{ round: number; text: string }>>([]);
  const [activeAgentName, setActiveAgentName] = useState<string | null>(null);
  const [finalResponse, setFinalResponse] = useState<string | null>(null);
  const [usesModelKnowledge, setUsesModelKnowledge] = useState<boolean>(false);
  const [safetyState, setSafetyState] = useState<SafetyEvaluation | null>(null);
  const [pendingConfirmationPrompt, setPendingConfirmationPrompt] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [expandedToolIds, setExpandedToolIds] = useState<Record<string, boolean>>({});
  const [lastDurationMs, setLastDurationMs] = useState<number | null>(null);
  const [showMemoryMobile, setShowMemoryMobile] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
      onClearInitialPrompt();
    }
  }, [initialPrompt, onClearInitialPrompt]);

  const toggleToolExpand = (callId: string) => {
    setExpandedToolIds((prev) => ({ ...prev, [callId]: !prev[callId] }));
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
    setErrorMessage('Task execution cancelled by user.');
    setSteps((prev) =>
      prev.map((s) =>
        s.status === 'processing'
          ? { ...s, status: 'failed', detail: 'Cancelled by user.' }
          : s
      )
    );
    onUpdateSession((prev) => ({ ...prev, activeTaskStatus: 'failed' }));
    AGENT_DEFINITIONS.forEach((a) => onAgentStatusChange(a.id, a.defaultStatus));
  };

  const runTask = async (taskText: string, confirmSensitive = false) => {
    const trimmed = taskText.trim();
    if (!trimmed) {
      setErrorMessage('Please enter a task instruction before running the agent.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setErrorMessage(null);
    setPendingConfirmationPrompt(null);
    setSafetyState(null);
    setFinalResponse(null);
    setUsesModelKnowledge(false);
    setToolTrace([]);
    setThoughts([]);
    setLastDurationMs(null);
    setSteps(INITIAL_LIFECYCLE_STEPS.map((s) => ({ ...s })));

    const quickFact = extractQuickSessionFact(trimmed);
    onUpdateSession((prev) => ({
      ...prev,
      activeTask: trimmed,
      activeTaskStatus: 'processing',
      sessionFacts:
        quickFact && !prev.sessionFacts.includes(quickFact)
          ? [...prev.sessionFacts.slice(-7), quickFact]
          : prev.sessionFacts,
    }));

    const historyForRequest = session.messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    let resolvedAgent: { id: ConcreteAgentId; name: string } = {
      id: selectedAgent === 'auto' ? 'research' : selectedAgent,
      name:
        selectedAgent === 'auto'
          ? 'Research Agent'
          : AGENT_DEFINITIONS.find((a) => a.id === selectedAgent)?.name || 'Research Agent',
    };

    const collectedTools: ToolCallTrace[] = [];
    let latestSafety: SafetyEvaluation | undefined;
    let latestSteps = INITIAL_LIFECYCLE_STEPS.map((s) => ({ ...s }));
    let receivedTerminalEvent = false;
    let timedOut = false;

    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 90_000);

    try {
      await streamSsePost(
        '/api/agent/run',
        {
          prompt: trimmed,
          agentId: selectedAgent,
          confirmSensitive,
          history: historyForRequest,
          sessionFacts: session.sessionFacts,
        },
        (event, raw) => {
          if (event === 'stage') {
            const payload = raw as {
              step: number;
              status: StepStatus;
              detail: string;
              agent?: { id: ConcreteAgentId; name: string };
              timestamp?: string;
            };
            if (payload.agent) {
              resolvedAgent = payload.agent;
              setActiveAgentName(payload.agent.name);
              onAgentStatusChange(payload.agent.id, 'Processing');
            }
            latestSteps = latestSteps.map((s) =>
              s.step === payload.step
                ? { ...s, status: payload.status, detail: payload.detail, timestamp: payload.timestamp }
                : s
            );
            setSteps(latestSteps);
          } else if (event === 'safety') {
            latestSafety = raw as SafetyEvaluation;
            setSafetyState(latestSafety);
          } else if (event === 'thought') {
            const t = raw as { round: number; text: string };
            setThoughts((prev) => [...prev, t]);
          } else if (event === 'tool_call') {
            const call = raw as {
              callId: string;
              name: string;
              args: Record<string, unknown>;
              round: number;
              timestamp: string;
            };
            // Auto-expand first tool call for educational transparency
            setExpandedToolIds((prev) =>
              Object.keys(prev).length === 0 ? { [call.callId]: true } : prev
            );
          } else if (event === 'tool_result') {
            const record = raw as ToolCallTrace;
            collectedTools.push(record);
            setToolTrace([...collectedTools]);
          } else if (event === 'confirmation_required') {
            receivedTerminalEvent = true;
            const payload = raw as { safety: SafetyEvaluation; agent: { id: ConcreteAgentId; name: string } };
            resolvedAgent = payload.agent;
            setActiveAgentName(payload.agent.name);
            setSafetyState(payload.safety);
            setPendingConfirmationPrompt(trimmed);
            onUpdateSession((prev) => ({ ...prev, activeTaskStatus: 'awaiting_confirmation' }));
            onAgentStatusChange(resolvedAgent.id, 'Active');
          } else if (event === 'blocked') {
            receivedTerminalEvent = true;
            const payload = raw as { safety: SafetyEvaluation; agent: { id: ConcreteAgentId; name: string }; durationMs: number };
            resolvedAgent = payload.agent;
            setSafetyState(payload.safety);
            setLastDurationMs(payload.durationMs);
            onUpdateSession((prev) => ({ ...prev, activeTaskStatus: 'blocked' }));
            onAgentStatusChange(resolvedAgent.id, 'Active');
            onRecordExecution({
              id: `live-${Date.now()}`,
              task: trimmed,
              agentId: resolvedAgent.id,
              agentName: resolvedAgent.name,
              toolsCalled: [],
              status: 'Blocked',
              origin: 'live',
              timestamp: new Date().toISOString(),
              durationMs: payload.durationMs,
              finalResult: payload.safety.summary,
              steps: latestSteps,
              safety: payload.safety,
            });
          } else if (event === 'final') {
            receivedTerminalEvent = true;
            const payload = raw as {
              agent: { id: ConcreteAgentId; name: string };
              response: string;
              toolCalls: ToolCallTrace[];
              safety: SafetyEvaluation;
              usesModelKnowledge: boolean;
              durationMs: number;
              completedAt: string;
            };
            resolvedAgent = payload.agent;
            setActiveAgentName(payload.agent.name);
            setFinalResponse(payload.response);
            setUsesModelKnowledge(payload.usesModelKnowledge);
            setLastDurationMs(payload.durationMs);
            onAgentStatusChange(resolvedAgent.id, 'Active');

            const userMsg = {
              id: `u-${Date.now()}`,
              role: 'user' as const,
              content: trimmed,
              timestamp: new Date().toISOString(),
            };
            const assistantMsg = {
              id: `a-${Date.now() + 1}`,
              role: 'assistant' as const,
              content: payload.response,
              agentName: payload.agent.name,
              toolsUsed: payload.toolCalls.map((tc) => tc.name),
              usesModelKnowledge: payload.usesModelKnowledge,
              timestamp: payload.completedAt,
            };

            onUpdateSession((prev) => ({
              ...prev,
              messages: [...prev.messages, userMsg, assistantMsg].slice(-24),
              activeTaskStatus: 'completed',
            }));

            onRecordExecution({
              id: `live-${Date.now()}`,
              task: trimmed,
              agentId: payload.agent.id,
              agentName: payload.agent.name,
              toolsCalled: payload.toolCalls.map((tc) => tc.name),
              status: 'Completed',
              origin: 'live',
              timestamp: payload.completedAt,
              durationMs: payload.durationMs,
              finalResult: payload.response,
              steps: latestSteps,
              toolTrace: payload.toolCalls,
              safety: payload.safety ?? latestSafety,
              usesModelKnowledge: payload.usesModelKnowledge,
            });
          } else if (event === 'error') {
            receivedTerminalEvent = true;
            const err = raw as { message?: string };
            const msg = err?.message || 'Agent execution encountered an error.';
            setErrorMessage(msg);
            onUpdateSession((prev) => ({ ...prev, activeTaskStatus: 'failed' }));
            setSteps((prev) =>
              prev.map((s) =>
                s.status === 'processing' ? { ...s, status: 'failed', detail: msg } : s
              )
            );
            onAgentStatusChange(resolvedAgent.id, 'Active');
          }
        },
        controller.signal
      );

      if (!receivedTerminalEvent) {
        const msg =
          'The connection closed before Gemini finished returning a final response. Please retry your task.';
        setErrorMessage(msg);
        onUpdateSession((prev) => ({ ...prev, activeTaskStatus: 'failed' }));
        setSteps((prev) =>
          prev.map((s) =>
            s.status === 'processing' ? { ...s, status: 'failed', detail: msg } : s
          )
        );
        onAgentStatusChange(resolvedAgent.id, 'Active');
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError' && !timedOut) return;
      const message = timedOut
        ? 'The agent request timed out after 90 seconds while waiting for Gemini. Please retry.'
        : err instanceof Error
          ? err.message
          : 'Unable to reach AgentFlow AI server.';
      setErrorMessage(message);
      onUpdateSession((prev) => ({ ...prev, activeTaskStatus: 'failed' }));
      setSteps((prev) =>
        prev.map((s) => (s.status === 'processing' ? { ...s, status: 'failed', detail: message } : s))
      );
      onAgentStatusChange(resolvedAgent.id, 'Active');
    } finally {
      window.clearTimeout(timeoutId);
      setRunning(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-[12.5px] font-medium text-[#4F46E5]">Live Execution</p>
          <h1 className="mt-1 font-display text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A]">
            AI Agent Workspace
          </h1>
          <p className="mt-1.5 text-[14px] text-slate-600">
            Submit a natural-language task to watch Gemini understand the objective, call real tools, process results, and respond.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowMemoryMobile((v) => !v)}
          className="xl:hidden px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-[13px] font-medium text-[#0F172A] hover:bg-slate-50 whitespace-nowrap self-start cursor-pointer"
        >
          {showMemoryMobile ? 'Hide' : 'Show'} Session Memory ({session.messages.length})
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Main Area */}
        <div className="xl:col-span-8 space-y-6">
          {/* Input Composer */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <label htmlFor="agent-task-input" className="text-[13.5px] font-semibold text-[#0F172A]">
                Task Instruction
              </label>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                {[
                  { id: 'auto' as AgentId, label: 'Auto' },
                  { id: 'research' as AgentId, label: 'Research' },
                  { id: 'productivity' as AgentId, label: 'Productivity' },
                  { id: 'data_analysis' as AgentId, label: 'Data Analysis' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectAgent(opt.id)}
                    className={`px-2.5 py-1 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedAgent === opt.id
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              id="agent-task-input"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !running) {
                  void runTask(prompt);
                }
              }}
              placeholder="Describe what you want the agent to do (e.g., calculate 18% of 2450, organize study tasks, analyze a paragraph, or explain an AI topic)..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-3 text-[14px] text-[#0F172A] placeholder:text-slate-400 focus:bg-white focus:border-[#4F46E5] transition-colors resize-y min-h-[96px]"
            />

            {/* Quick Example Starters */}
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px]">
              <span className="text-slate-400 font-medium">Examples:</span>
              {EXAMPLE_PROMPTS.map((ex) => (
                <button
                  key={ex.title}
                  type="button"
                  onClick={() => {
                    setPrompt(ex.prompt);
                    onSelectAgent(ex.agent);
                  }}
                  className="text-slate-600 hover:text-[#4F46E5] underline decoration-slate-200 hover:decoration-[#4F46E5] underline-offset-2 transition-colors cursor-pointer"
                >
                  {ex.title}
                </button>
              ))}
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12px] text-slate-500">
                Press Ctrl/Cmd + Enter to run · Powered by Gemini function calling
              </p>
              <div className="flex items-center gap-2.5">
                {running ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-[13px] font-medium text-[#0F172A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <Square className="h-3.5 w-3.5" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void runTask(prompt)}
                    disabled={!prompt.trim()}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#4F46E5] text-white text-[13.5px] font-medium hover:bg-[#4338CA] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Run Agent
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Safety Confirmation Banner */}
          {pendingConfirmationPrompt && safetyState && (
            <div className="bg-[#FFFBEB] border border-amber-200 rounded-xl p-5 space-y-3">
              <div className="flex items-start gap-3">
                <ShieldAlert className="h-5 w-5 text-[#B45309] shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-[15px] font-bold text-[#78350F]">
                    Human Confirmation Required
                  </h3>
                  <p className="mt-1 text-[13.5px] text-[#92400E] leading-relaxed">
                    {safetyState.detectedReasons.join(' ')} {safetyState.recommendation}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 pl-8">
                <button
                  type="button"
                  onClick={() => void runTask(pendingConfirmationPrompt, true)}
                  className="px-4 py-2 rounded-lg bg-[#B45309] text-white text-[13px] font-medium hover:bg-[#92400E] transition-colors cursor-pointer"
                >
                  Proceed with Safe Draft Only
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingConfirmationPrompt(null);
                    setSteps(INITIAL_LIFECYCLE_STEPS);
                    onUpdateSession((prev) => ({ ...prev, activeTaskStatus: 'idle' }));
                  }}
                  className="px-4 py-2 rounded-lg border border-amber-300 bg-white text-[13px] font-medium text-[#78350F] hover:bg-amber-50 transition-colors cursor-pointer"
                >
                  Cancel Request
                </button>
              </div>
            </div>
          )}

          {/* Blocked Banner */}
          {safetyState?.blocked && (
            <div className="bg-[#FEF2F2] border border-red-200 rounded-xl p-5 flex items-start gap-3">
              <ShieldAlert className="h-5 w-5 text-[#B91C1C] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-[15px] font-bold text-[#7F1D1D]">
                  Request Blocked by Safety Validation
                </h3>
                <p className="mt-1 text-[13.5px] text-[#991B1B] leading-relaxed">
                  {safetyState.detectedReasons.join(' ')} {safetyState.recommendation}
                </p>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {errorMessage && (
            <div className="bg-[#FEF2F2] border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13.5px] text-[#991B1B]">
              <div className="flex items-start gap-3">
                <XCircle className="h-4.5 w-4.5 text-[#B91C1C] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#7F1D1D]">Execution Error</p>
                  <p className="mt-0.5">{errorMessage}</p>
                </div>
              </div>
              {!running && (session.activeTask || prompt.trim()) && (
                <button
                  type="button"
                  onClick={() => void runTask(prompt.trim() || session.activeTask || '')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-300 bg-white text-[12.5px] font-medium text-[#7F1D1D] hover:bg-red-50 transition-colors shrink-0 self-start sm:self-center cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Retry
                </button>
              )}
            </div>
          )}

          {/* 5-Step Agent Lifecycle Progress */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
              <div>
                <h2 className="font-display text-[16.5px] font-bold text-[#0F172A]">
                  Agent Execution Lifecycle
                </h2>
                <p className="text-[12.5px] text-slate-500 mt-0.5">
                  {activeAgentName
                    ? `Active agent: ${activeAgentName}${lastDurationMs ? ` · Completed in ${(lastDurationMs / 1000).toFixed(1)}s` : ''}`
                    : 'Live step-by-step progress across all five agent stages'}
                </p>
              </div>
            </div>

            <ol className="mt-4 divide-y divide-slate-100">
              {steps.map((s) => (
                <li key={s.step} className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-md font-mono text-[11.5px] font-semibold shrink-0 ${
                        s.status === 'completed'
                          ? 'bg-[#ECFDF5] text-[#15803D]'
                          : s.status === 'processing'
                            ? 'bg-[#EEF2FF] text-[#4338CA]'
                            : s.status === 'failed'
                              ? 'bg-[#FEF2F2] text-[#B91C1C]'
                              : s.status === 'awaiting_confirmation'
                                ? 'bg-[#FFFBEB] text-[#B45309]'
                                : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {s.step}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[#0F172A]">
                        Step {s.step} — {s.title}
                      </p>
                      <p className="text-[13px] text-slate-600 mt-0.5 leading-snug">{s.detail}</p>
                    </div>
                  </div>
                  <div className="pl-9 sm:pl-4 shrink-0">
                    <StepStatusLabel status={s.status} />
                  </div>
                </li>
              ))}
            </ol>

            {/* Optional model thought summaries if returned */}
            {thoughts.length > 0 && (
              <div className="mt-4 pt-4 border-t border-slate-100">
                <p className="text-[12px] font-semibold text-slate-500 mb-2">Reasoning Notes</p>
                <div className="space-y-2">
                  {thoughts.map((th, idx) => (
                    <p key={idx} className="text-[12.5px] text-slate-600 bg-slate-50 rounded-lg px-3.5 py-2.5 leading-relaxed">
                      <span className="font-mono text-[11px] text-slate-400 mr-2">Round {th.round}</span>
                      {th.text}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Tool Usage Trace */}
          {toolTrace.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-[16px] font-bold text-[#0F172A]">
                    Tool Call Trace
                  </h2>
                  <p className="text-[12.5px] text-slate-500">
                    {toolTrace.length} real server-side function execution{toolTrace.length === 1 ? '' : 's'} invoked by Gemini
                  </p>
                </div>
              </div>
              <div className="divide-y divide-slate-100">
                {toolTrace.map((call) => {
                  const isExpanded = Boolean(expandedToolIds[call.callId]);
                  return (
                    <div key={call.callId}>
                      <button
                        type="button"
                        onClick={() => toggleToolExpand(call.callId)}
                        className="w-full px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Wrench className="h-4 w-4 text-[#4F46E5] shrink-0" />
                          <span className="font-mono text-[13px] font-semibold text-[#0F172A]">
                            {call.name}
                          </span>
                          <span className="text-[12px] text-slate-500 tabular-nums">
                            Round {call.round} · {call.durationMs}ms ·{' '}
                            <span className={call.status === 'failed' ? 'text-[#B91C1C]' : 'text-[#15803D]'}>
                              {call.status === 'failed' ? 'Failed' : 'Completed'}
                            </span>
                          </span>
                        </div>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                        )}
                      </button>

                      {isExpanded && (
                        <div className="px-6 pb-5 pt-1 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/40">
                          <div>
                            <p className="text-[11.5px] font-semibold text-slate-500 mb-1.5">
                              Function Arguments
                            </p>
                            <pre className="p-3 rounded-lg bg-[#0F172A] text-slate-100 font-mono text-[11.5px] leading-relaxed overflow-x-auto max-h-56 thin-scroll">
                              {JSON.stringify(call.args, null, 2)}
                            </pre>
                          </div>
                          <div>
                            <p className="text-[11.5px] font-semibold text-slate-500 mb-1.5">
                              {call.error ? 'Tool Error Output' : 'Tool Result Output'}
                            </p>
                            <pre className="p-3 rounded-lg bg-[#0F172A] text-emerald-200 font-mono text-[11.5px] leading-relaxed overflow-x-auto max-h-56 thin-scroll">
                              {JSON.stringify(call.error ? { error: call.error } : call.result, null, 2)}
                            </pre>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Final Response */}
          {finalResponse && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="font-display text-[17px] font-bold text-[#0F172A]">
                    Final Agent Response
                  </h2>
                  <p className="text-[12.5px] text-slate-500 mt-0.5 tabular-nums">
                    {activeAgentName} · {toolTrace.length} tool call{toolTrace.length === 1 ? '' : 's'}
                    {lastDurationMs ? ` · ${(lastDurationMs / 1000).toFixed(1)}s` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void runTask(session.activeTask || prompt)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Re-run
                </button>
              </div>

              {usesModelKnowledge && (
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-slate-50 text-[12.5px] text-slate-600">
                  <Info className="h-4 w-4 text-[#2563EB] shrink-0 mt-0.5" />
                  <span>
                    Source disclosure: Portions of this answer rely on Gemini’s built-in model knowledge rather than a live web search. Verify time-sensitive details independently.
                  </span>
                </div>
              )}

              <MarkdownMessage content={finalResponse} />
            </section>
          )}
        </div>

        {/* Right Panel: Session Memory */}
        <aside className={`xl:col-span-4 space-y-4 ${showMemoryMobile ? 'block' : 'hidden xl:block'}`}>
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5 xl:sticky xl:top-20">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-display text-[15.5px] font-bold text-[#0F172A]">
                  Session Memory
                </h2>
                <p className="text-[12px] text-slate-500 mt-0.5 font-mono">
                  {session.sessionId} · {session.messages.length} messages
                </p>
              </div>
            </div>

            {/* Active Task State */}
            <div className="space-y-1.5">
              <p className="text-[12px] font-semibold text-slate-500">Active Task State</p>
              <p className="text-[13px] text-[#0F172A] leading-snug">
                {session.activeTask || 'No active task yet.'}
              </p>
              <p className="text-[12px] text-slate-500 capitalize">
                Status: <span className="font-medium text-slate-700">{session.activeTaskStatus.replace('_', ' ')}</span>
              </p>
            </div>

            {/* Remembered Facts */}
            {session.sessionFacts.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-1.5">
                <p className="text-[12px] font-semibold text-slate-500">Session Notes</p>
                <ul className="space-y-1 text-[12.5px] text-slate-600 list-disc pl-4">
                  {session.sessionFacts.map((fact, idx) => (
                    <li key={idx}>{fact}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Conversation History */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <p className="text-[12px] font-semibold text-slate-500">Previous Messages</p>
              {session.messages.length === 0 ? (
                <p className="text-[12.5px] text-slate-500 leading-relaxed">
                  Conversation turns appear here so the agent remembers context during this browser session.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1 thin-scroll">
                  {session.messages.slice(-8).map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-lg px-3 py-2 text-[12.5px] ${
                        msg.role === 'user'
                          ? 'bg-[#EEF2FF] text-[#1E1B4B]'
                          : 'bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mb-1">
                        <span className="font-semibold">
                          {msg.role === 'user' ? 'You' : msg.agentName || 'Agent'}
                        </span>
                        <span className="tabular-nums">{formatRelativeTime(msg.timestamp)}</span>
                      </div>
                      <p className="line-clamp-3 leading-relaxed">{msg.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Memory Controls */}
            <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={onClearMemory}
                disabled={session.messages.length === 0 && !session.activeTask}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Memory
              </button>
              <button
                type="button"
                onClick={() => {
                  onNewSession();
                  setSteps(INITIAL_LIFECYCLE_STEPS);
                  setFinalResponse(null);
                  setToolTrace([]);
                  setThoughts([]);
                  setSafetyState(null);
                  setErrorMessage(null);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F172A] text-white text-[12.5px] font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                New Session
              </button>
            </div>
            <p className="text-[11.5px] text-slate-400 leading-relaxed">
              Short-term memory uses browser sessionStorage only and is not permanently stored on a server.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
