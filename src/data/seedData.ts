import type { AgentDefinition, ExecutionRecord, LifecycleStep, ToolName } from '../types/agent.ts';

export const AGENT_DEFINITIONS: AgentDefinition[] = [
  {
    id: 'research',
    name: 'Research Agent',
    shortRole: 'Knowledge Synthesis & Context',
    description:
      'Gathers conceptual explanations, structures topic summaries, and checks current dates while transparently distinguishing model knowledge from live web search.',
    capabilities: [
      'Topic briefings & concept breakdowns',
      'Source provenance disclosure',
      'Text summarization & key takeaways',
      'Session-aware follow-up research',
    ],
    preferredTools: ['knowledge_query', 'text_analysis', 'get_datetime'],
    defaultStatus: 'Active',
    samplePrompt:
      'Explain how Artificial Intelligence agents differ from basic chatbots, including core components and everyday examples.',
  },
  {
    id: 'productivity',
    name: 'Productivity Agent',
    shortRole: 'Task Planning & Scheduling',
    description:
      'Breaks ambitious goals into sequenced, priority-ranked action plans, builds realistic study timetables, and estimates completion timeframes.',
    capabilities: [
      'Priority-ordered task breakdowns',
      'Study timetables & sprint schedules',
      'Time estimation using live date context',
      'Actionable checklists & phase grouping',
    ],
    preferredTools: ['task_planner', 'get_datetime', 'calculator'],
    defaultStatus: 'Active',
    samplePrompt:
      'Create a focused 5-day study timetable for learning Python and Machine Learning fundamentals, assuming 2.5 hours per day.',
  },
  {
    id: 'data_analysis',
    name: 'Data Analysis Agent',
    shortRole: 'Computation & Text Reports',
    description:
      'Performs verified mathematical calculations via a safe expression parser and runs deterministic text metrics to deliver structured analytical reports.',
    capabilities: [
      'Exact arithmetic, percentages & trigonometry',
      'Readability, keyword & sentence statistics',
      'Structured analytical report drafting',
      'Lexical tone & pattern checks',
    ],
    preferredTools: ['calculator', 'text_analysis', 'knowledge_query'],
    defaultStatus: 'Idle',
    samplePrompt:
      'Calculate (1480 * 1.18) - 220, then also compute what percentage 220 is of 1480 and summarize the net result clearly.',
  },
];

export const INITIAL_LIFECYCLE_STEPS: LifecycleStep[] = [
  {
    step: 1,
    title: 'Understand Task',
    description: 'Safety validation & objective identification',
    status: 'pending',
    detail: 'Waiting for task submission.',
  },
  {
    step: 2,
    title: 'Decide Action',
    description: 'Select appropriate agent & tool declarations',
    status: 'pending',
    detail: 'Waiting for task analysis.',
  },
  {
    step: 3,
    title: 'Use Tool',
    description: 'Execute selected server-side function(s)',
    status: 'pending',
    detail: 'No tool invoked yet.',
  },
  {
    step: 4,
    title: 'Process Result',
    description: 'Validate tool output & plan next action',
    status: 'pending',
    detail: 'Awaiting tool or reasoning output.',
  },
  {
    step: 5,
    title: 'Respond',
    description: 'Generate clear, transparent final answer',
    status: 'pending',
    detail: 'Final response pending.',
  },
];

export interface ExamplePrompt {
  title: string;
  agent: 'auto' | 'research' | 'productivity' | 'data_analysis';
  prompt: string;
}

