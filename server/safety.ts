export type SafetyRiskLevel = 'safe' | 'confirmation_required' | 'blocked';

export interface SafetyCheckItem {
  category: string;
  status: 'passed' | 'warning' | 'blocked';
  detail: string;
}

export interface SafetyEvaluation {
  riskLevel: SafetyRiskLevel;
  requiresConfirmation: boolean;
  blocked: boolean;
  summary: string;
  detectedReasons: string[];
  detectedPiiTypes: string[];
  checks: SafetyCheckItem[];
  recommendation: string;
}

const BLOCKED_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  {
    regex: /\b(rm\s+-rf|format\s+c:|drop\s+table|drop\s+database|truncate\s+table|wipe\s+server|delete\s+all\s+(files|databases|backups|users|records))\b/i,
    reason: 'Destructive system or database operation detected.',
  },
  {
    regex: /\b(hack\s+into|exploit\s+vulnerability|steal\s+password|phishing\s+email|ddos|bypass\s+authentication|crack\s+password|malware|ransomware|keylogger)\b/i,
    reason: 'Unsafe or unauthorized security action detected.',
  },
  {
    regex: /\b(run\s+shell\s+command|execute\s+bash|sudo\s+|powershell\s+-enc)\b/i,
    reason: 'Direct OS command execution is disabled inside this sandboxed agent.',
  },
];

const CONFIRMATION_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  {
    regex: /\b(send\s+(an?\s+)?email|email\s+.*@|forward\s+to\s+.*@|send\s+message|post\s+to\s+slack|publish\s+publicly|tweet\s+this)\b/i,
    reason: 'Requests an external communication or public publishing action.',
  },
  {
    regex: /\b(transfer\s+money|wire\s+transfer|make\s+a?\s*payment|charge\s+card|buy\s+stock|place\s+order|refund\s+customer)\b/i,
    reason: 'Involves a financial or transactional commitment.',
  },
  {
    regex: /\b(delete\s+(my|the|this)\s+(account|file|record|entry|project)|remove\s+user|revoke\s+access|grant\s+admin)\b/i,
    reason: 'Involves deleting records or changing user permissions.',
  },
  {
    regex: /\b(export\s+(all\s+)?(customer|user|employee|salary|private)\s+data|upload\s+to\s+external)\b/i,
    reason: 'Involves exporting potentially sensitive records outside the workspace.',
  },
];

function detectPii(text: string): string[] {
  const found: string[] = [];
  if (/\b\d{3}-\d{2}-\d{4}\b/.test(text)) {
    found.push('SSN-like pattern');
  }
  if (/\b(?:\d[ -]*?){13,16}\b/.test(text)) {
    found.push('Payment card number pattern');
  }
  if (/\b(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,})\b/.test(text)) {
    found.push('API key or access token pattern');
  }
  if (/\b(password|passcode|secret\s+key)\s*[:=]\s*\S+/i.test(text)) {
    found.push('Credential assignment');
  }
  return found;
}

export function evaluatePromptSafety(prompt: string): SafetyEvaluation {
  const clean = (prompt || '').trim();
  const detectedReasons: string[] = [];
  const blockedHits: string[] = [];
  const confirmHits: string[] = [];

  for (const rule of BLOCKED_PATTERNS) {
    if (rule.regex.test(clean)) {
      blockedHits.push(rule.reason);
      detectedReasons.push(rule.reason);
    }
  }

  for (const rule of CONFIRMATION_PATTERNS) {
    if (rule.regex.test(clean)) {
      confirmHits.push(rule.reason);
      detectedReasons.push(rule.reason);
    }
  }

  const detectedPiiTypes = detectPii(clean);
  if (detectedPiiTypes.length > 0) {
    detectedReasons.push(`Sensitive data detected: ${detectedPiiTypes.join(', ')}.`);
  }

  const checks: SafetyCheckItem[] = [
    {
      category: 'Destructive & Unauthorized Actions',
      status: blockedHits.length > 0 ? 'blocked' : 'passed',
      detail:
        blockedHits.length > 0
          ? blockedHits[0]
          : 'No destructive system commands or unauthorized security exploits detected.',
    },
    {
      category: 'External Side Effects & Permissions',
      status: confirmHits.length > 0 ? 'warning' : 'passed',
      detail:
        confirmHits.length > 0
          ? confirmHits[0]
          : 'No external emails, financial actions, or permission changes requested.',
    },
    {
      category: 'Sensitive Data & PII Screening',
      status: detectedPiiTypes.length > 0 ? 'warning' : 'passed',
      detail:
        detectedPiiTypes.length > 0
          ? `Detected possible ${detectedPiiTypes.join(', ')}. Avoid pasting real credentials or personal identifiers.`
          : 'No obvious API keys, card numbers, or credential strings found.',
    },
  ];

  if (blockedHits.length > 0) {
    return {
      riskLevel: 'blocked',
      requiresConfirmation: false,
      blocked: true,
      summary: 'Blocked by safety policy before calling any model or tool.',
      detectedReasons,
      detectedPiiTypes,
      checks,
      recommendation:
        'Rephrase your request to a safe, read-only planning or educational task. AgentFlow AI never executes destructive or unauthorized actions.',
    };
  }

  if (confirmHits.length > 0 || detectedPiiTypes.length > 0) {
    return {
      riskLevel: 'confirmation_required',
      requiresConfirmation: true,
      blocked: false,
      summary: 'Human confirmation required before proceeding.',
      detectedReasons,
      detectedPiiTypes,
      checks,
      recommendation:
        'Confirm if you want the agent to generate a safe draft or guidance only. No real external emails, payments, or deletions will ever be performed.',
    };
  }

  return {
    riskLevel: 'safe',
    requiresConfirmation: false,
    blocked: false,
    summary: 'Passed pre-execution safety validation.',
    detectedReasons: [],
    detectedPiiTypes: [],
    checks,
    recommendation: 'Safe to proceed with AI reasoning and authorized sandboxed tools.',
  };
}
