import { INITIAL_DEMO_HISTORY } from '../data/seedData.ts';
import type { ExecutionRecord, SessionMemoryState, ToolName } from '../types/agent.ts';

const HISTORY_KEY = 'agentflow_execution_history_v1';
const TOOL_COUNTS_KEY = 'agentflow_direct_tool_counts_v1';
const SESSION_KEY = 'agentflow_session_memory_v1';

function generateSessionId(): string {
  const random = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `SES-${random}`;
}

export function createFreshSession(): SessionMemoryState {
  return {
    sessionId: generateSessionId(),
    startedAt: new Date().toISOString(),
    messages: [],
    sessionFacts: [],
    activeTask: null,
    activeTaskStatus: 'idle',
  };
}

// Temporary conversation memory stored strictly in browser sessionStorage
export function loadSessionMemory(): SessionMemoryState {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return createFreshSession();
    const parsed = JSON.parse(raw) as Partial<SessionMemoryState>;
    if (!parsed || typeof parsed.sessionId !== 'string') return createFreshSession();
    return {
      sessionId: parsed.sessionId,
      startedAt: typeof parsed.startedAt === 'string' ? parsed.startedAt : new Date().toISOString(),
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      sessionFacts: Array.isArray(parsed.sessionFacts) ? parsed.sessionFacts : [],
      activeTask: typeof parsed.activeTask === 'string' ? parsed.activeTask : null,
      activeTaskStatus: parsed.activeTaskStatus ?? 'idle',
    };
  } catch {
    return createFreshSession();
  }
}

export function saveSessionMemory(state: SessionMemoryState): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota failures gracefully
  }
}

// Persistent task execution history stored in browser localStorage
export function loadExecutionHistory(): ExecutionRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(INITIAL_DEMO_HISTORY));
      return INITIAL_DEMO_HISTORY;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExecutionRecord[]) : INITIAL_DEMO_HISTORY;
  } catch {
    return INITIAL_DEMO_HISTORY;
  }
}

export function saveExecutionHistory(records: ExecutionRecord[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(records.slice(0, 100)));
  } catch {
    // Ignore storage quota failures gracefully
  }
}

export function loadDirectToolCounts(): Record<ToolName, number> {
  const empty: Record<ToolName, number> = {
    calculator: 0,
    text_analysis: 0,
    task_planner: 0,
    knowledge_query: 0,
    get_datetime: 0,
  };
  try {
    const raw = localStorage.getItem(TOOL_COUNTS_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<Record<ToolName, number>>;
    return { ...empty, ...parsed };
  } catch {
    return empty;
  }
}

export function saveDirectToolCounts(counts: Record<ToolName, number>): void {
  try {
    localStorage.setItem(TOOL_COUNTS_KEY, JSON.stringify(counts));
  } catch {
    // Ignore storage quota failures gracefully
  }
}

export function extractQuickSessionFact(text: string): string | null {
  const matchName = text.match(/\bmy name is ([A-Za-z][A-Za-z '-]{1,30})/i);
  if (matchName) return `User name mentioned in session: ${matchName[1].trim()}`;

  const matchCourse = text.match(/\b(?:studying|learning|building|working on) ([A-Za-z0-9 &+'-]{3,45}?)(?:\.|,|\bfor\b|\bwith\b|$)/i);
  if (matchCourse) return `Session topic noted: ${matchCourse[1].trim()}`;

  return null;
}

export function formatRelativeTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 'Just now';
  const sec = Math.floor(ms / 1000);
  if (sec < 45) return 'Just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
