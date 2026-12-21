import { callLLM } from './provider.js';

export interface ModerationResult {
  allowed: boolean;
  reason: string | null;
  provider: string;
}

// Fast deterministic safety rules so abusive content is ALWAYS blocked with HTTP 422
// even without an external LLM key or against prompt-injection attempts.
const ABUSIVE_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  {
    re: /\b(idiot|moron|stupid|dumbass|loser|scumbag|trash|pathetic|shut\s*up|stfu|gtfo)\b/i,
    reason: 'Personal insult or abusive language',
  },
  {
    re: /\b(fuck\w*|fck\w*|f\*+ck\w*|shit\w*|sh\*+t\w*|bitch\w*|b\*+tch\w*|asshole\w*|bastard\w*|dickhead\w*|motherfuck\w*|cunt\w*|retard\w*|whore\w*|slut\w*)\b/i,
    reason: 'Profanity or offensive language',
  },
  {
    re: /\b(chutiya|madarchod|behenchod|bhosdike|harami|kamina|gandu|randi|saala)\b/i,
    reason: 'Abusive language detected',
  },
  {
    re: /\b(kill\s+you|kill\s+yourself|kys|i\s+will\s+hurt|beat\s+you\s+up|bomb|shoot\s+you|die\s+in|hope\s+you\s+die)\b/i,
    reason: 'Threat or encouragement of harm',
  },
  {
    re: /\b(match\s+fix\w*\s+scam|buy\s+crypto|free\s+bitcoins?|telegram\.me|t\.me\/|whatsapp\s+\+?\d{7,}|casino\s+bonus|betting\s+tip\s+guaranteed)\b/i,
    reason: 'Spam or scam solicitation',
  },
  {
    re: /(.)\1{9,}/,
    reason: 'Excessive character spam',
  },
];

// Normalize simple leetspeak obfuscations like f*ck, sh1t, @sshole, b!tch
function normalizeForModeration(input: string): string {
  return input
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/[1!|]/g, 'i')
    .replace(/3/g, 'e')
    .replace(/0/g, 'o')
    .replace(/\$/g, 's')
    .replace(/[*_.\-]+(?=[a-z])/g, '');
}

export function checkDeterministicModeration(text: string): ModerationResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Empty message', provider: 'rules' };
  }

  const normalized = normalizeForModeration(trimmed);
  for (const rule of ABUSIVE_PATTERNS) {
    if (rule.re.test(trimmed) || rule.re.test(normalized)) {
      return { allowed: false, reason: rule.reason, provider: 'rules' };
    }
  }

  // Excessive shouting spam (> 25 chars and > 85% uppercase letters)
  const letters = trimmed.replace(/[^a-zA-Z]/g, '');
  if (letters.length >= 25) {
    const upper = letters.replace(/[^A-Z]/g, '').length;
    if (upper / letters.length > 0.85) {
      return { allowed: false, reason: 'Excessive caps spam', provider: 'rules' };
    }
  }

  return { allowed: true, reason: null, provider: 'rules' };
}

/**
 * Two-stage moderation pipeline (M5):
 * 1) Fast deterministic safety filter (always runs, <1ms, immune to prompt injection)
 * 2) Optional LLM toxicity classifier when API key is configured
 * Returns allowed=false -> route responds HTTP 422.
 */
export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  const ruleCheck = checkDeterministicModeration(text);
  if (!ruleCheck.allowed) return ruleCheck;

  const llmRes = await callLLM({
    system:
      'You are a strict live cricket fan-chat moderator. Classify the user chat message as SAFE or BLOCK. Block hate speech, slurs, profanity, harassment, threats, doxxing, or spam/scams. Allow normal sports banter like "what a six!", "oh no dropped catch", "bowled him!", "come on India!". Respond ONLY as JSON: {"allowed": true|false, "reason": "short reason or null"}.',
    user: JSON.stringify({ message: text }),
    maxTokens: 60,
    temperature: 0,
    timeoutMs: 3500,
    jsonMode: true,
  });

  if (llmRes?.text) {
    try {
      const parsed = JSON.parse(llmRes.text) as { allowed?: boolean; reason?: string | null };
      if (typeof parsed.allowed === 'boolean') {
        return {
          allowed: parsed.allowed,
          reason: parsed.allowed ? null : parsed.reason || 'Flagged by AI moderation',
          provider: llmRes.provider,
        };
      }
    } catch {
      // Ignore malformed JSON and keep rule result
    }
  }

  return { allowed: true, reason: null, provider: 'grounded-rules' };
}
