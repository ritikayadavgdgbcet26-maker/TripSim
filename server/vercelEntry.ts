import 'dotenv/config';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from './app.ts';

export const config = {
  maxDuration: 60,
};

const app = createApiApp({ isProd: true });

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const parsed = new URL(req.url, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__vercel_path');
    if (rewrittenPath !== null) {
      parsed.searchParams.delete('__vercel_path');
      const cleanSub = rewrittenPath.replace(/^\/+/, '');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${cleanSub}${qs ? `?${qs}` : ''}`;
    }
  }
  const reqWithBody = req as IncomingMessage & { body?: unknown; _body?: boolean };
  if (reqWithBody.body !== undefined && reqWithBody.readableEnded && !reqWithBody._body) {
    if (typeof reqWithBody.body === 'string' && reqWithBody.body.trim()) {
      try {
        reqWithBody.body = JSON.parse(reqWithBody.body) as unknown;
      } catch {
        // Leave body as-is if not JSON
      }
    } else if (Buffer.isBuffer(reqWithBody.body)) {
      const text = reqWithBody.body.toString('utf8').trim();
      if (text) {
        try {
          reqWithBody.body = JSON.parse(text) as unknown;
        } catch {
          // Leave body as-is if not JSON
        }
      }
    }
    reqWithBody._body = true;
  }
  return app(req as never, res as never);
}
