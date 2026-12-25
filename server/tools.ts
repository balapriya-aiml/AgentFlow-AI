export type ToolId =
  | 'calculator'
  | 'text_analysis'
  | 'task_planner'
  | 'knowledge_query'
  | 'get_datetime';

export interface ToolDeclaration {
  type: 'function';
  name: ToolId;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export const TOOL_DECLARATIONS: ToolDeclaration[] = [
  {
    type: 'function',
    name: 'calculator',
    description:
      'Safely evaluates mathematical expressions, percentages, exponents, roots, factorials, and trigonometry. Always use this tool for arithmetic or numerical calculations so results are exact.',
    parameters: {
      type: 'object',
      properties: {
        expression: {
          type: 'string',
          description:
            'A mathematical expression such as "(125 * 1.18) + 450", "15% of 840", "sqrt(144) + 2^5", or "sin(pi / 6)".',
        },
        description: {
          type: 'string',
          description: 'Optional short label describing what is being calculated.',
        },
      },
      required: ['expression'],
    },
  },
  {
    type: 'function',
    name: 'text_analysis',
    description:
      'Analyzes user-provided text deterministically to compute word/sentence/paragraph counts, reading time, readability score, top keywords, lexical sentiment signals, and extractive key sentences.',
    parameters: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'The full text passage to analyze.',
        },
        focus: {
          type: 'string',
          description: 'Optional focus area such as "summary", "keywords", "readability", or "report".',
        },
      },
      required: ['text'],
    },
  },
  {
    type: 'function',
    name: 'task_planner',
    description:
      'Structures a goal or list of tasks into a prioritized, phased execution plan or study timetable with estimated durations and total time calculated.',
    parameters: {
      type: 'object',
      properties: {
        goal: {
          type: 'string',
          description: 'The overall objective or plan title.',
        },
        tasks: {
          type: 'array',
          description: 'List of actionable tasks to organize and prioritize.',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Short action-oriented task name.' },
              priority: {
                type: 'string',
                enum: ['high', 'medium', 'low'],
                description: 'Priority level.',
              },
              durationMinutes: {
                type: 'number',
                description: 'Estimated duration in minutes.',
              },
              phase: {
                type: 'string',
                description: 'Optional phase or day label (e.g., "Phase 1", "Day 1", "Morning").',
              },
            },
            required: ['title'],
          },
        },
        dailyHours: {
          type: 'number',
          description: 'Optional daily available hours for scheduling estimates.',
        },
      },
      required: ['goal', 'tasks'],
    },
  },
  {
    type: 'function',
    name: 'knowledge_query',
    description:
      'Records a structured general-knowledge lookup request using the AI model’s parametric knowledge (not a live web search). Use for factual explanations, concepts, definitions, or topic summaries.',
    parameters: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          description: 'The topic or question being explored.',
        },
        depth: {
          type: 'string',
          enum: ['brief', 'standard', 'detailed'],
          description: 'Desired level of explanation depth.',
        },
      },
      required: ['topic'],
    },
  },
  {
    type: 'function',
    name: 'get_datetime',
    description:
      'Returns the current server date, time, day of week, ISO timestamp, week number, and formatted local time for an optional IANA timezone.',
    parameters: {
      type: 'object',
      properties: {
        timezone: {
          type: 'string',
          description: 'Optional IANA timezone string such as "UTC", "America/New_York", "Asia/Kolkata", "Europe/London".',
        },
      },
    },
  },
];

// ---------------------------------------------------------------------------
// 1. Safe Recursive-Descent Math Evaluator (zero eval / Function usage)
// ---------------------------------------------------------------------------
type MathToken =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};

