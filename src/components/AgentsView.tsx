import { CheckCircle2, Clock, Loader2, Play } from 'lucide-react';
import { AGENT_DEFINITIONS } from '../data/seedData.ts';
import type { AgentStatus, ConcreteAgentId, ExecutionRecord } from '../types/agent.ts';

interface AgentsViewProps {
  agentStatuses: Record<ConcreteAgentId, AgentStatus>;
  history: ExecutionRecord[];
  onRunAgent: (agentId: ConcreteAgentId, samplePrompt: string) => void;
}

export function AgentsView({ agentStatuses, history, onRunAgent }: AgentsViewProps) {
  return (
    <div className="space-y-6 animate-fade-in-up">
      <div className="pb-5 border-b border-slate-200">
        <p className="text-[12.5px] font-medium text-[#4F46E5]">Agent Directory</p>
        <h1 className="mt-1 font-display text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A]">
          Specialized AI Agents
        </h1>
        <p className="mt-1.5 text-[14px] text-slate-600 max-w-2xl">
          Each agent uses tailored system instructions and preferred tool declarations powered by Gemini function calling. Select any agent to launch a live task in the Workspace.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {AGENT_DEFINITIONS.map((agent) => {
          const status = agentStatuses[agent.id];
          const liveCount = history.filter((r) => r.agentId === agent.id && r.origin === 'live').length;
          const demoCount = history.filter((r) => r.agentId === agent.id && r.origin === 'demo').length;

          return (
            <article
              key={agent.id}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-[19px] font-bold text-[#0F172A]">
                      {agent.name}
                    </h2>
                    <p className="text-[12.5px] text-slate-500 mt-0.5">{agent.shortRole}</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium shrink-0 mt-1">
                    {status === 'Processing' ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 text-[#4F46E5] animate-spin-slow" />
                        <span className="text-[#4338CA]">Processing</span>
                      </>
                    ) : status === 'Active' ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" />
                        <span className="text-[#15803D]">Active</span>
                      </>
                    ) : (
                      <>
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        <span className="text-slate-600">Idle</span>
                      </>
                    )}
                  </span>
                </div>

                <p className="mt-4 text-[13.5px] text-slate-600 leading-relaxed">
                  {agent.description}
                </p>

                <div className="mt-5 pt-4 border-t border-slate-100">
                  <p className="text-[12px] font-semibold text-slate-500 mb-2">Capabilities</p>
                  <ul className="space-y-1.5 text-[13px] text-slate-700">
                    {agent.capabilities.map((cap) => (
                      <li key={cap} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1 w-1 rounded-full bg-[#4F46E5] shrink-0" />
                        <span>{cap}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 space-y-1 text-[12px] text-slate-500">
                  <p>
                    Preferred tools:{' '}
                    <span className="font-mono text-slate-700">{agent.preferredTools.join(', ')}</span>
                  </p>
                  <p className="tabular-nums">
                    Recorded runs: <span className="font-medium text-slate-700">{liveCount} live</span> · {demoCount} demo
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onRunAgent(agent.id, agent.samplePrompt)}
                className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F172A] text-white text-[13.5px] font-medium hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                Run Agent
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
