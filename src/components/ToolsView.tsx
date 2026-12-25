import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, Play, Wrench } from 'lucide-react';
import { TOOL_CATALOG } from '../data/seedData.ts';
import type { ToolName } from '../types/agent.ts';

interface ToolsViewProps {
  directToolCounts: Record<ToolName, number>;
  onIncrementToolCount: (tool: ToolName) => void;
}

interface ToolSchemaInfo {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export function ToolsView({ directToolCounts, onIncrementToolCount }: ToolsViewProps) {
  const [activeTool, setActiveTool] = useState<ToolName>('calculator');
  const [schemas, setSchemas] = useState<ToolSchemaInfo[]>([]);
  const [showSchema, setShowSchema] = useState(false);

  // Inputs per tool
  const [calcExpr, setCalcExpr] = useState('(1250 * 1.18) - 15% of 1250');
  const [analysisText, setAnalysisText] = useState(
    'Artificial intelligence agents combine reasoning models with external tool execution to complete multi-step workflows. Accurate tool validation and clear safety boundaries help reduce errors while improving reliability.'
  );
  const [planGoal, setPlanGoal] = useState('Prepare AgentFlow AI College Demo');
  const [planLines, setPlanLines] = useState(
    'Test live Gemini calculator call | high | 30\nRehearse 5-step lifecycle demo | high | 45\nVerify safety guardrails examples | medium | 25\nFormat presentation slides | low | 40'
  );
  const [knowledgeTopic, setKnowledgeTopic] = useState('Model Context and Tool Calling in AI Agents');
  const [timezone, setTimezone] = useState('UTC');

