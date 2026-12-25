import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Plus,
  Wrench,
} from 'lucide-react';
import { AGENT_DEFINITIONS } from '../data/seedData.ts';
import { formatRelativeTime } from '../lib/storage.ts';
import type {
  AgentStatus,
  ConcreteAgentId,
  ExecutionRecord,
  NavPage,
  ToolName,
} from '../types/agent.ts';

interface DashboardViewProps {
  history: ExecutionRecord[];
  directToolCounts: Record<ToolName, number>;
  agentStatuses: Record<ConcreteAgentId, AgentStatus>;
  onNavigate: (page: NavPage) => void;
  onStartAgent: (agentId: ConcreteAgentId, prompt?: string) => void;
  onSelectRecord: (record: ExecutionRecord) => void;
}

export function DashboardView({
  history,
  directToolCounts,
  agentStatuses,
  onNavigate,
  onStartAgent,
  onSelectRecord,
}: DashboardViewProps) {
  const liveRecords = history.filter((r) => r.origin === 'live');
  const demoRecords = history.filter((r) => r.origin === 'demo');

  const completedTasks = history.filter(
    (r) => r.status === 'Completed' || r.status === 'Workflow Completed'
  ).length;
  const liveCompletedTasks = liveRecords.filter(
    (r) => r.status === 'Completed' || r.status === 'Workflow Completed'
  ).length;

  const historyToolCalls = history.reduce((sum, r) => sum + r.toolsCalled.length, 0);
  const directCallsTotal = Object.values(directToolCounts).reduce((a, b) => a + b, 0);
  const totalToolCalls = historyToolCalls + directCallsTotal;

  const successfulWorkflows = history.filter((r) => r.status === 'Workflow Completed').length;
  const liveWorkflows = liveRecords.filter((r) => r.status === 'Workflow Completed').length;

  const kpis = [
    {
      label: 'Total Agents',
      value: AGENT_DEFINITIONS.length,
      sub: `${Object.values(agentStatuses).filter((s) => s === 'Active' || s === 'Processing').length} active right now`,
    },
    {
      label: 'Tasks Completed',
      value: completedTasks,
      sub: `${liveCompletedTasks} live · ${demoRecords.filter((r) => r.status !== 'Failed').length} demo`,
    },
    {
      label: 'Tool Calls',
      value: totalToolCalls,
      sub: `${directCallsTotal} direct · ${historyToolCalls} by agents`,
    },
    {
      label: 'Successful Workflows',
      value: successfulWorkflows,
      sub: `${liveWorkflows} live · ${demoRecords.filter((r) => r.status === 'Workflow Completed').length} demo`,
    },
  ];

  // Build agent performance counts (demo vs live)
  const performance = AGENT_DEFINITIONS.map((agent) => {
    const live = liveRecords.filter((r) => r.agentId === agent.id).length;
    const demo = demoRecords.filter((r) => r.agentId === agent.id).length;
    const total = live + demo;
    const tools = history
      .filter((r) => r.agentId === agent.id)
      .reduce((acc, r) => acc + r.toolsCalled.length, 0);
    return { id: agent.id, name: agent.name, shortName: agent.name.replace(' Agent', ''), live, demo, total, tools };
  });

  const maxPerf = Math.max(4, ...performance.map((p) => p.total));
  const recentRecords = history.slice(0, 6);

  return (
    <div className="space-y-8 animate-fade-in-up">
      {/* Top hero intro strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="max-w-2xl">
          <p className="text-[12.5px] font-medium text-[#4F46E5]">Overview</p>
          <h1 className="mt-1 font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#0F172A] leading-tight text-balance">
            Autonomous Agent Operations
          </h1>
          <p className="mt-2 text-[14.5px] text-slate-600 leading-relaxed">
            Monitor live task executions, tool invocations, and sequential automation workflows. Initial rows are labeled Demo so you can cleanly separate sample baseline data from real Gemini runs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('workspace')}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#4F46E5] text-white text-[13.5px] font-medium hover:bg-[#4338CA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          New Task
        </button>
      </div>

      {/* 4 Statistics Cards */}
      <section aria-label="Platform statistics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="bg-white border border-slate-200 rounded-xl px-5 py-5 flex flex-col justify-between"
          >
            <p className="text-[13px] font-medium text-slate-500">{item.label}</p>
            <p className="mt-2.5 font-display text-[32px] font-bold tracking-tight text-[#0F172A] tabular-nums leading-none">
              {item.value}
            </p>
            <p className="mt-3 text-[12px] text-slate-500 tabular-nums">{item.sub}</p>
          </div>
        ))}
      </section>

      {/* Main 2-column split: Agent Performance Overview + Agent Status */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Agent Performance SVG Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-[17px] font-bold text-[#0F172A]">
                Agent Performance Overview
              </h2>
              <p className="mt-1 text-[13px] text-slate-500">
                Completed tasks broken down by live executions and demo baseline records
              </p>
            </div>
            <div className="flex items-center gap-4 text-[12px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#4F46E5]" />
                Live
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-200" />
                Demo
              </span>
            </div>
          </div>

          <div className="mt-6 space-y-5">
            {performance.map((row) => {
              const livePct = (row.live / maxPerf) * 100;
              const demoPct = (row.demo / maxPerf) * 100;
              return (
                <div key={row.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-4 text-[13px]">
                    <span className="font-medium text-[#0F172A]">{row.name}</span>
                    <span className="font-mono text-[12px] text-slate-500 tabular-nums">
                      {row.total} tasks · {row.tools} tools
                    </span>
                  </div>
                  <div className="h-3 w-full rounded bg-slate-100 overflow-hidden flex">
                    {row.live > 0 && (
                      <div
                        className="h-full bg-[#4F46E5] transition-all duration-300"
                        style={{ width: `${Math.max(4, livePct)}%` }}
                        title={`${row.live} live execution(s)`}
                      />
                    )}
                    {row.demo > 0 && (
                      <div
                        className="h-full bg-slate-300 transition-all duration-300"
                        style={{ width: `${Math.max(4, demoPct)}%` }}
                        title={`${row.demo} demo record(s)`}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-slate-500">
            <span>Lifecycle: Understand → Decide → Tool → Process → Respond</span>
            <button
              type="button"
              onClick={() => onNavigate('workflows')}
              className="inline-flex items-center gap-1 font-medium text-[#4F46E5] hover:text-[#3730A3] whitespace-nowrap cursor-pointer"
            >
              Open Workflows
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Agent Status Panel */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[17px] font-bold text-[#0F172A]">
                Agent Status
              </h2>
              <p className="mt-1 text-[13px] text-slate-500">
                Available specialized agents ready to run
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('agents')}
              className="text-[12.5px] font-medium text-[#4F46E5] hover:text-[#3730A3] whitespace-nowrap cursor-pointer"
            >
              Manage
            </button>
          </div>

          <div className="mt-5 divide-y divide-slate-100 flex-1">
            {AGENT_DEFINITIONS.map((agent) => {
              const status = agentStatuses[agent.id];
              return (
                <div key={agent.id} className="py-4 first:pt-1 last:pb-0 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[#0F172A]">{agent.name}</p>
                    <p className="text-[12.5px] text-slate-500 mt-0.5">{agent.shortRole}</p>
                    <p className="mt-1.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-700">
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
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartAgent(agent.id, agent.samplePrompt)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12.5px] font-medium text-[#0F172A] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Run
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Recent Task Execution History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[17px] font-bold text-[#0F172A]">
              Recent Task Executions
            </h2>
            <p className="mt-0.5 text-[13px] text-slate-500">
              Latest agent activity showing origin (Live vs Demo), tools called, and status
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-[#4F46E5] hover:text-[#3730A3] whitespace-nowrap cursor-pointer"
          >
            View All History
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[12px] font-semibold text-slate-500">
                <th className="py-3 px-6">Task</th>
                <th className="py-3 px-4">Agent</th>
                <th className="py-3 px-4">Tools</th>
                <th className="py-3 px-4">Origin</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-6 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13.5px]">
              {recentRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-6 text-center text-slate-500">
                    No executions recorded yet. Start a task in the Agent Workspace to see live activity.
                  </td>
                </tr>
              ) : (
                recentRecords.map((rec) => (
                  <tr
                    key={rec.id}
                    onClick={() => onSelectRecord(rec)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-6 font-medium text-[#0F172A] max-w-[340px] truncate">
                      {rec.task}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">{rec.agentName}</td>
                    <td className="py-3.5 px-4 text-slate-600 font-mono text-[12px] whitespace-nowrap">
                      {rec.toolsCalled.length > 0 ? (
                        <span className="inline-flex items-center gap-1">
                          <Wrench className="h-3 w-3 text-slate-400" />
                          {rec.toolsCalled.join(', ')}
                        </span>
                      ) : (
                        'Direct'
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-[12.5px]">
                      {rec.origin === 'live' ? (
                        <span className="font-semibold text-[#4F46E5]">Live</span>
                      ) : (
                        <span className="text-slate-500">Demo</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-[12.5px] font-medium">
                      {rec.status === 'Failed' || rec.status === 'Blocked' ? (
                        <span className="text-[#B91C1C]">{rec.status}</span>
                      ) : (
                        <span className="text-[#15803D]">{rec.status}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-right text-slate-500 text-[12.5px] tabular-nums whitespace-nowrap">
                      {formatRelativeTime(rec.timestamp)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
