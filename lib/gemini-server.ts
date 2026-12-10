import { GoogleGenAI } from '@google/genai';

export const THINKING_MODEL = 'gemini-4-hydrogen';
export const EMBEDDING_MODEL = 'gemini-embedding-2';
export const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 8);
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

export function getGeminiClient(): GoogleGenAI | null {
  if (!isGeminiConfigured()) return null;
  const key = process.env.GEMINI_API_KEY!.trim();
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKey = key;
  }
  return cachedClient;
}

/** Retries transient Gemini network/503/429 glitches with short exponential backoff */
export async function withGeminiRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 2
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err ?? '');
      const isTransient = /503|502|504|429|UNAVAILABLE|DEADLINE|ECONNRESET|fetch failed/i.test(
        msg
      );
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }
  throw lastError;
}

/** Safely parses structured JSON output even if wrapped in markdown code fences */
export function extractJsonObject<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!trimmed) return fallback;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

/**
 * Ensures chat history sent to Gemini strictly starts with a 'user' turn,
 * alternates user/model roles cleanly, and ends with 'model' so the next user turn is always valid.
 */
export function sanitizeChatHistory(
  history: Array<{ role: 'user' | 'assistant'; text: string }>
): Array<{ role: 'user' | 'model'; parts: [{ text: string }] }> {
  const cleaned: Array<{ role: 'user' | 'model'; parts: [{ text: string }] }> = [];
  for (const item of history.slice(-10)) {
    const text = item.text?.trim();
    if (!text) continue;
    const role: 'user' | 'model' = item.role === 'assistant' ? 'model' : 'user';
    if (cleaned.length === 0 && role !== 'user') {
      continue;
    }
    const prev = cleaned[cleaned.length - 1];
    if (prev && prev.role === role) {
      prev.parts[0].text = `${prev.parts[0].text}\n${text}`;
    } else {
      cleaned.push({ role, parts: [{ text }] });
    }
  }
  // Because we always append the new user prompt right after history, drop any trailing unmatched user turn
  while (cleaned.length > 0 && cleaned[cleaned.length - 1].role === 'user') {
    cleaned.pop();
  }
  return cleaned;
}

export function formatGeminiError(error: unknown): {
  status: number;
  message: string;
} {
  const raw =
    error instanceof Error ? error.message : String(error ?? 'Unknown error');
  if (/\b(?:API_KEY_INVALID|PERMISSION_DENIED|403|401)\b/i.test(raw)) {
    return {
      status: 403,
      message:
        'Gemini API key was rejected. Check your configured key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message:
        'Gemini API quota limit reached. Please wait a moment or check your billing tier.',
    };
  }
  return {
    status: 500,
    message: `Gemini request failed: ${raw.slice(0, 220)}`,
  };
}