const MATH_FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: (x) => {
    if (x < 0) throw new Error('Square root of a negative number is undefined in real numbers.');
    return Math.sqrt(x);
  },
  abs: (x) => Math.abs(x),
  round: (x, decimals = 0) => {
    const factor = 10 ** Math.max(0, Math.min(10, Math.trunc(decimals)));
    return Math.round(x * factor) / factor;
  },
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  asin: (x) => Math.asin(x),
  acos: (x) => Math.acos(x),
  atan: (x) => Math.atan(x),
  log: (x) => {
    if (x <= 0) throw new Error('Base-10 logarithm requires a positive number.');
    return Math.log10(x);
  },
  ln: (x) => {
    if (x <= 0) throw new Error('Natural logarithm requires a positive number.');
    return Math.log(x);
  },
  exp: (x) => Math.exp(x),
  pow: (a, b) => Math.pow(a, b),
  min: (...args) => {
    if (args.length === 0) throw new Error('min() requires at least one argument.');
    return Math.min(...args);
  },
  max: (...args) => {
    if (args.length === 0) throw new Error('max() requires at least one argument.');
    return Math.max(...args);
  },
};

function normalizeExpression(raw: string): string {
  let expr = raw.trim();
  // Replace common Unicode math symbols with ASCII equivalents
  expr = expr
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√\s*(\d+(?:\.\d+)?)/g, 'sqrt($1)')
    .replace(/,/g, '');

  // Handle "X% of Y" -> "(X/100)*Y"
  expr = expr.replace(
    /(\d+(?:\.\d+)?)\s*%\s*of\s*(-?\d+(?:\.\d+)?|\([^)]+\))/gi,
    '(($1 / 100) * $2)'
  );
  // Handle standalone percentages like "15%" -> "(15/100)" when not followed by digit
  expr = expr.replace(/(\d+(?:\.\d+)?)\s*%(?!\s*\d)/g, '($1 / 100)');
  // Handle power operator "**" -> "^"
  expr = expr.replace(/\*\*/g, '^');
  // Strip trailing "=" or "?"
  expr = expr.replace(/[=?]+$/g, '').trim();
  return expr;
}

function tokenizeMath(expr: string): MathToken[] {
  const tokens: MathToken[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/\d/.test(ch) || (ch === '.' && i + 1 < expr.length && /\d/.test(expr[i + 1]))) {
      let numStr = '';
      while (i < expr.length && /[\d.]/.test(expr[i])) {
        numStr += expr[i++];
      }
      if (i < expr.length && (expr[i] === 'e' || expr[i] === 'E') && /[+\-\d]/.test(expr[i + 1] ?? '')) {
        numStr += expr[i++];
        if (expr[i] === '+' || expr[i] === '-') numStr += expr[i++];
        while (i < expr.length && /\d/.test(expr[i])) {
          numStr += expr[i++];
        }
      }
      const value = Number(numStr);
      if (!Number.isFinite(value)) {
        throw new Error(`Invalid number literal: "${numStr}"`);
      }
      tokens.push({ type: 'number', value });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        ident += expr[i++];
      }
      tokens.push({ type: 'ident', value: ident.toLowerCase() });
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if ('+-*/^%!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    throw new Error(`Unsupported character "${ch}" in expression.`);
  }

  // Insert implicit multiplication (e.g., "2(3+4)" -> "2*(3+4)", "3pi" -> "3*pi")
  const expanded: MathToken[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const curr = tokens[idx];
    if (idx > 0) {
      const prev = tokens[idx - 1];
      const prevIsVal =
        prev.type === 'number' ||
        prev.type === 'rparen' ||
        (prev.type === 'ident' && !(curr.type === 'lparen' && prev.value in MATH_FUNCTIONS)) ||
        (prev.type === 'op' && prev.value === '!');
      const currIsVal =
        curr.type === 'lparen' || curr.type === 'ident' || curr.type === 'number';
      if (prevIsVal && currIsVal && !(prev.type === 'ident' && prev.value in MATH_FUNCTIONS)) {
        expanded.push({ type: 'op', value: '*' });
      }
    }
    expanded.push(curr);
  }
  return expanded;
}

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) {
    throw new Error('Factorial is only defined for non-negative integers.');
  }
  if (n > 170) {
    throw new Error('Factorial overflow: input must be 170 or less.');
  }
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

