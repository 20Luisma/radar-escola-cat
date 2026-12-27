import { readFile } from 'node:fs/promises';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import type { AppConfig } from '../../infrastructure/config.js';
import type { ErrorLogger } from '../../infrastructure/logger.js';

export interface HttpServerDeps {
  config: AppConfig;
  logger: ErrorLogger;
  publicDir: string;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function applySecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: https://*.tile.openstreetmap.org; style-src 'self'; script-src 'self'; connect-src 'self'"
  );
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  applySecurityHeaders(res);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function resolveSafeStaticPath(publicDir: string, pathname: string): string | null {
  const normalized = pathname === '/' ? '/index.html' : pathname;
  let decoded: string;
  try {
    decoded = decodeURIComponent(normalized);
  } catch {
    return null;
  }
  const base = path.resolve(publicDir);
  const candidate = path.resolve(base, `.${decoded}`);
  if (!candidate.startsWith(`${base}${path.sep}`)) return null;
  return candidate;
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  deps: HttpServerDeps
): Promise<void> {
  const method = req.method ?? 'GET';
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');

  if (method !== 'GET' && method !== 'HEAD') {
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }

  if (url.pathname === '/api/health') {
    sendJson(res, 200, {
      status: 'ok',
      service: 'radar-escola-cat',
      mode: deps.config.offlineFixtures ? 'fixtures' : 'live',
      course: '2026/2027',
      timestamp: new Date().toISOString()
    });
    return;
  }

  const staticPath = resolveSafeStaticPath(deps.publicDir, url.pathname);
  if (!staticPath) {
    sendJson(res, 400, { error: 'invalid_path' });
    return;
  }

  try {
    const content = await readFile(staticPath);
    const ext = path.extname(staticPath).toLowerCase();
    applySecurityHeaders(res);
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
    res.end(method === 'HEAD' ? undefined : content);
  } catch {
    sendJson(res, 404, { error: 'not_found' });
  }
}

/** Creates the hardened native `node:http` server for Radar Escola CAT. */
export function createHttpServer(deps: HttpServerDeps): http.Server {
  return http.createServer((req, res) => {
    void handleRequest(req, res, deps).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      deps.logger.error('unhandled_request_error', { error: message });
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'internal_server_error' });
      }
    });
  });
}