  const [loading, setLoading] = useState(false);
  const [output, setOutput] = useState<unknown>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/tools')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data?.tools)) setSchemas(data.tools);
      })
      .catch(() => {
        // Non-blocking schema fetch
      });
  }, []);

  const currentMeta = TOOL_CATALOG.find((t) => t.id === activeTool)!;
  const currentSchema = schemas.find((s) => s.name === activeTool);

  const handleRun = async () => {
    setLoading(true);
    setError(null);
    setOutput(null);

    let args: Record<string, unknown> = {};
    if (activeTool === 'calculator') {
      args = { expression: calcExpr, description: 'Direct tool test' };
    } else if (activeTool === 'text_analysis') {
      args = { text: analysisText, focus: 'report' };
    } else if (activeTool === 'task_planner') {
      const parsedTasks = planLines
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const parts = line.split('|').map((p) => p.trim());
          const priorityRaw = (parts[1] || 'medium').toLowerCase();
          const priority =
            priorityRaw === 'high' || priorityRaw === 'low' ? priorityRaw : 'medium';
          const mins = Number(parts[2]);
          return {
            title: parts[0],
            priority,
            durationMinutes: Number.isFinite(mins) && mins > 0 ? mins : 30,
          };
        });
      args = { goal: planGoal, tasks: parsedTasks, dailyHours: 3 };
    } else if (activeTool === 'knowledge_query') {
      args = { topic: knowledgeTopic, depth: 'standard' };
    } else if (activeTool === 'get_datetime') {
      args = { timezone };
    }

    try {
      const res = await fetch('/api/tools/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool: activeTool, args }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error || 'Tool execution failed.');
        setDurationMs(data?.durationMs ?? null);
      } else {
        setOutput(data.result);
        setDurationMs(data.durationMs);
        onIncrementToolCount(activeTool);
      }
    } catch {
      setError('Unable to reach server to execute tool.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div className="pb-5 border-b border-slate-200">
        <p className="text-[12.5px] font-medium text-[#4F46E5]">Function Calling Library</p>
        <h1 className="mt-1 font-display text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A]">
          Agent Tools
        </h1>
        <p className="mt-1.5 text-[14px] text-slate-600 max-w-2xl">
          Every tool below executes real server-side TypeScript functions registered via JSON Schema for Gemini function calling. Test any tool directly or let the agent invoke it automatically.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Tool List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
          {TOOL_CATALOG.map((tool) => {
            const isSelected = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => {
                  setActiveTool(tool.id);
                  setOutput(null);
                  setError(null);
                  setDurationMs(null);
                }}
                className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                  isSelected ? 'bg-[#EEF2FF]/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className={`text-[14px] font-semibold ${isSelected ? 'text-[#312E81]' : 'text-[#0F172A]'}`}>
                      {tool.name}
                    </p>
                    <p className="text-[12px] text-slate-500 mt-0.5">
                      {tool.category} · {directToolCounts[tool.id]} direct runs
                    </p>
                  </div>
                  <Wrench className={`h-4 w-4 shrink-0 mt-0.5 ${isSelected ? 'text-[#4F46E5]' : 'text-slate-300'}`} />
                </div>
              </button>
            );
          })}
        </div>

        {/* Interactive Runner */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="pb-4 border-b border-slate-100">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-[19px] font-bold text-[#0F172A]">
                {currentMeta.name}
              </h2>
              <span className="text-[12px] font-mono text-slate-500">{currentMeta.id}</span>
            </div>
            <p className="mt-1.5 text-[13.5px] text-slate-600 leading-relaxed">
              {currentMeta.description}
            </p>
            <p className="mt-1.5 text-[12px] text-slate-500">
              Implementation: <span className="font-medium text-slate-700">{currentMeta.sourceLabel}</span>
            </p>
          </div>

          {/* Dynamic Input Form */}
          <div className="space-y-4">
            {activeTool === 'calculator' && (
              <div>
                <label htmlFor="tool-calc" className="block text-[13px] font-medium text-[#0F172A] mb-1.5">
                  Mathematical Expression
                </label>
                <input
                  id="tool-calc"
                  type="text"
                  value={calcExpr}
                  onChange={(e) => setCalcExpr(e.target.value)}
                  placeholder="e.g. sqrt(225) + 15% of 840"
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 font-mono text-[13.5px] text-[#0F172A] focus:border-[#4F46E5]"
                />
                <p className="mt-1.5 text-[12px] text-slate-500">
                  Supports +, -, *, /, ^, %, factorials (!), parentheses, sqrt, sin, cos, tan, log, ln, round, min, max, pi, e.
                </p>
              </div>
            )}

            {activeTool === 'text_analysis' && (
              <div>
                <label htmlFor="tool-text" className="block text-[13px] font-medium text-[#0F172A] mb-1.5">
                  Text Passage to Analyze
                </label>
                <textarea
                  id="tool-text"
                  rows={5}
                  value={analysisText}
                  onChange={(e) => setAnalysisText(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-[13.5px] text-[#0F172A] focus:border-[#4F46E5]"
                />
              </div>
            )}

            {activeTool === 'task_planner' && (
              <div className="space-y-3">
                <div>
                  <label htmlFor="tool-goal" className="block text-[13px] font-medium text-[#0F172A] mb-1.5">
                    Goal Title
                  </label>
                  <input
                    id="tool-goal"
                    type="text"
                    value={planGoal}
                    onChange={(e) => setPlanGoal(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-[13.5px] text-[#0F172A] focus:border-[#4F46E5]"
                  />
                </div>
                <div>
                  <label htmlFor="tool-tasks" className="block text-[13px] font-medium text-[#0F172A] mb-1.5">
                    Tasks (one per line: title | priority | minutes)
                  </label>
                  <textarea
                    id="tool-tasks"
                    rows={5}
                    value={planLines}
                    onChange={(e) => setPlanLines(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 font-mono text-[12.5px] text-[#0F172A] focus:border-[#4F46E5]"
                  />
                </div>
              </div>
            )}

            {activeTool === 'knowledge_query' && (
              <div>
                <label htmlFor="tool-topic" className="block text-[13px] font-medium text-[#0F172A] mb-1.5">
                  Knowledge Topic
                </label>
                <input
                  id="tool-topic"
                  type="text"
                  value={knowledgeTopic}
                  onChange={(e) => setKnowledgeTopic(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-[13.5px] text-[#0F172A] focus:border-[#4F46E5]"
                />
                <p className="mt-1.5 text-[12px] text-slate-500">
                  Records a provenance disclosure confirming the answer comes from model knowledge rather than a live web search. Run full Q&A in Agent Workspace.
                </p>
              </div>
            )}

            {activeTool === 'get_datetime' && (
              <div>
                <label htmlFor="tool-tz" className="block text-[13px] font-medium text-[#0F172A] mb-1.5">
                  IANA Timezone
                </label>
                <select
                  id="tool-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full sm:w-72 rounded-lg border border-slate-200 px-3.5 py-2.5 text-[13.5px] text-[#0F172A] bg-white focus:border-[#4F46E5]"
                >
                  <option value="UTC">UTC</option>
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="America/New_York">America/New_York (ET)</option>
                  <option value="America/Los_Angeles">America/Los_Angeles (PT)</option>
                  <option value="Europe/London">Europe/London (GMT/BST)</option>
                  <option value="Asia/Tokyo">Asia/Tokyo (JST)</option>
                  <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#4F46E5] text-white text-[13.5px] font-medium hover:bg-[#4338CA] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin-slow" /> : <Play className="h-4 w-4" />}
              Execute Tool
            </button>
          </div>

          {error && (
            <div className="p-3.5 rounded-lg bg-[#FEF2F2] border border-red-200 text-[13px] text-[#991B1B]">
              {error}
            </div>
          )}

          {output !== null && (
            <div className="space-y-2 pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between text-[12px] text-slate-500">
                <span className="font-semibold text-[#0F172A]">Live Execution Output</span>
                {durationMs !== null && <span className="font-mono tabular-nums">{durationMs}ms</span>}
              </div>
              <pre className="p-4 rounded-lg bg-[#0F172A] text-emerald-200 font-mono text-[12px] leading-relaxed overflow-x-auto max-h-80 thin-scroll">
                {JSON.stringify(output, null, 2)}
              </pre>
            </div>
          )}

          {/* Expandable Gemini Function Schema */}
          {currentSchema && (
            <div className="pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowSchema((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-600 hover:text-[#0F172A] cursor-pointer"
              >
                {showSchema ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                {showSchema ? 'Hide' : 'Inspect'} Gemini Function Schema
              </button>
              {showSchema && (
                <pre className="mt-2.5 p-4 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 font-mono text-[11.5px] leading-relaxed overflow-x-auto thin-scroll">
                  {JSON.stringify(currentSchema, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