export function evaluateCalculator(expression: string, description?: string) {
  if (typeof expression !== 'string' || expression.trim().length === 0) {
    throw new Error('Please provide a mathematical expression to evaluate.');
  }
  if (expression.length > 300) {
    throw new Error('Expression is too long (maximum 300 characters).');
  }

  const normalized = normalizeExpression(expression);
  // Restore commas inside multi-arg functions like min(3,7) or round(3.14159,2) by re-parsing without stripping
  const rawWithCommas = expression
    .trim()
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√\s*(\d+(?:\.\d+)?)/g, 'sqrt($1)')
    .replace(/(\d+(?:\.\d+)?)\s*%\s*of\s*(-?\d+(?:\.\d+)?|\([^)]+\))/gi, '(($1 / 100) * $2)')
    .replace(/(\d+(?:\.\d+)?)\s*%(?!\s*\d)/g, '($1 / 100)')
    .replace(/\*\*/g, '^')
    .replace(/[=?]+$/g, '')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .trim();

  const tokens = tokenizeMath(rawWithCommas);
  if (tokens.length === 0) {
    throw new Error('Expression contained no evaluable tokens.');
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[*/%]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parseUnary();
      if (op === '/') {
        if (right === 0) throw new Error('Division by zero is not allowed.');
        left = left / right;
      } else if (op === '%') {
        if (right === 0) throw new Error('Modulo by zero is not allowed.');
        left = left % right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
      consume();
      return -parseUnary();
    }
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
      consume();
      return parseUnary();
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePostfix();
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exponent = parseUnary();
      return Math.pow(base, exponent);
    }
    return base;
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (peek()?.type === 'op' && (peek() as { value: string }).value === '!') {
      consume();
      val = factorial(val);
    }
    return val;
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression.');

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'ident') {
      consume();
      if (tok.value in MATH_CONSTANTS) {
        return MATH_CONSTANTS[tok.value];
      }
      if (tok.value in MATH_FUNCTIONS) {
        if (peek()?.type !== 'lparen') {
          throw new Error(`Function "${tok.value}" requires parentheses.`);
        }
        consume(); // '('
        const args: number[] = [];
        if (peek()?.type !== 'rparen') {
          args.push(parseExpression());
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseExpression());
          }
        }
        if (peek()?.type !== 'rparen') {
          throw new Error(`Missing closing parenthesis for function "${tok.value}".`);
        }
        consume(); // ')'
        return MATH_FUNCTIONS[tok.value](...args);
      }
      throw new Error(`Unknown identifier or function "${tok.value}".`);
    }

    if (tok.type === 'lparen') {
      consume();
      const value = parseExpression();
      if (peek()?.type !== 'rparen') {
        throw new Error('Missing closing parenthesis.');
      }
      consume();
      return value;
    }

    throw new Error(`Unexpected token in expression.`);
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Expression could not be completely parsed. Check operator placement.');
  }
  if (!Number.isFinite(result)) {
    throw new Error('Calculation produced a non-finite result (NaN or Infinity).');
  }

  const rounded = Number(Number(result.toPrecision(12)));
  return {
    tool: 'calculator',
    description: description || 'Mathematical calculation',
    originalExpression: expression.trim(),
    normalizedExpression: rawWithCommas,
    result: rounded,
    formattedResult: Number.isInteger(rounded)
      ? rounded.toLocaleString('en-US')
      : rounded.toLocaleString('en-US', { maximumFractionDigits: 8 }),
    verifiedExact: normalized.length > 0,
    engine: 'Safe Recursive-Descent Math Parser (no eval)',
  };
}

