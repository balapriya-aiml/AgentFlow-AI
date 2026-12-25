import { useRef, useState } from 'react';
import {
  ArrowDown,
  CheckCircle2,
  Clock,
  Loader2,
  Play,
  Square,
  XCircle,
} from 'lucide-react';
import { WORKFLOW_TEMPLATES } from '../data/seedData.ts';
import { streamSsePost } from '../lib/sse.ts';
import type {
  ConcreteAgentId,
  ExecutionRecord,
  StepStatus,
  WorkflowLogEntry,
  WorkflowResult,
  WorkflowStageState,
} from '../types/agent.ts';
import { MarkdownMessage } from './MarkdownMessage.tsx';

interface WorkflowsViewProps {
  onRecordExecution: (record: ExecutionRecord) => void;
}

const INITIAL_STAGES: WorkflowStageState[] = [
  { key: 'request', label: 'User Request', subtitle: 'Capture workflow objective', status: 'pending', detail: 'Waiting to start.' },
  { key: 'analysis', label: 'AI Analysis', subtitle: 'Classify intent & plan JSON structure', status: 'pending', detail: 'Pending.' },
  { key: 'planning', label: 'Task Planning', subtitle: 'Organize subtasks via task_planner', status: 'pending', detail: 'Pending.' },
  { key: 'selection', label: 'Tool Selection', subtitle: 'Gemini selects required function calls', status: 'pending', detail: 'Pending.' },
  { key: 'execution', label: 'Tool Execution', subtitle: 'Run authorized server functions', status: 'pending', detail: 'Pending.' },
  { key: 'processing', label: 'Result Processing', subtitle: 'Verify structured outputs', status: 'pending', detail: 'Pending.' },
  { key: 'response', label: 'Final Response', subtitle: 'Synthesize final deliverable', status: 'pending', detail: 'Pending.' },
];

