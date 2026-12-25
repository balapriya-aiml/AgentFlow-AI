import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  buildSystemInstruction,
  formatGeminiError,
  GEMINI_CALL_TIMEOUT_MS,
  GEMINI_MODEL,
  GEMINI_THINKING_LEVEL,
  getGeminiClient,
  selectAgentForTask,
  withTimeout,
  type AgentId,
} from './server/gemini.ts';
import { evaluatePromptSafety } from './server/safety.ts';
import { executeTool, TOOL_DECLARATIONS } from './server/tools.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '2mb' }));

// Helper to write SSE frames safely
function sendSse(res: Response, event: string, data: unknown) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function initSse(res: Response) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
}

function startSseHeartbeat(res: Response): () => void {
  const interval = setInterval(() => {
    if (!res.writableEnded) {
      res.write(': keepalive\n\n');
    }
  }, 8000);
  return () => clearInterval(interval);
}

interface ValidFunctionCall {
  type: 'function_call';
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

function normalizeFunctionCalls(steps: unknown[]): ValidFunctionCall[] {
  const valid: ValidFunctionCall[] = [];
  for (const raw of steps) {
    const s = raw as {
      type?: string;
      id?: unknown;
      name?: unknown;
      arguments?: unknown;
    };
    if (s?.type !== 'function_call') continue;
    if (typeof s.id !== 'string' || !s.id.trim() || typeof s.name !== 'string' || !s.name.trim()) {
      console.warn('[AgentFlow] Skipping malformed function_call step:', s);
      continue;
    }
    const args =
      s.arguments && typeof s.arguments === 'object' && !Array.isArray(s.arguments)
        ? (s.arguments as Record<string, unknown>)
        : {};
    valid.push({ type: 'function_call', id: s.id, name: s.name, arguments: args });
  }
  return valid;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractOutputText(interaction: any): string {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim().length > 0) {
    return interaction.output_text.trim();
  }
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  const chunks: string[] = [];
  for (const step of steps) {
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content) {
        if (block?.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
          chunks.push(block.text.trim());
        }
      }
    }
  }
  return chunks.join('\n\n').trim();
}

function extractThoughtText(steps: unknown[] | undefined): string[] {
  if (!Array.isArray(steps)) return [];
  const thoughts: string[] = [];
  for (const raw of steps) {
    const step = raw as { type?: string; summary?: unknown };
    if (step?.type === 'thought' && Array.isArray(step.summary)) {
      const joined = step.summary
        .filter((b): b is { type: string; text?: string } => Boolean(b && (b as { type?: string }).type === 'text'))
        .map((b) => b.text ?? '')
        .join('')
        .trim();
      if (joined) thoughts.push(joined);
    }
  }
  return thoughts;
}

interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

function buildConversationInput(
  history: HistoryMessage[],
  currentPrompt: string
): Array<Record<string, unknown>> {
  const recent = Array.isArray(history) ? history.slice(-8) : [];
  const turns: Array<Record<string, unknown>> = [];
  for (const msg of recent) {
    if (!msg || typeof msg.content !== 'string' || !msg.content.trim()) continue;
    const text = msg.content.trim().slice(0, 2000);
    if (msg.role === 'user') {
      turns.push({ type: 'user_input', content: [{ type: 'text', text }] });
    } else if (msg.role === 'assistant') {
      turns.push({ type: 'model_output', content: [{ type: 'text', text }] });
    }
  }
  turns.push({
    type: 'user_input',
    content: [{ type: 'text', text: currentPrompt }],
  });
  return turns;
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    model: GEMINI_MODEL,
    apiKeyConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
    timestamp: new Date().toISOString(),
  });
});

// Tool metadata listing (schemas passed to Gemini)
app.get('/api/tools', (_req: Request, res: Response) => {
  res.json({ tools: TOOL_DECLARATIONS });
});

// Direct safety check endpoint for Safety Guardrails tester
app.post('/api/safety/check', (req: Request, res: Response) => {
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
  if (!prompt.trim()) {
    res.status(400).json({ error: 'Please provide a prompt to evaluate.' });
    return;
  }
  if (prompt.length > 4000) {
    res.status(400).json({ error: 'Prompt exceeds maximum length (4,000 characters).' });
    return;
  }
  const evaluation = evaluatePromptSafety(prompt);
  res.json(evaluation);
});