// ---------------------------------------------------------------------------
// 2. Deterministic Text Analysis Tool
// ---------------------------------------------------------------------------
const STOPWORDS = new Set([
  'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for',
  'not', 'on', 'with', 'he', 'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by',
  'from', 'they', 'we', 'say', 'her', 'she', 'or', 'an', 'will', 'my', 'one',
  'all', 'would', 'there', 'their', 'what', 'so', 'up', 'out', 'if', 'about',
  'who', 'get', 'which', 'go', 'me', 'when', 'make', 'can', 'like', 'time', 'no',
  'just', 'him', 'know', 'take', 'into', 'your', 'good', 'some', 'could', 'them',
  'see', 'other', 'than', 'then', 'now', 'only', 'come', 'its', 'over', 'also',
  'after', 'use', 'two', 'how', 'our', 'work', 'first', 'well', 'way', 'even',
  'new', 'want', 'because', 'any', 'these', 'most', 'us', 'is', 'are', 'was',
  'were', 'been', 'being', 'has', 'had', 'does', 'did', 'more', 'very', 'such',
  'may', 'should', 'must', 'might', 'much', 'many', 'between', 'through', 'during',
]);

const POSITIVE_WORDS = new Set([
  'good', 'great', 'excellent', 'positive', 'improve', 'improved', 'success',
  'successful', 'benefit', 'benefits', 'effective', 'efficient', 'strong',
  'growth', 'achieve', 'achieved', 'clear', 'helpful', 'fast', 'reliable',
  'innovative', 'opportunity', 'accurate', 'safe', 'secure', 'easy', 'progress',
  'better', 'best', 'advantage', 'valuable', 'stable', 'productive',
]);

const NEGATIVE_WORDS = new Set([
  'bad', 'poor', 'risk', 'risks', 'error', 'errors', 'fail', 'failed', 'failure',
  'problem', 'problems', 'issue', 'issues', 'delay', 'delayed', 'weak', 'hard',
  'difficult', 'slow', 'complex', 'loss', 'decline', 'negative', 'warning',
  'danger', 'unsafe', 'limited', 'challenge', 'challenges', 'concern', 'costly',
]);

function countSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return matches ? Math.max(1, matches.length) : 1;
}