export const EXAMPLE_PROMPTS: ExamplePrompt[] = [
  {
    title: 'Explain AI Agents',
    agent: 'research',
    prompt: 'Search your knowledge and summarize what Artificial Intelligence agents are, how tool calling works, and three practical limitations.',
  },
  {
    title: 'Math Calculation',
    agent: 'data_analysis',
    prompt: 'Calculate 15% of 4,850, add sqrt(144) * 25, and explain each step clearly.',
  },
  {
    title: 'Study Timetable',
    agent: 'productivity',
    prompt: 'Create a 4-day study timetable for preparing a college presentation on Web Development and AI Agents with 3 hours per day.',
  },
  {
    title: 'Analyze Text Report',
    agent: 'data_analysis',
    prompt:
      'Analyze this text and generate a concise report: "Autonomous software agents combine large language models with structured tool calling and short-term memory. While they can improve productivity by automating repetitive planning and analysis tasks, teams must validate outputs carefully. Clear permission boundaries and human review remain essential to reduce risks from errors or unauthorized actions."',
  },
  {
    title: 'Organize Tasks',
    agent: 'productivity',
    prompt:
      'Organize these tasks by priority and estimate total time: fix login validation bug, write presentation slides, test API error handling, update README documentation, rehearse final demo.',
  },
  {
    title: 'Date & Time Check',
    agent: 'auto',
    prompt: 'What is the current date and time in UTC and Asia/Kolkata, and what ISO week number are we in?',
  },
];

export interface ToolCatalogItem {
  id: ToolName;
  name: string;
  category: string;
  description: string;
  sourceLabel: string;
}

export const TOOL_CATALOG: ToolCatalogItem[] = [
  {
    id: 'calculator',
    name: 'Calculator Tool',
    category: 'Computation',
    description:
      'Evaluates mathematical expressions, percentages, powers, roots, factorials, and trigonometry using a safe recursive-descent parser (no eval).',
    sourceLabel: 'Deterministic Math Parser',
  },
  {
    id: 'text_analysis',
    name: 'Text Analysis Tool',
    category: 'Language Processing',
    description:
      'Extracts word/sentence/paragraph statistics, reading time, readability index, top keywords, lexical tone signals, and key sentences.',
    sourceLabel: 'Deterministic NLP Analyzer',
  },
  {
    id: 'task_planner',
    name: 'Task Planner Tool',
    category: 'Planning',
    description:
      'Sorts tasks by priority, calculates total effort and estimated days, and groups deliverables into phased execution steps.',
    sourceLabel: 'Structured Schedule Engine',
  },
  {
    id: 'knowledge_query',
    name: 'Knowledge Tool',
    category: 'Reasoning',
    description:
      'Logs structured general-knowledge queries answered via Gemini’s model knowledge and explicitly marks that live web search is not used.',
    sourceLabel: 'Model Knowledge (Disclosure Logged)',
  },
  {
    id: 'get_datetime',
    name: 'Date and Time Tool',
    category: 'System Context',
    description:
      'Provides accurate current date, time, timezone formatting, ISO week number, and Unix timestamp from the runtime clock.',
    sourceLabel: 'Live Server Clock',
  },
];

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  goal: string;
}

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: 'wf-research-brief',
    name: 'AI Research Brief Pipeline',
    description: 'Analyze topic scope, plan research steps, query model knowledge, check current date, and compile a structured brief.',
    goal: 'Prepare an executive briefing on how multi-step AI agents automate business workflows, including benefits, current date context, and key safety limitations.',
  },
  {
    id: 'wf-study-sprint',
    name: 'Exam Study & Schedule Builder',
    description: 'Decompose syllabus goals, compute daily hour distribution, and assemble a prioritized study plan.',
    goal: 'Build a 7-day exam preparation workflow covering Data Structures, Databases, and Computer Networks with 21 total study hours calculated per day.',
  },
  {
    id: 'wf-text-audit',
    name: 'Document Quality & Cost Report',
    description: 'Run text analysis metrics and mathematical budget verification together, producing a unified review report.',
    goal: 'Calculate the cost of 12 team seats at $29/month for 12 months with a 15% annual discount, and explain how automated reporting saves review time.',
  },
];

