import { useState } from 'react';
import { Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { formatDateTime } from '../lib/storage.ts';
import type { SessionMemoryState } from '../types/agent.ts';

interface MemoryViewProps {
  session: SessionMemoryState;
  onAddFact: (fact: string) => void;
  onRemoveFact: (index: number) => void;
  onClearMemory: () => void;
  onNewSession: () => void;
}

export function MemoryView({
  session,
  onAddFact,
  onRemoveFact,
  onClearMemory,
  onNewSession,
}: MemoryViewProps) {
  const [newFact, setNewFact] = useState('');

  const handleAdd = () => {
    const trimmed = newFact.trim();
    if (!trimmed) return;
    onAddFact(trimmed);
    setNewFact('');
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-[12.5px] font-medium text-[#4F46E5]">State Management</p>
          <h1 className="mt-1 font-display text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A]">
            Agent Memory &amp; Session State
          </h1>
          <p className="mt-1.5 text-[14px] text-slate-600 max-w-2xl">
            Conversation memory is stored temporarily in browser <code className="font-mono text-[12.5px] text-[#312E81]">sessionStorage</code> for the current tab session only. Permanent server memory is not enabled.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClearMemory}
            disabled={session.messages.length === 0 && session.sessionFacts.length === 0 && !session.activeTask}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-[13px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Memory
          </button>
          <button
            type="button"
            onClick={onNewSession}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4F46E5] text-white text-[13px] font-medium hover:bg-[#4338CA] cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            New Session
          </button>
        </div>
      </div>

      {/* Current Session Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-[12.5px] text-slate-500">Session ID</p>
          <p className="mt-1.5 font-mono text-[18px] font-bold text-[#0F172A]">{session.sessionId}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-[12.5px] text-slate-500">Session Started</p>
          <p className="mt-1.5 text-[14px] font-semibold text-[#0F172A] tabular-nums">
            {formatDateTime(session.startedAt)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-[12.5px] text-slate-500">Messages Retained</p>
          <p className="mt-1.5 font-display text-[24px] font-bold text-[#0F172A] tabular-nums leading-none">
            {session.messages.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-[12.5px] text-slate-500">Active Task Status</p>
          <p className="mt-1.5 text-[15px] font-semibold text-[#0F172A] capitalize">
            {session.activeTaskStatus.replace('_', ' ')}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Session Context Notes */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-[17px] font-bold text-[#0F172A]">
              Session Context Notes
            </h2>
            <p className="mt-1 text-[13px] text-slate-500">
              Short facts supplied to the agent on each turn during this session (e.g., preferred formatting or current project topic).
            </p>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newFact}
              onChange={(e) => setNewFact(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAdd();
              }}
              placeholder="Add a note for this session..."
              className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2 text-[13.5px] text-[#0F172A] focus:border-[#4F46E5]"
            />
            <button
              type="button"
              onClick={handleAdd}
              disabled={!newFact.trim()}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#0F172A] text-white text-[13px] font-medium hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>

          {session.sessionFacts.length === 0 ? (
            <p className="text-[13px] text-slate-500 py-4 text-center bg-slate-50 rounded-lg">
              No session notes stored yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {session.sessionFacts.map((fact, idx) => (
                <li key={idx} className="py-2.5 flex items-start justify-between gap-3 text-[13px] text-slate-700">
                  <span>{fact}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveFact(idx)}
                    aria-label="Remove note"
                    className="text-slate-400 hover:text-[#B91C1C] cursor-pointer shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="pt-3 border-t border-slate-100 text-[12.5px] text-slate-500">
            <p className="font-semibold text-slate-700">Active Task</p>
            <p className="mt-1">{session.activeTask || 'No task currently active in this session.'}</p>
          </div>
        </section>

        {/* Session Conversation Timeline */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-[17px] font-bold text-[#0F172A]">
            Session Conversation History
          </h2>

          {session.messages.length === 0 ? (
            <p className="text-[13.5px] text-slate-500 py-10 text-center bg-slate-50 rounded-lg">
              No conversation messages in this session yet. Run a task in the Agent Workspace to populate short-term memory.
            </p>
          ) : (
            <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1 thin-scroll">
              {session.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg p-4 border text-[13.5px] ${
                    msg.role === 'user'
                      ? 'bg-[#EEF2FF]/60 border-indigo-100'
                      : 'bg-slate-50/70 border-slate-100'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-500 mb-1.5">
                    <span className="font-semibold text-[#0F172A]">
                      {msg.role === 'user' ? 'User Instruction' : msg.agentName || 'AI Agent'}
                    </span>
                    <span className="tabular-nums">{formatDateTime(msg.timestamp)}</span>
                  </div>
                  <p className="text-slate-700 whitespace-pre-wrap leading-relaxed line-clamp-6">
                    {msg.content}
                  </p>
                  {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                    <p className="mt-2 text-[11.5px] font-mono text-slate-500">
                      Tools used: {msg.toolsUsed.join(', ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
