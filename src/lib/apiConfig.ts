const RAW_API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.trim() || '';

export const API_BASE_URL = RAW_API_BASE.replace(/\/+$/, '');

/**
 * Resolves a backend API path against VITE_API_URL (for split Vercel + Render
 * deployments) or falls back to same-origin relative paths for single-server mode.
 */
export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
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

