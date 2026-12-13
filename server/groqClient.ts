import OpenAI from 'openai';
import { Type as GenAiType, type GoogleGenAI, type Schema as GenAiSchema } from '@google/genai';
import {
  executeStructuredAgentCall as executeGeminiCall,
  formatGeminiError,
  getAiClient as getGeminiClient,
} from './geminiClient.ts';
import type { SimulateRequestBody } from './types.ts';

export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
export const DEFAULT_MODEL = process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile';
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;
const MAX_CONCURRENT_CALLS = 3;

export type GroqClient =
  | { provider: 'groq'; client: OpenAI }
  | { provider: 'gemini'; client: GoogleGenAI };

export type SchemaTypeName = 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';

export interface AgentSchema {
  type: SchemaTypeName;
  description?: string;
  properties?: Record<string, AgentSchema>;
  items?: AgentSchema;
  required?: string[];
}

export const SchemaType = {
  OBJECT: 'object' as const,
  ARRAY: 'array' as const,
  STRING: 'string' as const,
  NUMBER: 'number' as const,
  INTEGER: 'integer' as const,
  BOOLEAN: 'boolean' as const,
};

export const Type = SchemaType;
export type Schema = AgentSchema;

function toGenAiSchema(schema: AgentSchema): GenAiSchema {
  const typeMap: Record<SchemaTypeName, GenAiType> = {
    object: GenAiType.OBJECT,
    array: GenAiType.ARRAY,
    string: GenAiType.STRING,
    number: GenAiType.NUMBER,
    integer: GenAiType.INTEGER,
    boolean: GenAiType.BOOLEAN,
  };

  const out: GenAiSchema = {
    type: typeMap[schema.type] ?? GenAiType.STRING,
  };
  if (schema.description) out.description = schema.description;
  if (schema.required) out.required = schema.required;
  if (schema.items) out.items = toGenAiSchema(schema.items);
  if (schema.properties) {
    out.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([k, v]) => [k, toGenAiSchema(v)])
    );
  }
  return out;
}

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

export function getAiClient(): GroqClient | null {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey && groqKey !== 'MY_GROQ_API_KEY') {
    return {
      provider: 'groq',
      client: new OpenAI({
        apiKey: groqKey,
        baseURL: GROQ_BASE_URL,
      }),
    };
  }

  const geminiClient = getGeminiClient();
  if (geminiClient) {
    return {
      provider: 'gemini',
      client: geminiClient,
    };
  }

  return null;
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
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const sliced = cleaned.slice(firstBrace, lastBrace + 1);
        const parsed: unknown = JSON.parse(sliced);
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function formatGroqError(err: unknown): { status: number; message: string } {
  const errObj = err as {
    status?: unknown;
    code?: unknown;
    message?: unknown;
    error?: { message?: unknown; code?: unknown; type?: unknown };
  };
  const statusFromErr = typeof errObj?.status === 'number' ? errObj.status : undefined;
  const codeFromErr =
    typeof errObj?.code === 'string'
      ? errObj.code
      : typeof errObj?.error?.code === 'string'
      ? errObj.error.code
      : '';
  const rawMessage =
    (typeof errObj?.error?.message === 'string' && errObj.error.message.trim()) ||
    (err instanceof Error ? err.message : String(err || 'Simulation agent failed.'));

  const combined = `${statusFromErr ?? ''} ${codeFromErr} ${rawMessage}`.toLowerCase();

  if (
    combined.includes('resource_exhausted') ||
    combined.includes('api_key_invalid') ||
    combined.includes('api key not valid') ||
    combined.includes('permission_denied') ||
    combined.includes('gemini') ||
    (!process.env.GROQ_API_KEY?.trim() && Boolean(process.env.GEMINI_API_KEY?.trim()))
  ) {
    return formatGeminiError(err);
  }

  if (
    statusFromErr === 429 ||
    combined.includes('429') ||
    combined.includes('rate_limit') ||
    combined.includes('rate limit') ||
    combined.includes('quota')
  ) {
    return {
      status: 429,
      message:
        'Groq API rate limit or quota reached. Please wait a few seconds and click Retry.',
    };
  }

  if (
    statusFromErr === 401 ||
    statusFromErr === 403 ||
    combined.includes('invalid_api_key') ||
    combined.includes('invalid api key') ||
    combined.includes('unauthorized') ||
    combined.includes('authentication')
  ) {
    return {
      status: 401,
      message:
        'Groq API key is invalid or unauthorized. Please verify GROQ_API_KEY in your server environment variables.',
    };
  }

  if (
    statusFromErr === 503 ||
    combined.includes('503') ||
    combined.includes('overloaded') ||
    combined.includes('unavailable') ||
    combined.includes('service_unavailable')
  ) {
    return {
      status: 503,
      message:
        'Groq AI service is temporarily experiencing high demand. Please click Retry in a few seconds.',
    };
  }

  if (combined.includes('timed out') || combined.includes('aborted')) {
    return {
      status: 504,
      message: rawMessage.includes('timed out') ? rawMessage : 'AI request timed out. Please retry.',
    };
  }

  if (
    statusFromErr === 404 ||
    combined.includes('model_not_found') ||
    combined.includes('malformed json') ||
    combined.includes('empty response') ||
    combined.includes('json_validate_failed')
  ) {
    return {
      status: 502,
      message: rawMessage,
    };
  }

  return {
    status: statusFromErr && statusFromErr >= 400 && statusFromErr < 600 ? statusFromErr : 500,
    message: rawMessage.length > 260 ? `${rawMessage.slice(0, 257)}...` : rawMessage,
  };
}

