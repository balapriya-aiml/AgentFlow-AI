import { GoogleGenAI } from '@google/genai';
import { TOOL_DECLARATIONS, type ToolId } from './tools.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.'
    );
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export type AgentId = 'auto' | 'research' | 'productivity' | 'data_analysis';

export interface AgentProfile {
  id: Exclude<AgentId, 'auto'>;
  name: string;
  systemFocus: string;
  preferredTools: ToolId[];
}

export const AGENT_PROFILES: Record<Exclude<AgentId, 'auto'>, AgentProfile> = {
  research: {
    id: 'research',
    name: 'Research Agent',
    systemFocus:
      'You are the Research Agent in AgentFlow AI. You gather, structure, and explain information clearly. Always call `knowledge_query` when answering conceptual or general-knowledge questions so source provenance is transparently logged, and call `get_datetime` if current date/time matters. Clearly state that information comes from model knowledge rather than a live web search.',
    preferredTools: ['knowledge_query', 'text_analysis', 'get_datetime'],
  },
  productivity: {
    id: 'productivity',
    name: 'Productivity Agent',
    systemFocus:
      'You are the Productivity Agent in AgentFlow AI. You break complex goals into actionable steps, organize study timetables, and prioritize tasks. Always call `task_planner` whenever producing schedules, task lists, or action plans, and call `get_datetime` when date context helps anchor a timeline.',
    preferredTools: ['task_planner', 'get_datetime', 'calculator'],
  },
  data_analysis: {
    id: 'data_analysis',
    name: 'Data Analysis Agent',
    systemFocus:
      'You are the Data Analysis Agent in AgentFlow AI. You analyze text, compute exact numerical results, and write structured reports. Always call `calculator` for math/percentages/statistics and `text_analysis` for analyzing passages, summarizing documents, or extracting keywords.',
    preferredTools: ['calculator', 'text_analysis', 'knowledge_query'],
  },
};

export function selectAgentForTask(requested: AgentId, prompt: string): AgentProfile {
  if (requested !== 'auto' && requested in AGENT_PROFILES) {
    return AGENT_PROFILES[requested];
  }
  const lower = prompt.toLowerCase();
  if (
    /\b(calculate|compute|percent|%|sum|average|math|sqrt|multiply|divide|analyze|analysis|word count|readability|report|keywords|sentiment|text below)\b/.test(
      lower
    ) ||
    /\d+\s*[+\-*/^%]\s*\d+/.test(lower)
  ) {
    return AGENT_PROFILES.data_analysis;
  }
  if (
    /\b(plan|schedule|timetable|roadmap|organize|todo|to-do|tasks|priorit|study plan|week|deadline|checklist)\b/.test(
      lower
    )
  ) {
    return AGENT_PROFILES.productivity;
  }
  return AGENT_PROFILES.research;
}

export function buildSystemInstruction(agent: AgentProfile, sessionFacts: string[]): string {
  const factsBlock =
    sessionFacts.length > 0
      ? `\nSession Memory Notes (current browser session only):\n${sessionFacts
          .map((f) => `- ${f}`)
          .join('\n')}`
      : '';

  return `${agent.systemFocus}

Operational rules:
1. You operate inside a sandboxed demonstration environment. Never claim to send real emails, access private accounts, run shell commands, or perform live web searches.
2. When a tool is relevant, ALWAYS invoke the appropriate declared function tool (${TOOL_DECLARATIONS.map((t) => t.name).join(', ')}) instead of doing arithmetic or text statistics purely in your head.
3. You may chain multiple tool calls if the task requires more than one step (for example, getting the current date and then planning a timetable).
4. After receiving tool results, validate them for reasonableness and explain how the tool output informed your final response.
5. Present the final answer cleanly in Markdown with concise headings, bullet points, or compact tables where helpful. Be clear, accurate, and beginner-friendly.
6. If asked about current facts outside the tool outputs, explicitly note that model knowledge is used rather than a live web search.${factsBlock}`;
}

export function formatGeminiError(error: unknown): string {
  if (error instanceof Error) {
    const msg = error.message;
    if (/timed out/i.test(msg)) {
      return msg;
    }
    if (/API_KEY_INVALID|PERMISSION_DENIED|403/.test(msg)) {
      return 'The Gemini API key could not be authenticated. Please check your key in Settings > Secrets.';
    }
    if (/RESOURCE_EXHAUSTED|429|quota/i.test(msg)) {
      return 'Gemini API rate limit or quota reached. Please wait a moment and try again, or check billing in Settings > Secrets.';
    }
    if (/GEMINI_API_KEY is not configured/i.test(msg)) {
      return msg;
    }
    return `AI service error: ${msg}`;
  }
  return 'An unexpected error occurred while communicating with the AI service.';
}

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s. Please retry.`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Primary model uses gemini-3.5-flash-lite with minimal thinking_level for fast,
// reliable multi-round tool calling (completes 2-round function calls in ~1-3s).
export const GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_THINKING_LEVEL = 'minimal' as const;
export const GEMINI_CALL_TIMEOUT_MS = 45_000;

