import { useMemo, useState } from 'react';
import { RotateCcw, Search, Trash2, Wrench, X } from 'lucide-react';
import { formatDateTime } from '../lib/storage.ts';
import type { ConcreteAgentId, ExecutionRecord } from '../types/agent.ts';
import { MarkdownMessage } from './MarkdownMessage.tsx';

interface HistoryViewProps {
  history: ExecutionRecord[];
  selectedRecord: ExecutionRecord | null;
  onSelectRecord: (record: ExecutionRecord | null) => void;
  onDeleteRecord: (id: string) => void;
  onClearHistory: () => void;
  onRerunTask: (agentId: ConcreteAgentId, prompt: string) => void;
}

export function HistoryView({
  history,
  selectedRecord,
  onSelectRecord,
  onDeleteRecord,
  onClearHistory,
  onRerunTask,
}: HistoryViewProps) {
  const [filter, setFilter] = useState<'all' | 'live' | 'demo'>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((rec) => {
      if (filter !== 'all' && rec.origin !== filter) return false;
      if (!q) return true;
      return (
        rec.task.toLowerCase().includes(q) ||
        rec.agentName.toLowerCase().includes(q) ||
        rec.toolsCalled.some((t) => t.toLowerCase().includes(q)) ||
        rec.finalResult.toLowerCase().includes(q)
      );
    });
  }, [history, filter, query]);

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-[12.5px] font-medium text-[#4F46E5]">Audit Log</p>
          <h1 className="mt-1 font-display text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A]">
            Execution History
          </h1>
          <p className="mt-1.5 text-[14px] text-slate-600 max-w-2xl">
            Persisted locally in your browser (<code className="font-mono text-[12.5px] text-[#312E81]">localStorage</code>). Click any entry to inspect the full task result, tool calls, and lifecycle steps.
          </p>
        </div>
        <button
          type="button"
          onClick={onClearHistory}
          disabled={history.length === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-[13px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer self-start whitespace-nowrap"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear History
        </button>
      </div>

      {/* Filters + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {[
            { id: 'all' as const, label: `All (${history.length})` },
            { id: 'live' as const, label: `Live (${history.filter((h) => h.origin === 'live').length})` },
            { id: 'demo' as const, label: `Demo (${history.filter((h) => h.origin === 'demo').length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                filter === tab.id ? 'bg-white text-[#0F172A] shadow-sm' : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks, agents, tools..."
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-[13px] text-[#0F172A] focus:border-[#4F46E5]"
          />
        </div>
      </div>

      {/* Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[12px] font-semibold text-slate-500">
                <th className="py-3 px-6">Task Name</th>
                <th className="py-3 px-4">Agent Used</th>
                <th className="py-3 px-4">Tools Called</th>
                <th className="py-3 px-4">Origin</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-6 text-right">Date &amp; Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13.5px]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-6 text-center text-slate-500">
                    No matching records found. Try adjusting your filter or run a new task in Agent Workspace.
                  </td>
                </tr>
              ) : (
                filtered.map((rec) => (
                  <tr
                    key={rec.id}
                    onClick={() => onSelectRecord(rec)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-6 font-medium text-[#0F172A] max-w-[320px] truncate">
                      {rec.task}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">{rec.agentName}</td>
                    <td className="py-3.5 px-4 font-mono text-[12px] text-slate-600 whitespace-nowrap">
                      {rec.toolsCalled.length > 0 ? (
                        <span className="inline-flex items-center gap-1">
                          <Wrench className="h-3 w-3 text-slate-400" />
                          {rec.toolsCalled.join(', ')}
                        </span>
                      ) : (
                        'Direct'
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-[12.5px] whitespace-nowrap">
                      {rec.origin === 'live' ? (
                        <span className="font-semibold text-[#4F46E5]">Live</span>
                      ) : (
                        <span className="text-slate-500">Demo</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-[12.5px] font-medium whitespace-nowrap">
                      <span
                        className={
                          rec.status === 'Failed' || rec.status === 'Blocked'
                            ? 'text-[#B91C1C]'
                            : 'text-[#15803D]'
                        }
                      >
                        {rec.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-6 text-right text-[12.5px] text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(rec.timestamp)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Detail Modal Drawer */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-[1px]"
            onClick={() => onSelectRecord(null)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <p className="text-[12px] text-slate-500">
                  {selectedRecord.origin === 'live' ? 'Live Execution' : 'Demo Baseline Record'} ·{' '}
                  {selectedRecord.agentName}
                </p>
                <h2 className="font-display text-[17px] font-bold text-[#0F172A] truncate">
                  Task Details
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onSelectRecord(null)}
                aria-label="Close detail drawer"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#0F172A] cursor-pointer"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 thin-scroll">
              <div>
                <p className="text-[12px] font-semibold text-slate-500 mb-1">Task Instruction</p>
                <p className="text-[15px] font-medium text-[#0F172A] leading-relaxed">
                  {selectedRecord.task}
                </p>
                <p className="mt-2 text-[12.5px] text-slate-500 tabular-nums">
                  Status: <span className="font-medium text-slate-700">{selectedRecord.status}</span> ·{' '}
                  {formatDateTime(selectedRecord.timestamp)} · {(selectedRecord.durationMs / 1000).toFixed(1)}s
                </p>
              </div>

              {selectedRecord.steps && selectedRecord.steps.length > 0 && (
                <div className="pt-4 border-t border-slate-100">
                  <p className="text-[12px] font-semibold text-slate-500 mb-2.5">Execution Steps</p>
                  <ol className="space-y-2 text-[13px]">
                    {selectedRecord.steps.map((s) => (
                      <li key={s.step} className="flex items-start justify-between gap-4">
                        <span className="text-slate-700">
                          <span className="font-semibold text-[#0F172A]">Step {s.step} ({s.title}):</span>{' '}
                          {s.detail}
                        </span>
                        <span className="text-[11.5px] font-medium text-slate-500 capitalize shrink-0">
                          {s.status.replace('_', ' ')}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {selectedRecord.toolTrace && selectedRecord.toolTrace.length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <p className="text-[12px] font-semibold text-slate-500">Tool Call Records</p>
                  {selectedRecord.toolTrace.map((tc) => (
                    <div key={tc.callId} className="rounded-lg border border-slate-200 p-3.5 space-y-2">
                      <p className="font-mono text-[12.5px] font-semibold text-[#0F172A]">
                        {tc.name} · {tc.durationMs}ms
                      </p>
                      <pre className="p-2.5 rounded bg-[#0F172A] text-slate-100 font-mono text-[11px] overflow-x-auto">
                        {JSON.stringify(tc.error ? { error: tc.error } : tc.result, null, 2)}
                      </pre>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-4 border-t border-slate-100">
                <p className="text-[12px] font-semibold text-slate-500 mb-2">Final Result</p>
                <MarkdownMessage content={selectedRecord.finalResult} />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-slate-50/70">
              <button
                type="button"
                onClick={() => {
                  onDeleteRecord(selectedRecord.id);
                  onSelectRecord(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-[13px] font-medium text-[#B91C1C] hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Entry
              </button>
              <button
                type="button"
                onClick={() => {
                  onRerunTask(selectedRecord.agentId, selectedRecord.task);
                  onSelectRecord(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4F46E5] text-white text-[13px] font-medium hover:bg-[#4338CA] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Load in Workspace
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