export const INITIAL_DEMO_HISTORY: ExecutionRecord[] = [
  {
    id: 'demo-1',
    task: 'Summarize the core architecture of AI agents',
    agentId: 'research',
    agentName: 'Research Agent',
    toolsCalled: ['knowledge_query'],
    status: 'Completed',
    origin: 'demo',
    timestamp: new Date(Date.now() - 1000 * 60 * 145).toISOString(),
    durationMs: 2840,
    usesModelKnowledge: true,
    finalResult:
      'Sample demo record: Explained perception/input parsing, reasoning with tool selection, short-term session memory, output validation, and safety constraints. Clearly flagged as model knowledge rather than live web search.',
  },
  {
    id: 'demo-2',
    task: 'Prioritize sprint tasks for final-year project demo',
    agentId: 'productivity',
    agentName: 'Productivity Agent',
    toolsCalled: ['task_planner', 'get_datetime'],
    status: 'Completed',
    origin: 'demo',
    timestamp: new Date(Date.now() - 1000 * 60 * 320).toISOString(),
    durationMs: 3420,
    usesModelKnowledge: false,
    finalResult:
      'Sample demo record: Organized 6 project tasks into 3 phases (High: Gemini tool calling tests, safety validation; Medium: workflow UI walkthrough, history export; Low: slide formatting, Q&A notes).',
  },
  {
    id: 'demo-3',
    task: 'Calculate quarterly cloud budget variance (18% VAT)',
    agentId: 'data_analysis',
    agentName: 'Data Analysis Agent',
    toolsCalled: ['calculator'],
    status: 'Completed',
    origin: 'demo',
    timestamp: new Date(Date.now() - 1000 * 60 * 540).toISOString(),
    durationMs: 1960,
    usesModelKnowledge: false,
    finalResult:
      'Sample demo record: Computed exact subtotal, 18% tax adjustment, and net variance percentage using the safe mathematical expression parser.',
  },
  {
    id: 'demo-4',
    task: 'Multi-step project readiness briefing pipeline',
    agentId: 'productivity',
    agentName: 'Productivity Agent',
    toolsCalled: ['task_planner', 'knowledge_query'],
    status: 'Workflow Completed',
    origin: 'demo',
    timestamp: new Date(Date.now() - 1000 * 60 * 890).toISOString(),
    durationMs: 5180,
    usesModelKnowledge: true,
    finalResult:
      'Sample demo record: Completed 7-stage sequential workflow producing a structured checklist, risk summary, and presentation script outline.',
  },
];

export const SAFETY_PRINCIPLES = [
  {
    title: 'AI Outputs Can Contain Errors',
    summary:
      'Language models generate probabilistic responses and can occasionally misstate facts or make subtle assumptions.',
    practice:
      'Always verify factual claims independently, especially when a response indicates model knowledge rather than a live verified source.',
  },
  {
    title: 'Validate Tool Outputs Before Acting',
    summary:
      'Tool execution results should be inspected for completeness, formatting errors, and reasonable numeric bounds.',
    practice:
      'AgentFlow AI logs raw tool inputs and outputs separately in the execution trace so users can audit every step transparently.',
  },
  {
    title: 'External Actions Require Permissions',
    summary:
      'AI agents should operate under least-privilege boundaries and never silently access private accounts or external services.',
    practice:
      'This platform runs in a sandboxed environment with only five authorized local/server tools declared via explicit JSON schemas.',
  },
  {
    title: 'Protect Sensitive Information',
    summary:
      'Prompts may accidentally contain API keys, payment card numbers, government IDs, or private credentials.',
    practice:
      'The pre-execution safety screener scans for common secret and PII patterns and warns users before continuing.',
  },
  {
    title: 'Block Unsafe or Unauthorized Actions',
    summary:
      'Requests involving destructive commands, unauthorized access, or malicious instructions must never be executed.',
    practice:
      'Blocked prompts are halted immediately at Step 1 before reaching the AI model or any tool function.',
  },
  {
    title: 'Require Human Confirmation',
    summary:
      'Consequential actions such as sending emails, transferring funds, or deleting records require explicit human approval.',
    practice:
      'When a prompt implies an external side effect, the workspace pauses at Step 1 and asks the user to confirm safe draft-only guidance.',
  },
];