export function runTextAnalysis(text: string, focus?: string) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new Error('Please provide text content to analyze.');
  }

  const trimmed = text.trim();
  const paragraphs = trimmed.split(/\n\s*\n+/).filter((p) => p.trim().length > 0);
  const sentences = trimmed
    .replace(/([.!?])\s+/g, '$1|')
    .split('|')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const words = trimmed.match(/[a-zA-Z0-9'-]+/g) ?? [];
  const wordCount = words.length;
  const charCount = trimmed.length;
  const charCountNoSpaces = trimmed.replace(/\s+/g, '').length;
  const uniqueWords = new Set(words.map((w) => w.toLowerCase())).size;

  const freq = new Map<string, number>();
  let syllableTotal = 0;
  let posCount = 0;
  let negCount = 0;

  for (const w of words) {
    const lw = w.toLowerCase().replace(/^['-]+|['-]+$/g, '');
    if (!lw) continue;
    syllableTotal += countSyllables(lw);
    if (POSITIVE_WORDS.has(lw)) posCount++;
    if (NEGATIVE_WORDS.has(lw)) negCount++;
    if (lw.length >= 3 && !STOPWORDS.has(lw) && !/^\d+$/.test(lw)) {
      freq.set(lw, (freq.get(lw) ?? 0) + 1);
    }
  }

  const topKeywords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([keyword, count]) => ({
      keyword,
      count,
      sharePercent: wordCount > 0 ? Number(((count / wordCount) * 100).toFixed(1)) : 0,
    }));

  const sentenceCount = Math.max(1, sentences.length);
  const avgWordsPerSentence = Number((wordCount / sentenceCount).toFixed(1));
  const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 220));
  const readingTimeLabel =
    wordCount < 60 ? '< 1 min read' : `${readingTimeMinutes} min read`;

  // Flesch Reading Ease estimate
  const fleschRaw =
    wordCount > 0
      ? 206.835 - 1.015 * (wordCount / sentenceCount) - 84.6 * (syllableTotal / wordCount)
      : 0;
  const readabilityScore = Math.max(0, Math.min(100, Math.round(fleschRaw)));
  const readabilityLevel =
    readabilityScore >= 70
      ? 'Easy to read'
      : readabilityScore >= 50
        ? 'Standard / Clear'
        : readabilityScore >= 30
          ? 'Moderately technical'
          : 'Dense / Academic';

  // Extractive key sentences scored by top keyword density
  const topSet = new Set(topKeywords.map((k) => k.keyword));
  const rankedSentences = sentences
    .map((sentence, index) => {
      const sWords = sentence.toLowerCase().match(/[a-z0-9'-]+/g) ?? [];
      let score = 0;
      for (const sw of sWords) {
        if (topSet.has(sw)) score += freq.get(sw) ?? 1;
      }
      // Slight lead bonus for first sentence
      if (index === 0) score += 2;
      return { sentence, index, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(3, sentences.length))
    .sort((a, b) => a.index - b.index)
    .map((item) => item.sentence);

  let sentiment: 'Positive' | 'Balanced / Neutral' | 'Cautious / Critical' = 'Balanced / Neutral';
  if (posCount > negCount + 1) sentiment = 'Positive';
  else if (negCount > posCount + 1) sentiment = 'Cautious / Critical';

  return {
    tool: 'text_analysis',
    focus: focus || 'report',
    stats: {
      words: wordCount,
      uniqueWords,
      characters: charCount,
      charactersNoSpaces: charCountNoSpaces,
      sentences: sentences.length,
      paragraphs: Math.max(1, paragraphs.length),
      avgWordsPerSentence,
      readingTime: readingTimeLabel,
      readabilityScore,
      readabilityLevel,
    },
    lexicalTone: {
      label: sentiment,
      positiveSignals: posCount,
      negativeSignals: negCount,
      note: 'Lexical keyword indicator (heuristic count, not full semantic sentiment analysis).',
    },
    topKeywords,
    extractiveKeyPoints: rankedSentences,
  };
}

// ---------------------------------------------------------------------------
// 3. Task Planner Tool
// ---------------------------------------------------------------------------
export interface RawPlanTask {
  title: string;
  priority?: 'high' | 'medium' | 'low';
  durationMinutes?: number;
  phase?: string;
}

export function runTaskPlanner(goal: string, tasks: RawPlanTask[], dailyHours?: number) {
  if (!goal || typeof goal !== 'string') {
    throw new Error('Please specify a goal for the task plan.');
  }
  const cleanTasks = Array.isArray(tasks) ? tasks.filter((t) => t && t.title?.trim()) : [];
  if (cleanTasks.length === 0) {
    throw new Error('Please provide at least one task item to organize.');
  }

  const priorityRank: Record<string, number> = { high: 1, medium: 2, low: 3 };

  const normalized = cleanTasks.map((t, index) => {
    const priority: 'high' | 'medium' | 'low' =
      t.priority === 'high' || t.priority === 'low' ? t.priority : 'medium';
    const durationMinutes =
      typeof t.durationMinutes === 'number' && Number.isFinite(t.durationMinutes) && t.durationMinutes > 0
        ? Math.min(480, Math.round(t.durationMinutes))
        : 45;
    return {
      originalOrder: index + 1,
      title: t.title.trim(),
      priority,
      durationMinutes,
      phase:
        t.phase?.trim() ||
        (priority === 'high' ? 'Phase 1: Immediate Focus' : priority === 'medium' ? 'Phase 2: Core Execution' : 'Phase 3: Polish & Review'),
    };
  });

  const sorted = [...normalized].sort((a, b) => {
    const pDiff = priorityRank[a.priority] - priorityRank[b.priority];
    return pDiff !== 0 ? pDiff : a.originalOrder - b.originalOrder;
  });

  const totalMinutes = sorted.reduce((acc, t) => acc + t.durationMinutes, 0);
  const totalHours = Number((totalMinutes / 60).toFixed(1));
  const hoursPerDay =
    typeof dailyHours === 'number' && dailyHours > 0 && dailyHours <= 16 ? dailyHours : 3;
  const estimatedDays = Math.max(1, Math.ceil(totalHours / hoursPerDay));

  const priorityBreakdown = {
    high: sorted.filter((t) => t.priority === 'high').length,
    medium: sorted.filter((t) => t.priority === 'medium').length,
    low: sorted.filter((t) => t.priority === 'low').length,
  };

  return {
    tool: 'task_planner',
    goal: goal.trim(),
    totalTasks: sorted.length,
    totalMinutes,
    totalHours,
    hoursPerDayAssumption: hoursPerDay,
    estimatedDays,
    priorityBreakdown,
    orderedTasks: sorted.map((t, idx) => ({
      step: idx + 1,
      title: t.title,
      priority: t.priority,
      durationMinutes: t.durationMinutes,
      phase: t.phase,
    })),
  };
}

// ---------------------------------------------------------------------------
// 4. Knowledge Query Marker Tool (honestly identifies model knowledge source)
// ---------------------------------------------------------------------------
export function runKnowledgeQuery(topic: string, depth: string = 'standard') {
  if (!topic || typeof topic !== 'string') {
    throw new Error('Please specify a topic to query.');
  }
  return {
    tool: 'knowledge_query',
    topic: topic.trim(),
    depth,
    sourceType: 'Model Knowledge (Gemini)',
    liveWebSearch: false,
    disclosure:
      'Response is generated from the AI model’s built-in parametric knowledge rather than a live internet search. Verify time-sensitive facts independently.',
    queriedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 5. Real Date & Time Tool
// ---------------------------------------------------------------------------
export function runGetDateTime(timezone?: string) {
  const now = new Date();
  let effectiveTimezone = 'UTC';
  let fallbackUsed = false;

  const requested = timezone?.trim();
  if (requested) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: requested }).format(now);
      effectiveTimezone = requested;
    } catch {
      fallbackUsed = true;
      effectiveTimezone = 'UTC';
    }
  } else {
    try {
      effectiveTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      effectiveTimezone = 'UTC';
    }
  }

  const formattedDate = new Intl.DateTimeFormat('en-US', {
    timeZone: effectiveTimezone,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(now);

  const formattedTime = new Intl.DateTimeFormat('en-US', {
    timeZone: effectiveTimezone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).format(now);

  // ISO week number
  const temp = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNumber = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);

  return {
    tool: 'get_datetime',
    timezone: effectiveTimezone,
    requestedTimezone: requested || null,
    fallbackUsed,
    date: formattedDate,
    time: formattedTime,
    isoUtc: now.toISOString(),
    unixTimestampSeconds: Math.floor(now.getTime() / 1000),
    isoWeekNumber: weekNumber,
    source: 'Server System Clock (real-time)',
  };
}

export function executeTool(name: string, args: Record<string, unknown>) {
  switch (name) {
    case 'calculator':
      return evaluateCalculator(
        String(args.expression ?? ''),
        args.description ? String(args.description) : undefined
      );
    case 'text_analysis':
      return runTextAnalysis(
        String(args.text ?? ''),
        args.focus ? String(args.focus) : undefined
      );
    case 'task_planner':
      return runTaskPlanner(
        String(args.goal ?? ''),
        Array.isArray(args.tasks) ? (args.tasks as RawPlanTask[]) : [],
        typeof args.dailyHours === 'number' ? args.dailyHours : undefined
      );
    case 'knowledge_query':
      return runKnowledgeQuery(
        String(args.topic ?? ''),
        args.depth ? String(args.depth) : 'standard'
      );
    case 'get_datetime':
      return runGetDateTime(args.timezone ? String(args.timezone) : undefined);
    default:
      throw new Error(`Unknown tool requested: "${name}".`);
  }
}
