import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/infrastructure/config.js';
import { ErrorLogger } from '../../src/infrastructure/logger.js';
import { createHttpServer } from '../../src/interfaces/http/server.js';

const servers: Array<{ close: (cb: () => void) => void }> = [];

async function startServer() {
  const config = loadConfig({ OFFLINE_FIXTURES: 'true', SENTRY_DSN: '' });
  const logger = new ErrorLogger('/tmp/radar-escola-cat-tests', config.sentryDsn);
  const server = createHttpServer({
    config,
    logger,
    publicDir: path.resolve(process.cwd(), 'public')
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  servers.push(server);
  const addr = server.address() as AddressInfo;
  return `http://127.0.0.1:${addr.port}`;
}

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
});

describe('HTTP bootstrap server', () => {
  it('serves /api/health, /, /llms.txt with hardening headers', async () => {
    const baseUrl = await startServer();

    const health = await fetch(`${baseUrl}/api/health`);
    expect(health.status).toBe(200);
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(health.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(health.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(health.headers.get('content-security-policy')).toContain("default-src 'self'");
    const body = (await health.json()) as { status: string; service: string; mode: string; course: string };
    expect(body).toMatchObject({
      status: 'ok',
      service: 'radar-escola-cat',
      mode: 'fixtures',
      course: '2026/2027'
    });

    const home = await fetch(`${baseUrl}/`);
    expect(home.status).toBe(200);
    expect(home.headers.get('content-type')).toContain('text/html');
    expect(home.headers.get('cache-control')).toContain('max-age=300');

    const fav = await fetch(`${baseUrl}/favicon.svg`);
    expect(fav.status).toBe(200);
    expect(fav.headers.get('cache-control')).toContain('max-age=3600');

    const llms = await fetch(`${baseUrl}/llms.txt`);
    expect(llms.status).toBe(200);
    expect(llms.headers.get('content-type')).toContain('text/plain');
    expect(await llms.text()).toContain('kvmv-ahh4');

    const head = await fetch(`${baseUrl}/llms.txt`, { method: 'HEAD' });
    expect(head.status).toBe(200);
  });

  it('rejects path traversal, unsupported methods, and unknown routes', async () => {
    const baseUrl = await startServer();

    const missing = await fetch(`${baseUrl}/ruta-inexistente`);
    expect(missing.status).toBe(404);

    const traversal = await fetch(`${baseUrl}/..%2fpackage.json`);
    expect(traversal.status).toBe(400);

    const badEncode = await fetch(`${baseUrl}/%E0%A4%A`);
    expect(badEncode.status).toBe(400);

    const post = await fetch(`${baseUrl}/api/health`, { method: 'POST' });
    expect(post.status).toBe(405);
  });

  it('serves only allow-listed local Leaflet assets with cache headers', async () => {
    const baseUrl = await startServer();

    const js = await fetch(`${baseUrl}/vendor/leaflet/leaflet.js`);
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toContain('application/javascript');
    expect(js.headers.get('cache-control')).toContain('max-age=86400');

    const css = await fetch(`${baseUrl}/vendor/leaflet/leaflet.css`);
    expect(css.status).toBe(200);
    expect(css.headers.get('content-type')).toContain('text/css');

    const headCss = await fetch(`${baseUrl}/vendor/leaflet/leaflet.css`, { method: 'HEAD' });
    expect(headCss.status).toBe(200);

    const traversal = await fetch(`${baseUrl}/vendor/leaflet/..%2fpackage.json`);
    expect(traversal.status).toBe(404);

    const disallowed = await fetch(`${baseUrl}/vendor/leaflet/leaflet-src.js`);
    expect(disallowed.status).toBe(404);
  });

  it('returns 400 on malformed raw URLs like //[', async () => {
    const baseUrl = await startServer();
    const port = Number(new URL(baseUrl).port);

    const badUrlStatus = await new Promise<number>((resolveStatus, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'GET', path: '//[' }, (res) => {
        res.resume();
        res.on('end', () => resolveStatus(res.statusCode ?? 0));
      });
      req.on('error', reject);
      req.end();
    });
    expect(badUrlStatus).toBe(400);
  });
});
