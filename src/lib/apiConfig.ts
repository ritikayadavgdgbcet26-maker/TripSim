const RAW_API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.trim() || '';

function sanitizeApiBase(raw: string): string {
  const cleaned = raw.replace(/\/+$/, '');
  if (!cleaned) return '';

  // Ignore legacy Render proxy URLs or unconfigured placeholders
  const lower = cleaned.toLowerCase();
  if (
    lower.includes('onrender.com') ||
    lower.includes('your_api_url') ||
    lower === 'undefined' ||
    lower === 'null'
  ) {
    return '';
  }

  // Must be either relative (/...) or full http(s):// URL
  if (!cleaned.startsWith('/') && !/^https?:\/\//i.test(cleaned)) {
    return '';
  }

  if (typeof window !== 'undefined') {
    const pageProtocol = window.location.protocol;
    const pageHost = window.location.hostname;

    // Prevent Mixed Content blocks ("Failed to fetch") when page is HTTPS and VITE_API_URL is HTTP
    if (pageProtocol === 'https:' && lower.startsWith('http://')) {
      return '';
    }

    // Ignore localhost VITE_API_URL when running on a deployed remote host
    const isLocalTarget =
      lower.includes('://localhost') ||
      lower.includes('://127.0.0.1') ||
      lower.includes('://0.0.0.0');
    const isLocalPage =
      pageHost === 'localhost' || pageHost === '127.0.0.1' || pageHost === '0.0.0.0';
    if (isLocalTarget && !isLocalPage) {
      return '';
    }
  }

  return cleaned;
}

export const API_BASE_URL = sanitizeApiBase(RAW_API_BASE);

/**
 * Resolves a backend API path against a valid VITE_API_URL or defaults to
 * same-origin relative paths (/api/...).
 */
export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

function isNetworkFetchError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if (err instanceof DOMException && err.name === 'AbortError') return false;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('network request failed')
  );
}

/**
 * Resilient fetch wrapper for all TripSim backend endpoints:
 * - Uses apiUrl(path)
 * - Automatically falls back to same-origin relative path if an external VITE_API_URL is unreachable
 * - Retries once on transient same-origin network errors
 * - Replaces raw "Failed to fetch" with an actionable error message
 */
export async function fetchApi(
  path: string,
  init: RequestInit = {},
  label = 'TripSim API'
): Promise<Response> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const primaryUrl = apiUrl(normalizedPath);
  const usingExternalBase = Boolean(API_BASE_URL && primaryUrl !== normalizedPath);

  if (usingExternalBase) {
    try {
      const extRes = await fetch(primaryUrl, init);
      const extContentType = (extRes.headers.get('content-type') || '').toLowerCase();
      if (
        extRes.status === 404 ||
        extRes.status === 405 ||
        extRes.status === 502 ||
        extRes.status === 503 ||
        extContentType.includes('text/html')
      ) {
        return await fetch(normalizedPath, init);
      }
      return extRes;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      // Fall back to same-origin API when external VITE_API_URL fails
    }
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await fetch(normalizedPath, init);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (attempt === 0 && isNetworkFetchError(err)) {
        await new Promise((resolve) => window.setTimeout(resolve, 500));
        continue;
      }
      if (isNetworkFetchError(err)) {
        throw new Error(
          `${label} could not reach the backend server (${normalizedPath}). Check your internet connection and verify the server is running.`
        );
      }
      throw err instanceof Error ? err : new Error(`${label} request failed.`);
    }
  }

  throw new Error(`${label} request failed.`);
}

/**
 * Safely parses JSON responses from backend endpoints, catching HTML fallback
 * pages (e.g. SPA rewrites or 502 pages) before JSON.parse fails.
 */
export async function parseApiJson<T>(res: Response, label: string): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    throw new Error(`${label} returned an empty response (HTTP ${res.status}).`);
  }

  const looksLikeHtml =
    trimmed.startsWith('<') ||
    trimmed.toLowerCase().startsWith('<!doctype') ||
    contentType.toLowerCase().includes('text/html');

  if (looksLikeHtml) {
    throw new Error(
      `${label} returned HTML instead of JSON (HTTP ${res.status}). Please verify the backend server is reachable.`
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error(`${label} returned invalid JSON (HTTP ${res.status}). Please retry.`);
  }
}

export function extractApiErrorMessage(errField: unknown, fallback: string): string {
  if (typeof errField === 'string') {
    const trimmed = errField.trim();
    if (trimmed && trimmed !== '[object Object]') return trimmed;
    return fallback;
  }
  if (errField && typeof errField === 'object') {
    const obj = errField as Record<string, unknown>;
    if (typeof obj.message === 'string' && obj.message.trim()) {
      const code = typeof obj.code === 'string' && obj.code.trim() ? ` (${obj.code.trim()})` : '';
      return `${obj.message.trim()}${code}`;
    }
    if (obj.error) {
      return extractApiErrorMessage(obj.error, fallback);
    }
    try {
      const json = JSON.stringify(obj);
      if (json && json !== '{}') return json;
    } catch {
      return fallback;
    }
  }
  return fallback;
}
