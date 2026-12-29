import { readFile } from 'node:fs/promises';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { RadarService } from '../../application/radarService.js';
import { AtomicDiskCache } from '../../infrastructure/cache.js';
import type { AppConfig } from '../../infrastructure/config.js';
import type { ErrorLogger } from '../../infrastructure/logger.js';
import { SlidingWindowRateLimiter, extractClientIp } from '../../infrastructure/rateLimiter.js';
import { SocrataClient } from '../../infrastructure/socrataClient.js';
import { handleMcpJsonRpc } from '../mcp/mcpHandler.js';
import { handleApiRoute } from './apiRouter.js';

export interface HttpServerDeps {
  config: AppConfig;
  logger: ErrorLogger;
  publicDir: string;
  radarService?: RadarService | undefined;
  rateLimiter?: SlidingWindowRateLimiter | undefined;
}

interface ResolvedHttpServerDeps {
  config: AppConfig;
  logger: ErrorLogger;
  publicDir: string;
  radarService: RadarService;
  rateLimiter: SlidingWindowRateLimiter;
}

const MAX_MCP_BODY_BYTES = 32_768;
const requireFromModule = createRequire(import.meta.url);
const LEAFLET_DIST_DIR = path.join(path.dirname(requireFromModule.resolve('leaflet/package.json')), 'dist');
const ALLOWED_LEAFLET_FILES = new Set<string>([
  'leaflet.css',
  'leaflet.js',
  'images/layers.png',
  'images/layers-2x.png',
  'images/marker-icon.png',
  'images/marker-icon-2x.png',
  'images/marker-shadow.png'
]);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

type BodyReadResult =
  | { ok: true; data: unknown }
  | { ok: false; kind: 'payload_too_large' | 'invalid_json' };

const LONG_CACHE_EXTENSIONS = new Set<string>(['.png', '.svg', '.css', '.js']);

function staticCacheControl(ext: string): string {
  return LONG_CACHE_EXTENSIONS.has(ext) ? 'public, max-age=3600' : 'public, max-age=300';
}

function applySecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org https://*.tile.openstreetmap.org; style-src 'self'; script-src 'self'; connect-src 'self'"
  );
}

function applyMcpCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version'
  );
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
  options?: { headOnly?: boolean; cacheControl?: string | undefined; retryAfter?: number | undefined }
): void {
  applySecurityHeaders(res);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (options?.cacheControl) res.setHeader('Cache-Control', options.cacheControl);
  if (options?.retryAfter !== undefined) res.setHeader('Retry-After', String(options.retryAfter));
  res.end(options?.headOnly ? undefined : JSON.stringify(payload));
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

function readJsonBody(req: IncomingMessage, maxBytes = MAX_MCP_BODY_BYTES): Promise<BodyReadResult> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (result: BodyReadResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        req.resume();
        finish({ ok: false, kind: 'payload_too_large' });
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        finish({ ok: true, data: JSON.parse(text) });
      } catch {
        finish({ ok: false, kind: 'invalid_json' });
      }
    });
    req.on('error', () => finish({ ok: false, kind: 'invalid_json' }));
  });
}

function isUpstreamError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.message.startsWith('Socrata') ||
    err.message.startsWith('Unexpected Socrata') ||
    err.name === 'AbortError' ||
    err.name === 'TimeoutError'
  );
}

async function handleMcpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  deps: ResolvedHttpServerDeps
): Promise<void> {
  applyMcpCorsHeaders(res);
  const method = req.method ?? 'GET';
  if (method === 'OPTIONS') {
    applySecurityHeaders(res);
    res.setHeader('Allow', 'POST, OPTIONS');
    res.statusCode = 204;
    res.end();
    return;
  }
  if (method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }

  const decision = deps.rateLimiter.check(extractClientIp(req, deps.config.trustProxy));
  if (!decision.allowed) {
    sendJson(res, 429, { error: 'rate_limit_exceeded' }, { retryAfter: decision.retryAfterSeconds });
    return;
  }

  const bodyResult = await readJsonBody(req);
  if (!bodyResult.ok) {
    if (bodyResult.kind === 'payload_too_large') {
      sendJson(res, 413, { error: 'payload_too_large' });
      return;
    }
    sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }

  const mcpResponse = await handleMcpJsonRpc(bodyResult.data, deps.radarService);
  if (mcpResponse.body === null) {
    applySecurityHeaders(res);
    res.statusCode = mcpResponse.statusCode;
    res.end();
    return;
  }
  sendJson(res, mcpResponse.statusCode, mcpResponse.body);
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  deps: ResolvedHttpServerDeps
): Promise<void> {
  const method = req.method ?? 'GET';
  let url: URL;
  try {
    url = new URL(req.url ?? '/', 'http://127.0.0.1');
  } catch {
    sendJson(res, 400, { error: 'invalid_url' });
    return;
  }

  if (url.pathname === '/mcp') {
    await handleMcpRequest(req, res, deps);
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    if (url.pathname !== '/api/health') {
      const decision = deps.rateLimiter.check(extractClientIp(req, deps.config.trustProxy));
      if (!decision.allowed) {
        sendJson(res, 429, { error: 'rate_limit_exceeded' }, { retryAfter: decision.retryAfterSeconds });
        return;
      }
    }
    const result = await handleApiRoute(url.pathname, url.searchParams, {
      config: deps.config,
      radarService: deps.radarService
    });
    sendJson(res, result.statusCode, result.payload, {
      headOnly: method === 'HEAD',
      cacheControl: result.cacheControl
    });
    return;
  }

  if (url.pathname.startsWith('/vendor/leaflet/')) {
    let relPath: string;
    try {
      relPath = decodeURIComponent(url.pathname.slice('/vendor/leaflet/'.length));
    } catch {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    if (!ALLOWED_LEAFLET_FILES.has(relPath)) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    try {
      const content = await readFile(path.join(LEAFLET_DIST_DIR, relPath));
      const ext = path.extname(relPath).toLowerCase();
      applySecurityHeaders(res);
      res.statusCode = 200;
      res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.end(method === 'HEAD' ? undefined : content);
    } catch {
      sendJson(res, 404, { error: 'not_found' });
    }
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
    res.setHeader('Cache-Control', staticCacheControl(ext));
    res.end(method === 'HEAD' ? undefined : content);
  } catch {
    sendJson(res, 404, { error: 'not_found' });
  }
}

/** Creates the hardened native `node:http` server for Radar Escola CAT. */
export function createHttpServer(deps: HttpServerDeps): http.Server {
  const radarService =
    deps.radarService ??
    new RadarService(
      new SocrataClient({
        config: deps.config,
        cache: new AtomicDiskCache(deps.config.cacheDir),
        logger: deps.logger
      })
    );
  const resolvedDeps: ResolvedHttpServerDeps = {
    config: deps.config,
    logger: deps.logger,
    publicDir: deps.publicDir,
    radarService,
    rateLimiter: deps.rateLimiter ?? new SlidingWindowRateLimiter()
  };

  return http.createServer((req, res) => {
    void handleRequest(req, res, resolvedDeps).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      deps.logger.error('unhandled_request_error', { error: message });
      if (res.headersSent) return;
      if (isUpstreamError(err)) {
        sendJson(res, 502, { error: 'upstream_unavailable' });
        return;
      }
      sendJson(res, 500, { error: 'internal_server_error' });
    });
  });
}
