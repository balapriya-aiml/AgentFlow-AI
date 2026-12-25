export type NavPage =
  | 'overview'
  | 'workspace'
  | 'tools'
  | 'workflows'
  | 'agents'
  | 'memory'
  | 'history'
  | 'safety';

export type AgentId = 'auto' | 'research' | 'productivity' | 'data_analysis';
export type ConcreteAgentId = Exclude<AgentId, 'auto'>;

export type AgentStatus = 'Active' | 'Idle' | 'Processing';

export type StepStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'awaiting_confirmation';

export type ToolName =
  | 'calculator'
  | 'text_analysis'
  | 'task_planner'
  | 'knowledge_query'
  | 'get_datetime';

export interface LifecycleStep {
  step: 1 | 2 | 3 | 4 | 5;
  title: string;
  description: string;
  status: StepStatus;
  detail: string;
  timestamp?: string;
}

export interface ToolCallTrace {
  callId: string;
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
  error?: string;
  status: 'completed' | 'failed';
  durationMs: number;
  round: number;
  timestamp: string;
}

export interface SafetyCheckItem {
  category: string;
  status: 'passed' | 'warning' | 'blocked';
  detail: string;
}

export interface SafetyEvaluation {
  riskLevel: 'safe' | 'confirmation_required' | 'blocked';
  requiresConfirmation: boolean;
  blocked: boolean;
  summary: string;
  detectedReasons: string[];
  detectedPiiTypes: string[];
  checks: SafetyCheckItem[];
  recommendation: string;
}

export interface AgentDefinition {
  id: ConcreteAgentId;
  name: string;
  shortRole: string;
  description: string;
  capabilities: string[];
  preferredTools: ToolName[];
  defaultStatus: 'Active' | 'Idle';
  samplePrompt: string;
}

export interface SessionMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  agentName?: string;
  toolsUsed?: string[];
  usesModelKnowledge?: boolean;
  timestamp: string;
}

export interface SessionMemoryState {
  sessionId: string;
  startedAt: string;
  messages: SessionMessage[];
  sessionFacts: string[];
  activeTask: string | null;
  activeTaskStatus: 'idle' | 'processing' | 'awaiting_confirmation' | 'completed' | 'failed' | 'blocked';
}

export interface ExecutionRecord {
  id: string;
  task: string;
  agentId: ConcreteAgentId;
  agentName: string;
  toolsCalled: string[];
  status: 'Completed' | 'Failed' | 'Blocked' | 'Workflow Completed';
  origin: 'live' | 'demo';
  timestamp: string;
  durationMs: number;
  finalResult: string;
  steps?: LifecycleStep[];
  toolTrace?: ToolCallTrace[];
  safety?: SafetyEvaluation;
  usesModelKnowledge?: boolean;
}

export interface WorkflowStageState {
  key: 'request' | 'analysis' | 'planning' | 'selection' | 'execution' | 'processing' | 'response';
  label: string;
  subtitle: string;
  status: StepStatus;
  detail: string;
  data?: unknown;
}

export interface WorkflowLogEntry {
  id: string;
  stepKey: string;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
  timestamp: string;
}

export interface WorkflowResult {
  templateName: string;
  goal: string;
  agent: { id: ConcreteAgentId; name: string };
  plan: unknown;
  toolCalls: Array<{
    name: string;
    args: Record<string, unknown>;
    result?: unknown;
    error?: string;
    status: 'completed' | 'failed';
    durationMs: number;
  }>;
  response: string;
  durationMs: number;
  completedAt: string;
}
