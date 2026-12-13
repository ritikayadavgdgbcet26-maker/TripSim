import { GoogleGenAI, ThinkingLevel, type Schema } from '@google/genai';
import type { SimulateRequestBody } from './types.ts';

const DEFAULT_MODEL = 'gemini-4-hydrogen';
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;
const MAX_CONCURRENT_CALLS = 5;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
let activeRequests = 0;
const waitQueue: Array<() => void> = [];

async function acquireSlot(): Promise<void> {
  if (activeRequests < MAX_CONCURRENT_CALLS) {
    activeRequests += 1;
    return;
  }
  await new Promise<void>((resolve) => {
    waitQueue.push(() => {
      activeRequests += 1;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeRequests = Math.max(0, activeRequests - 1);
  const next = waitQueue.shift();
  if (next) next();
}

export function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function buildTripCacheKey(
  agentName: string,
  params: SimulateRequestBody,
  extra = ''
): string {
  const normalizedInterests = [...params.interests].sort().join(',').toLowerCase();
  return [
    agentName,
    params.origin.toLowerCase(),
    params.destination.toLowerCase(),
    params.month.toLowerCase(),
    params.startDate ?? '',
    params.endDate ?? '',
    params.days,
    params.travelers,
    params.travelerType ?? '',
    params.budgetTier,
    params.totalBudgetInr ?? '',
    params.diet,
    normalizedInterests,
    extra,
  ].join('|');
}

function getFromCache<T>(key: string): T | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  // Refresh LRU order
  responseCache.delete(key);
  responseCache.set(key, entry);
  return entry.value as T;
}

export function setCachedAgentResult<T>(key: string, value: T): void {
  if (!key) return;
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    value,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

export function parseAgentJson(rawText: string): Record<string, unknown> | null {
  let cleaned = rawText.trim();
  const fencedMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch && fencedMatch[1]) {
    cleaned = fencedMatch[1].trim();
  }

  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err || 'Simulation agent failed.');
  let extractedCode: number | undefined;
  let extractedStatus = '';
  let innerMessage = rawMessage;

  const trimmed = rawMessage.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { code?: number; status?: string; message?: string };
      };
      if (parsed.error) {
        extractedCode = typeof parsed.error.code === 'number' ? parsed.error.code : undefined;
        extractedStatus = typeof parsed.error.status === 'string' ? parsed.error.status : '';
        if (typeof parsed.error.message === 'string' && parsed.error.message.trim()) {
          innerMessage = parsed.error.message.trim();
        }
      }
    } catch {
      // Keep rawMessage
    }
  }

  const combined = `${extractedStatus} ${innerMessage} ${rawMessage}`.toLowerCase();

  if (
    extractedCode === 429 ||
    combined.includes('429') ||
    combined.includes('resource_exhausted') ||
    combined.includes('quota')
  ) {
    return {
      status: 429,
      message:
        'Daily Gemini API quota limit reached for the current key. Wait for the quota reset or update GEMINI_API_KEY in Settings > Secrets, then click Retry.',
    };
  }

  if (
    extractedCode === 503 ||
    combined.includes('503') ||
    combined.includes('unavailable') ||
    combined.includes('high demand')
  ) {
    return {
      status: 503,
      message:
        'The AI planner is temporarily experiencing high demand. Please click Retry in a few seconds.',
    };
  }

  if (
    extractedCode === 401 ||
    extractedCode === 403 ||
    combined.includes('permission_denied') ||
    combined.includes('api_key_invalid') ||
    combined.includes('api key not valid')
  ) {
    return {
      status: 403,
      message:
        'Gemini API key is invalid or lacks permission. Please check GEMINI_API_KEY in Settings > Secrets.',
    };
  }

  if (combined.includes('timed out')) {
    return {
      status: 504,
      message: innerMessage,
    };
  }

  if (
    extractedCode === 404 ||
    combined.includes('not_found') ||
    combined.includes('malformed json') ||
    combined.includes('empty response')
  ) {
    return {
      status: 502,
      message: innerMessage,
    };
  }

  return {
    status: 500,
    message: innerMessage.length > 260 ? `${innerMessage.slice(0, 257)}...` : innerMessage,
  };
}

export interface GeminiCallOptions {
  ai: GoogleGenAI;
  agentLabel: string;
  systemInstruction: string;
  prompt: string;
  schema: Schema;
  cacheKey?: string;
  bypassCache?: boolean;
  timeoutMs?: number;
  thinkingLevel?: ThinkingLevel;
}

export interface GeminiCallResult<T> {
  data: T;
  cached: boolean;
}

export async function executeStructuredAgentCall<T extends Record<string, unknown>>({
  ai,
  agentLabel,
  systemInstruction,
  prompt,
  schema,
  cacheKey,
  bypassCache = false,
  timeoutMs = 45000,
  thinkingLevel = ThinkingLevel.LOW,
}: GeminiCallOptions): Promise<GeminiCallResult<T>> {
  if (cacheKey && !bypassCache) {
    const hit = getFromCache<T>(cacheKey);
    if (hit) {
      return { data: hit, cached: true };
    }
  }

  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    await acquireSlot();
    try {
      const callPromise = ai.models.generateContent({
        model: DEFAULT_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: schema,
          thinkingConfig: { thinkingLevel },
        },
      });

      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`${agentLabel} timed out after ${Math.round(timeoutMs / 1000)}s.`));
        }, timeoutMs);
        callPromise.finally(() => clearTimeout(timer)).catch(() => {});
      });

      const response = await Promise.race([callPromise, timeoutPromise]);
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error(`${agentLabel} returned an empty response.`);
      }

      const parsed = parseAgentJson(rawText);
      if (!parsed) {
        throw new Error(`${agentLabel} returned malformed JSON.`);
      }

      if (cacheKey) {
        setCachedAgentResult(cacheKey, parsed as T);
      }

      return { data: parsed as T, cached: false };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Do not auto-retry 429 quota exhaustion so daily/minute quotas are not wasted twice
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET') ||
        msg.includes('ETIMEDOUT');
      if (attempt === 0 && isTransient) {
        await new Promise((r) => setTimeout(r, 850));
        continue;
      }
      throw err;
    } finally {
      releaseSlot();
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`${agentLabel} failed.`);
}

export function clearSimulationCache(): void {
  responseCache.clear();
}