export function WorkflowsView({ onRecordExecution }: WorkflowsViewProps) {
  const [selectedTemplateId, setSelectedTemplateId] = useState(WORKFLOW_TEMPLATES[0].id);
  const [goal, setGoal] = useState(WORKFLOW_TEMPLATES[0].goal);
  const [stages, setStages] = useState<WorkflowStageState[]>(INITIAL_STAGES);
  const [logs, setLogs] = useState<WorkflowLogEntry[]>([]);
  const [result, setResult] = useState<WorkflowResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const selectTemplate = (id: string) => {
    setSelectedTemplateId(id);
    const tpl = WORKFLOW_TEMPLATES.find((t) => t.id === id);
    if (tpl) setGoal(tpl.goal);
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
    setStages((prev) =>
      prev.map((st) =>
        st.status === 'processing'
          ? { ...st, status: 'failed', detail: 'Stopped by user.' }
          : st
      )
    );
    setError('Workflow stopped by user.');
  };

  const handleStartWorkflow = async () => {
    const trimmed = goal.trim();
    if (!trimmed) {
      setError('Please enter a workflow goal before starting.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const tpl = WORKFLOW_TEMPLATES.find((t) => t.id === selectedTemplateId);
    const templateName = tpl ? tpl.name : 'Custom Automation Workflow';

    setRunning(true);
    setError(null);
    setResult(null);
    setLogs([]);
    setStages(INITIAL_STAGES.map((s) => ({ ...s })));

    let receivedTerminal = false;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 90_000);

    try {
      await streamSsePost(
        '/api/workflow/run',
        { goal: trimmed, templateName },
        (event, raw) => {
          if (event === 'wf_stage') {
            const payload = raw as {
              key: WorkflowStageState['key'];
              status: StepStatus;
              detail: string;
              data?: unknown;
            };
            setStages((prev) =>
              prev.map((st) =>
                st.key === payload.key
                  ? { ...st, status: payload.status, detail: payload.detail, data: payload.data }
                  : st
              )
            );
          } else if (event === 'log') {
            setLogs((prev) => [...prev, raw as WorkflowLogEntry]);
          } else if (event === 'wf_complete') {
            receivedTerminal = true;
            const payload = raw as WorkflowResult;
            setResult(payload);
            const toolNames = Array.from(new Set(['task_planner', ...payload.toolCalls.map((c) => c.name)]));
            onRecordExecution({
              id: `wf-${Date.now()}`,
              task: `${payload.templateName}: ${payload.goal.slice(0, 72)}`,
              agentId: payload.agent.id as ConcreteAgentId,
              agentName: payload.agent.name,
              toolsCalled: toolNames,
              status: 'Workflow Completed',
              origin: 'live',
              timestamp: payload.completedAt,
              durationMs: payload.durationMs,
              finalResult: payload.response,
              usesModelKnowledge: toolNames.includes('knowledge_query'),
            });
          } else if (event === 'error') {
            receivedTerminal = true;
            const err = raw as { message?: string };
            const msg = err?.message || 'Workflow execution failed.';
            setError(msg);
            setStages((prev) =>
              prev.map((st) =>
                st.status === 'processing' ? { ...st, status: 'failed', detail: msg } : st
              )
            );
          }
        },
        controller.signal
      );

      if (!receivedTerminal) {
        const msg = 'The connection closed before the workflow completed. Please retry.';
        setError(msg);
        setStages((prev) =>
          prev.map((st) =>
            st.status === 'processing' ? { ...st, status: 'failed', detail: msg } : st
          )
        );
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError' && !timedOut) return;
      const msg = timedOut
        ? 'Workflow timed out after 90 seconds. Please retry.'
        : err instanceof Error
          ? err.message
          : 'Unable to execute workflow.';
      setError(msg);
      setStages((prev) =>
        prev.map((st) =>
          st.status === 'processing' ? { ...st, status: 'failed', detail: msg } : st
        )
      );
    } finally {
      window.clearTimeout(timeoutId);
      setRunning(false);
      abortRef.current = null;
    }
  };

  const completedCount = stages.filter((s) => s.status === 'completed').length;

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div className="pb-5 border-b border-slate-200">
        <p className="text-[12.5px] font-medium text-[#4F46E5]">Multi-Step Automation</p>
        <h1 className="mt-1 font-display text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A]">
          Workflow Builder
        </h1>
        <p className="mt-1.5 text-[14px] text-slate-600 max-w-2xl">
          Run a real sequential 7-stage automation pipeline powered by Gemini structured JSON planning and live server-side function calling.
        </p>
      </div>

      {/* Template + Goal Composer */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {WORKFLOW_TEMPLATES.map((tpl) => {
            const active = selectedTemplateId === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => selectTemplate(tpl.id)}
                className={`text-left rounded-lg border p-4 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#4F46E5] bg-[#EEF2FF]/50'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <p className="text-[13.5px] font-semibold text-[#0F172A]">{tpl.name}</p>
                <p className="mt-1 text-[12px] text-slate-500 leading-relaxed">{tpl.description}</p>
              </button>
            );
          })}
        </div>

        <div>
          <label htmlFor="wf-goal" className="block text-[13px] font-semibold text-[#0F172A] mb-1.5">
            Workflow Objective
          </label>
          <textarea
            id="wf-goal"
            rows={2}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-2.5 text-[14px] text-[#0F172A] focus:bg-white focus:border-[#4F46E5]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[12.5px] text-slate-500 tabular-nums">
            Progress: <span className="font-semibold text-[#0F172A]">{completedCount} / 7</span> stages completed
          </p>
          {running ? (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-[13px] font-medium text-[#0F172A] hover:bg-slate-50 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5" />
              Stop Workflow
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleStartWorkflow()}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#4F46E5] text-white text-[13.5px] font-medium hover:bg-[#4338CA] transition-colors cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              Start Workflow
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="bg-[#FEF2F2] border border-red-200 rounded-xl p-4 text-[13.5px] text-[#991B1B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <XCircle className="h-4.5 w-4.5 shrink-0" />
            <span>{error}</span>
          </div>
          {!running && (
            <button
              type="button"
              onClick={() => void handleStartWorkflow()}
              className="px-3.5 py-1.5 rounded-lg border border-red-300 bg-white text-[12.5px] font-medium text-[#7F1D1D] hover:bg-red-50 transition-colors shrink-0 self-start sm:self-center cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Pipeline + Execution Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-[16.5px] font-bold text-[#0F172A] mb-4">
            Sequential Workflow Pipeline
          </h2>

          <div className="space-y-1">
            {stages.map((st, idx) => (
              <div key={st.key}>
                <div className="flex items-start justify-between gap-4 py-3 px-4 rounded-lg border border-slate-100 bg-slate-50/40">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="font-mono text-[11.5px] font-semibold text-slate-400 mt-0.5 tabular-nums">
                      0{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[#0F172A]">{st.label}</p>
                      <p className="text-[12.5px] text-slate-600 mt-0.5">{st.detail}</p>
                    </div>
                  </div>
                  <span className="text-[12px] font-medium shrink-0 mt-0.5 inline-flex items-center gap-1.5">
                    {st.status === 'processing' && (
                      <span className="text-[#4338CA] inline-flex items-center gap-1">
                        <Loader2 className="h-3.5 w-3.5 animate-spin-slow" />
                        Running
                      </span>
                    )}
                    {st.status === 'completed' && (
                      <span className="text-[#15803D] inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Done
                      </span>
                    )}
                    {st.status === 'failed' && (
                      <span className="text-[#B91C1C] inline-flex items-center gap-1">
                        <XCircle className="h-3.5 w-3.5" />
                        Failed
                      </span>
                    )}
                    {st.status === 'pending' && (
                      <span className="text-slate-400 inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        Pending
                      </span>
                    )}
                  </span>
                </div>
                {idx < stages.length - 1 && (
                  <div className="flex justify-center py-0.5">
                    <ArrowDown className="h-3.5 w-3.5 text-slate-300" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Live Execution Logs */}
        <section className="lg:col-span-5 bg-[#0F172A] rounded-xl p-5 text-slate-100">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <h2 className="font-display text-[15px] font-bold text-white">Execution Logs</h2>
            <span className="text-[11.5px] font-mono text-slate-400 tabular-nums">
              {logs.length} event{logs.length === 1 ? '' : 's'}
            </span>
          </div>

          {logs.length === 0 ? (
            <p className="py-8 text-[12.5px] text-slate-400 text-center">
              Click “Start Workflow” to stream live step-by-step execution events.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5 max-h-[420px] overflow-y-auto pr-1 thin-scroll font-mono text-[11.5px] leading-relaxed">
              {logs.map((entry) => (
                <li key={entry.id} className="space-y-0.5">
                  <div className="flex items-center gap-2 text-[10.5px] text-slate-400 tabular-nums">
                    <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                    <span>·</span>
                    <span
                      className={
                        entry.level === 'error'
                          ? 'text-red-400'
                          : entry.level === 'warning'
                            ? 'text-amber-300'
                            : entry.level === 'success'
                              ? 'text-emerald-400'
                              : 'text-indigo-300'
                      }
                    >
                      {entry.stepKey}
                    </span>
                  </div>
                  <p className="text-slate-200">{entry.message}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Final Workflow Deliverable */}
      {result && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-100">
            <h2 className="font-display text-[17px] font-bold text-[#0F172A]">
              Workflow Output — {result.templateName}
            </h2>
            <span className="text-[12.5px] text-slate-500 tabular-nums">
              {result.agent.name} · {(result.durationMs / 1000).toFixed(1)}s · {result.toolCalls.length + 1} tool calls
            </span>
          </div>
          <MarkdownMessage content={result.response} />
        </section>
      )}
    </div>
  );
}