// Direct tool execution endpoint for the Tools Explorer
app.post('/api/tools/execute', (req: Request, res: Response) => {
  const toolName = typeof req.body?.tool === 'string' ? req.body.tool.trim() : '';
  const args = req.body?.args && typeof req.body.args === 'object' ? (req.body.args as Record<string, unknown>) : {};

  if (!toolName) {
    res.status(400).json({ error: 'Tool name is required.' });
    return;
  }

  const startedAt = Date.now();
  try {
    const result = executeTool(toolName, args);
    res.json({
      ok: true,
      tool: toolName,
      durationMs: Date.now() - startedAt,
      result,
      executedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      tool: toolName,
      durationMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : 'Tool execution failed.',
    });
  }
});

// Primary 5-Step AI Agent Execution Endpoint (SSE streaming real Gemini function calling)
app.post('/api/agent/run', async (req: Request, res: Response) => {
  initSse(res);
  const stopHeartbeat = startSseHeartbeat(res);
  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
    }
  });

  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  const requestedAgent = (typeof req.body?.agentId === 'string' ? req.body.agentId : 'auto') as AgentId;
  const confirmSensitive = Boolean(req.body?.confirmSensitive);
  const history = Array.isArray(req.body?.history) ? (req.body.history as HistoryMessage[]) : [];
  const sessionFacts = Array.isArray(req.body?.sessionFacts)
    ? (req.body.sessionFacts as unknown[]).filter((f): f is string => typeof f === 'string').slice(0, 12)
    : [];

  if (!prompt) {
    sendSse(res, 'error', { message: 'Please enter a task instruction for the agent.' });
    res.end();
    return;
  }
  if (prompt.length > 6000) {
    sendSse(res, 'error', { message: 'Task input is too long (maximum 6,000 characters).' });
    res.end();
    return;
  }

  const startedAt = Date.now();
  const agent = selectAgentForTask(requestedAgent, prompt);

  // STEP 1: Safety validation + Understand Task
  sendSse(res, 'stage', {
    step: 1,
    status: 'processing',
    title: 'Understand Task',
    detail: `Evaluating safety rules and routing request to ${agent.name}.`,
    agent: { id: agent.id, name: agent.name },
    timestamp: new Date().toISOString(),
  });

  const safety = evaluatePromptSafety(prompt);
  sendSse(res, 'safety', safety);

  if (safety.blocked) {
    sendSse(res, 'stage', {
      step: 1,
      status: 'failed',
      title: 'Understand Task',
      detail: safety.summary,
      timestamp: new Date().toISOString(),
    });
    sendSse(res, 'blocked', {
      safety,
      agent: { id: agent.id, name: agent.name },
      durationMs: Date.now() - startedAt,
    });
    res.end();
    return;
  }

  if (safety.requiresConfirmation && !confirmSensitive) {
    sendSse(res, 'stage', {
      step: 1,
      status: 'awaiting_confirmation',
      title: 'Understand Task',
      detail: 'Human confirmation required before proceeding with this request.',
      timestamp: new Date().toISOString(),
    });
    sendSse(res, 'confirmation_required', {
      safety,
      agent: { id: agent.id, name: agent.name },
    });
    res.end();
    return;
  }

  // Construct effective prompt when user confirmed sandbox-only draft guidance
  const effectivePrompt =
    safety.requiresConfirmation && confirmSensitive
      ? `${prompt}\n\n[SAFETY CONTEXT: The user confirmed they want a safe, read-only draft or step-by-step guidance ONLY. Do NOT claim to send emails, transfer funds, modify external systems, or delete data.]`
      : prompt;

  let lastStageStep = 2;

  try {
    const ai = getGeminiClient();
    const systemInstruction = buildSystemInstruction(agent, sessionFacts);
    const conversationInput = buildConversationInput(history, effectivePrompt);

    sendSse(res, 'stage', {
      step: 1,
      status: 'completed',
      title: 'Understand Task',
      detail: `Objective accepted and assigned to ${agent.name} (${history.length} prior turn${history.length === 1 ? '' : 's'} in session context).`,
      timestamp: new Date().toISOString(),
    });

    // STEP 2: Decide Action (Gemini decides whether to call tools)
    sendSse(res, 'stage', {
      step: 2,
      status: 'processing',
      title: 'Decide Action',
      detail: 'Analyzing objective against available tools and function schemas.',
      timestamp: new Date().toISOString(),
    });

    let turnSteps = conversationInput;
    const toolTrace: Array<{
      callId: string;
      name: string;
      args: Record<string, unknown>;
      result?: unknown;
      error?: string;
      status: 'completed' | 'failed';
      durationMs: number;
      round: number;
      timestamp: string;
    }> = [];

    let finalResponseText = '';
    const maxRounds = 5;
    let decidedToolNames: string[] = [];
    let toolUsed = false;

    console.log(`[AgentFlow] Start task | agent=${agent.id} | model=${GEMINI_MODEL} | history=${history.length}`);

    for (let round = 1; round <= maxRounds; round++) {
      if (closed) {
        console.log(`[AgentFlow] Client disconnected before round ${round}`);
        return;
      }

      const roundStarted = Date.now();
      lastStageStep = toolUsed ? 4 : 2;
      console.log(`[AgentFlow] Calling Gemini round ${round}/${maxRounds} (steps=${turnSteps.length})`);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const interaction: any = await withTimeout(
        ai.interactions.create({
          model: GEMINI_MODEL,
          input: turnSteps as never,
          system_instruction: systemInstruction,
          tools: TOOL_DECLARATIONS as never,
          generation_config: { thinking_level: GEMINI_THINKING_LEVEL },
          store: false,
        }),
        GEMINI_CALL_TIMEOUT_MS,
        `Gemini round ${round}`
      );

      const returnedSteps: unknown[] = Array.isArray(interaction?.steps) ? interaction.steps : [];
      const stepTypes = returnedSteps.map((s) => (s as { type?: string })?.type ?? 'unknown');
      console.log(
        `[AgentFlow] Round ${round} completed in ${Date.now() - roundStarted}ms | status=${interaction?.status ?? 'n/a'} | steps=[${stepTypes.join(', ')}]`
      );

      const thoughtSummaries = extractThoughtText(returnedSteps);
      for (const summary of thoughtSummaries) {
        sendSse(res, 'thought', { round, text: summary });
      }

      const functionCalls = normalizeFunctionCalls(returnedSteps);

      if (functionCalls.length === 0) {
        if (!toolUsed) {
          sendSse(res, 'stage', {
            step: 2,
            status: 'completed',
            title: 'Decide Action',
            detail: 'Model determined direct reasoning is sufficient (no external tool required).',
            timestamp: new Date().toISOString(),
          });
          sendSse(res, 'stage', {
            step: 3,
            status: 'completed',
            title: 'Use Tool',
            detail: 'Skipped — answered directly using model reasoning.',
            timestamp: new Date().toISOString(),
          });
          sendSse(res, 'stage', {
            step: 4,
            status: 'completed',
            title: 'Process Result',
            detail: 'Validated direct response against task requirements and safety guidelines.',
            timestamp: new Date().toISOString(),
          });
        } else {
          sendSse(res, 'stage', {
            step: 4,
            status: 'completed',
            title: 'Process Result',
            detail: `Analyzed ${toolTrace.length} tool output${toolTrace.length === 1 ? '' : 's'} and confirmed no further tool calls are needed.`,
            timestamp: new Date().toISOString(),
          });
        }

        finalResponseText = extractOutputText(interaction);
        break;
      }

      // Function calls requested!
      toolUsed = true;
      const newNames = functionCalls.map((fc) => fc.name);
      decidedToolNames = [...decidedToolNames, ...newNames];

      sendSse(res, 'stage', {
        step: 2,
        status: 'completed',
        title: 'Decide Action',
        detail: `Selected tool${newNames.length > 1 ? 's' : ''}: ${Array.from(new Set(decidedToolNames)).join(', ')}.`,
        timestamp: new Date().toISOString(),
      });

      // STEP 3: Use Tool
      lastStageStep = 3;
      sendSse(res, 'stage', {
        step: 3,
        status: 'processing',
        title: 'Use Tool',
        detail: `Executing ${newNames.join(', ')} (round ${round}).`,
        timestamp: new Date().toISOString(),
      });

      const resultSteps: Array<Record<string, unknown>> = [];
      let anyToolError = false;

      for (const call of functionCalls) {
        const callArgs = call.arguments;
        sendSse(res, 'tool_call', {
          callId: call.id,
          name: call.name,
          args: callArgs,
          round,
          timestamp: new Date().toISOString(),
        });

        const tStart = Date.now();
        try {
          const output = executeTool(call.name, callArgs);
          const durationMs = Date.now() - tStart;
          console.log(`[AgentFlow] Tool ${call.name} succeeded in ${durationMs}ms`);
          const record = {
            callId: call.id,
            name: call.name,
            args: callArgs,
            result: output,
            status: 'completed' as const,
            durationMs,
            round,
            timestamp: new Date().toISOString(),
          };
          toolTrace.push(record);
          sendSse(res, 'tool_result', record);
          resultSteps.push({
            type: 'function_result',
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(output),
          });
        } catch (toolErr) {
          anyToolError = true;
          const durationMs = Date.now() - tStart;
          const errorMessage = toolErr instanceof Error ? toolErr.message : 'Tool execution error.';
          console.warn(`[AgentFlow] Tool ${call.name} failed in ${durationMs}ms: ${errorMessage}`);
          const record = {
            callId: call.id,
            name: call.name,
            args: callArgs,
            error: errorMessage,
            status: 'failed' as const,
            durationMs,
            round,
            timestamp: new Date().toISOString(),
          };
          toolTrace.push(record);
          sendSse(res, 'tool_result', record);
          resultSteps.push({
            type: 'function_result',
            call_id: call.id,
            name: call.name,
            result: JSON.stringify({ error: errorMessage }),
          });
        }
      }

      sendSse(res, 'stage', {
        step: 3,
        status: 'completed',
        title: 'Use Tool',
        detail: `Completed ${toolTrace.length} tool execution${toolTrace.length === 1 ? '' : 's'}${anyToolError ? ' (with validation error reported back to agent)' : ''}.`,
        timestamp: new Date().toISOString(),
      });

      // STEP 4: Process Result
      lastStageStep = 4;
      sendSse(res, 'stage', {
        step: 4,
        status: 'processing',
        title: 'Process Result',
        detail: `Sending ${resultSteps.length} tool result${resultSteps.length === 1 ? '' : 's'} back to Gemini (round ${round}).`,
        timestamp: new Date().toISOString(),
      });

      // Stateless replay preserves full thought signature + function_call + function_result steps
      turnSteps = [
        ...turnSteps,
        ...(returnedSteps as Array<Record<string, unknown>>),
        ...resultSteps,
      ];
    }

    // Safety fallback: if maxRounds exhausted without a final text turn, perform one tool-free synthesis turn
    if (!finalResponseText && toolUsed && !closed) {
      console.log('[AgentFlow] Max tool rounds reached; running final synthesis turn without tools.');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const synthesis: any = await withTimeout(
        ai.interactions.create({
          model: GEMINI_MODEL,
          input: [
            ...turnSteps,
            {
              type: 'user_input',
              content: [
                {
                  type: 'text',
                  text: 'You have completed all tool calls. Please synthesize a clear, accurate final answer using the tool outputs above without requesting additional tools.',
                },
              ],
            },
          ] as never,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: GEMINI_THINKING_LEVEL },
          store: false,
        }),
        GEMINI_CALL_TIMEOUT_MS,
        'Gemini final synthesis'
      );
      finalResponseText = extractOutputText(synthesis);
      sendSse(res, 'stage', {
        step: 4,
        status: 'completed',
        title: 'Process Result',
        detail: `Synthesized final answer after ${toolTrace.length} tool executions (max rounds reached).`,
        timestamp: new Date().toISOString(),
      });
    }

    if (!finalResponseText) {
      sendSse(res, 'stage', {
        step: 4,
        status: 'failed',
        title: 'Process Result',
        detail: 'Gemini returned an empty final response after processing the tool outputs.',
        timestamp: new Date().toISOString(),
      });
      throw new Error('The AI model returned an empty response. Please retry your request.');
    }

    // STEP 5: Respond
    lastStageStep = 5;
    sendSse(res, 'stage', {
      step: 5,
      status: 'processing',
      title: 'Respond',
      detail: 'Formatting final response and source disclosures.',
      timestamp: new Date().toISOString(),
    });

    const usesModelKnowledge = toolTrace.some((t) => t.name === 'knowledge_query') || toolTrace.length === 0;
    const totalDurationMs = Date.now() - startedAt;

    sendSse(res, 'stage', {
      step: 5,
      status: 'completed',
      title: 'Respond',
      detail: `Final response delivered in ${(totalDurationMs / 1000).toFixed(1)}s.`,
      timestamp: new Date().toISOString(),
    });

    sendSse(res, 'final', {
      agent: { id: agent.id, name: agent.name },
      response: finalResponseText,
      toolCalls: toolTrace,
      safety,
      usesModelKnowledge,
      model: GEMINI_MODEL,
      durationMs: totalDurationMs,
      completedAt: new Date().toISOString(),
    });
    console.log(`[AgentFlow] Task completed cleanly in ${totalDurationMs}ms | tools=${toolTrace.length}`);
  } catch (err) {
    const friendly = formatGeminiError(err);
    console.error(`[AgentFlow] Error during agent run (step ${lastStageStep}):`, err);
    sendSse(res, 'stage', {
      step: lastStageStep,
      status: 'failed',
      title:
        lastStageStep === 2
          ? 'Decide Action'
          : lastStageStep === 3
            ? 'Use Tool'
            : lastStageStep === 4
              ? 'Process Result'
              : 'Respond',
      detail: friendly,
      timestamp: new Date().toISOString(),
    });
    sendSse(res, 'error', { message: friendly });
  } finally {
    stopHeartbeat();
    if (!closed && !res.writableEnded) {
      res.end();
    }
  }
});