export interface GroqCallOptions {
  ai: GroqClient;
  agentLabel: string;
  systemInstruction: string;
  prompt: string;
  schema: AgentSchema;
  cacheKey?: string;
  bypassCache?: boolean;
  timeoutMs?: number;
}

export interface GroqCallResult<T> {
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
}: GroqCallOptions): Promise<GroqCallResult<T>> {
  if (ai.provider === 'gemini') {
    return executeGeminiCall<T>({
      ai: ai.client,
      agentLabel,
      systemInstruction,
      prompt,
      schema: toGenAiSchema(schema),
      cacheKey,
      bypassCache,
      timeoutMs,
    });
  }

  if (cacheKey && !bypassCache) {
    const hit = getFromCache<T>(cacheKey);
    if (hit) {
      return { data: hit, cached: true };
    }
  }

  let lastError: unknown;
  const schemaText = JSON.stringify(schema);

  for (let attempt = 0; attempt < 2; attempt++) {
    await acquireSlot();
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new Error(`${agentLabel} timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);

    try {
      const response = await ai.client.chat.completions.create(
        {
          model: DEFAULT_MODEL,
          temperature: 0.35,
          max_tokens: 8192,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: `${systemInstruction}\n\nSTRICT JSON OUTPUT REQUIREMENT:\nReturn ONLY a single valid JSON object (no markdown fences, no commentary) matching this exact JSON Schema (include every required field):\n${schemaText}`,
            },
            {
              role: 'user',
              content: prompt,
            },
          ],
        },
        { signal: controller.signal }
      );

      const rawText = (response.choices?.[0]?.message?.content ?? '').trim();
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
      lastError = controller.signal.aborted && controller.signal.reason instanceof Error
        ? controller.signal.reason
        : err;
      const msg = (lastError instanceof Error ? lastError.message : String(lastError)).toLowerCase();
      const status = (err as { status?: unknown })?.status;
      // Retry once on transient network/503/JSON generation hiccup, but never double-burn 429 quota
      const isTransient =
        status === 503 ||
        status === 502 ||
        msg.includes('503') ||
        msg.includes('econnreset') ||
        msg.includes('etimedout') ||
        msg.includes('malformed json') ||
        msg.includes('json_validate_failed');
      if (attempt === 0 && isTransient) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
      releaseSlot();
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`${agentLabel} failed.`);
}

export function clearSimulationCache(): void {
  responseCache.clear();
}