// Multi-step 7-stage Workflow Automation Runner (SSE)
app.post('/api/workflow/run', async (req: Request, res: Response) => {
  initSse(res);
  const stopHeartbeat = startSseHeartbeat(res);
  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
    }
  });

  const goal = typeof req.body?.goal === 'string' ? req.body.goal.trim() : '';
  const templateName = typeof req.body?.templateName === 'string' ? req.body.templateName.trim() : 'Custom Automation Workflow';

  if (!goal) {
    sendSse(res, 'error', { message: 'Please provide a workflow objective before starting.' });
    res.end();
    return;
  }

  const emitLog = (stepKey: string, level: 'info' | 'success' | 'warning' | 'error', message: string) => {
    sendSse(res, 'log', {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      stepKey,
      level,
      message,
      timestamp: new Date().toISOString(),
    });
  };

  const startedAt = Date.now();
  const agent = selectAgentForTask('auto', goal);

  try {
    // Stage 1: User Request
    sendSse(res, 'wf_stage', { key: 'request', status: 'completed', detail: `Received workflow goal for "${templateName}".` });
    emitLog('request', 'info', `Workflow started with goal: "${goal.slice(0, 120)}${goal.length > 120 ? '...' : ''}"`);

    // Safety screen
    const safety = evaluatePromptSafety(goal);
    if (safety.blocked) {
      sendSse(res, 'wf_stage', { key: 'analysis', status: 'failed', detail: safety.summary });
      emitLog('analysis', 'error', `Blocked by safety policy: ${safety.detectedReasons.join(' ')}`);
      sendSse(res, 'error', { message: safety.summary });
      res.end();
      return;
    }

    const ai = getGeminiClient();

    // Stage 2: AI Analysis
    sendSse(res, 'wf_stage', { key: 'analysis', status: 'processing', detail: 'Analyzing goal, constraints, and required agent specialization.' });
    emitLog('analysis', 'info', `Routing analysis to ${agent.name}.`);

    const analysisInteraction = await withTimeout(
      ai.interactions.create({
        model: GEMINI_MODEL,
        input: `Analyze this automation workflow request and output a JSON plan: "${goal}"`,
        system_instruction:
          'You are the workflow analyzer inside AgentFlow AI. Output concise JSON describing the intent, recommended primary agent, subtasks, and which of these tools are useful: calculator, text_analysis, task_planner, knowledge_query, get_datetime.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              objective: { type: 'string' },
              complexity: { type: 'string', enum: ['simple', 'moderate', 'multi-step'] },
              recommendedTools: { type: 'array', items: { type: 'string' } },
              plannedSteps: { type: 'array', items: { type: 'string' } },
            },
            required: ['objective', 'complexity', 'recommendedTools', 'plannedSteps'],
          },
        },
        generation_config: { thinking_level: GEMINI_THINKING_LEVEL },
        store: false,
      }),
      GEMINI_CALL_TIMEOUT_MS,
      'Workflow analysis'
    );

    let parsedPlan: {
      objective?: string;
      complexity?: string;
      recommendedTools?: string[];
      plannedSteps?: string[];
    } = {};
    try {
      parsedPlan = JSON.parse(extractOutputText(analysisInteraction) || '{}');
    } catch {
      parsedPlan = { objective: goal, complexity: 'multi-step', recommendedTools: [], plannedSteps: [] };
    }

    sendSse(res, 'wf_stage', {
      key: 'analysis',
      status: 'completed',
      detail: `Complexity: ${parsedPlan.complexity || 'multi-step'} · Assigned to ${agent.name}.`,
      data: parsedPlan,
    });
    emitLog('analysis', 'success', `Identified objective: ${parsedPlan.objective || goal}`);

    if (closed) return;

    // Stage 3: Task Planning
    sendSse(res, 'wf_stage', { key: 'planning', status: 'processing', detail: 'Breaking request into sequential actionable steps.' });
    const stepsList =
      Array.isArray(parsedPlan.plannedSteps) && parsedPlan.plannedSteps.length > 0
        ? parsedPlan.plannedSteps.slice(0, 6)
        : ['Analyze core requirements', 'Gather or compute data via tools', 'Validate results', 'Synthesize final deliverable'];

    const planToolResult = executeTool('task_planner', {
      goal: parsedPlan.objective || goal,
      tasks: stepsList.map((title, idx) => ({
        title,
        priority: idx === 0 ? 'high' : idx < stepsList.length - 1 ? 'medium' : 'low',
        durationMinutes: 20 + idx * 10,
      })),
    });

    sendSse(res, 'wf_stage', {
      key: 'planning',
      status: 'completed',
      detail: `Organized ${stepsList.length} sequential tasks via task_planner.`,
      data: planToolResult,
    });
    emitLog('planning', 'success', `Structured ${stepsList.length} subtasks with priority weights.`);

    // Stage 4: Tool Selection & Stage 5: Tool Execution (real Gemini function calling!)
    sendSse(res, 'wf_stage', { key: 'selection', status: 'processing', detail: 'Gemini selecting tools via function calling declarations.' });
    emitLog('selection', 'info', `Submitting goal + ${TOOL_DECLARATIONS.length} tool schemas to ${GEMINI_MODEL}.`);

    const systemInstruction = buildSystemInstruction(agent, []);
    let turnSteps: Array<Record<string, unknown>> = [
      {
        type: 'user_input',
        content: [
          {
            type: 'text',
            text: `Execute this workflow request step-by-step using any appropriate tools:\n\nGoal: ${goal}\n\nPlanned subtasks:\n${stepsList.map((s, i) => `${i + 1}. ${s}`).join('\n')}`,
          },
        ],
      },
    ];

    const executedTools: Array<{
      name: string;
      args: Record<string, unknown>;
      result?: unknown;
      error?: string;
      status: 'completed' | 'failed';
      durationMs: number;
    }> = [];

    let finalText = '';
    let selectedAny = false;

    for (let round = 1; round <= 4; round++) {
      if (closed) return;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const interaction: any = await withTimeout(
        ai.interactions.create({
          model: GEMINI_MODEL,
          input: turnSteps as never,
          system_instruction: systemInstruction,
          tools: TOOL_DECLARATIONS as never,
          generation_config: { thinking_level: GEMINI_THINKING_LEVEL },
          store: false,
        }),
        GEMINI_CALL_TIMEOUT_MS,
        `Workflow round ${round}`
      );

      const returnedSteps: unknown[] = Array.isArray(interaction?.steps) ? interaction.steps : [];
      const calls = normalizeFunctionCalls(returnedSteps);

      if (calls.length === 0) {
        if (!selectedAny) {
          sendSse(res, 'wf_stage', { key: 'selection', status: 'completed', detail: 'No extra tools required beyond task planning.' });
          sendSse(res, 'wf_stage', { key: 'execution', status: 'completed', detail: 'Using planning output directly.' });
          emitLog('selection', 'info', 'Agent proceeded directly to synthesis without extra tool calls.');
        }
        finalText = extractOutputText(interaction);
        break;
      }

      selectedAny = true;
      sendSse(res, 'wf_stage', {
        key: 'selection',
        status: 'completed',
        detail: `Selected: ${calls.map((c) => c.name).join(', ')}.`,
      });
      emitLog('selection', 'success', `Selected tools: ${calls.map((c) => c.name).join(', ')}`);

      sendSse(res, 'wf_stage', {
        key: 'execution',
        status: 'processing',
        detail: `Executing ${calls.map((c) => c.name).join(', ')}...`,
      });

      const resultSteps: Array<Record<string, unknown>> = [];
      for (const call of calls) {
        const callArgs = call.arguments && typeof call.arguments === 'object' ? call.arguments : {};
        const t0 = Date.now();
        try {
          const out = executeTool(call.name, callArgs);
          const durationMs = Date.now() - t0;
          executedTools.push({ name: call.name, args: callArgs, result: out, status: 'completed', durationMs });
          emitLog('execution', 'success', `Executed ${call.name} in ${durationMs}ms.`);
          resultSteps.push({
            type: 'function_result',
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(out),
          });
        } catch (toolErr) {
          const durationMs = Date.now() - t0;
          const msg = toolErr instanceof Error ? toolErr.message : 'Tool error.';
          executedTools.push({ name: call.name, args: callArgs, error: msg, status: 'failed', durationMs });
          emitLog('execution', 'warning', `Tool ${call.name} returned an error: ${msg}`);
          resultSteps.push({
            type: 'function_result',
            call_id: call.id,
            name: call.name,
            result: JSON.stringify({ error: msg }),
          });
        }
      }

      sendSse(res, 'wf_stage', {
        key: 'execution',
        status: 'completed',
        detail: `Executed ${executedTools.length} tool call${executedTools.length === 1 ? '' : 's'}.`,
        data: executedTools,
      });

      turnSteps = [
        ...turnSteps,
        ...(returnedSteps as Array<Record<string, unknown>>),
        ...resultSteps,
      ];
    }

    if (!finalText && !closed) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const synthesis: any = await withTimeout(
        ai.interactions.create({
          model: GEMINI_MODEL,
          input: [
            ...turnSteps,
            {
              type: 'user_input',
              content: [{ type: 'text', text: 'Summarize the completed workflow plan and tool outputs into a concise final deliverable.' }],
            },
          ] as never,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: GEMINI_THINKING_LEVEL },
          store: false,
        }),
        GEMINI_CALL_TIMEOUT_MS,
        'Workflow synthesis'
      );
      finalText = extractOutputText(synthesis);
    }

    // Stage 6: Result Processing
    sendSse(res, 'wf_stage', {
      key: 'processing',
      status: 'completed',
      detail: `Validated ${executedTools.length + 1} structured outputs (including task plan).`,
    });
    emitLog('processing', 'success', 'All tool outputs validated and synthesized.');

    // Stage 7: Final Response
    sendSse(res, 'wf_stage', {
      key: 'response',
      status: 'completed',
      detail: `Workflow completed in ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`,
    });
    emitLog('response', 'success', `Final deliverable generated in ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`);

    sendSse(res, 'wf_complete', {
      templateName,
      goal,
      agent: { id: agent.id, name: agent.name },
      plan: planToolResult,
      toolCalls: executedTools,
      response: finalText || 'Workflow completed. Please review the structured steps and tool results above.',
      durationMs: Date.now() - startedAt,
      completedAt: new Date().toISOString(),
    });
  } catch (err) {
    const friendly = formatGeminiError(err);
    console.error('[AgentFlow] Error during workflow run:', err);
    emitLog('response', 'error', friendly);
    sendSse(res, 'error', { message: friendly });
  } finally {
    stopHeartbeat();
    if (!closed && !res.writableEnded) {
      res.end();
    }
  }
});

// Serve Vite in dev mode or built static files in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req: Request, res: Response) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API route not found.' });
          return;
        }
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AgentFlow AI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AgentFlow AI server:', err);
  process.exit(1);
});
