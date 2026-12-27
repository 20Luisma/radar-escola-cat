import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RadarService } from '../../src/application/radarService.js';
import { AtomicDiskCache } from '../../src/infrastructure/cache.js';
import { loadConfig } from '../../src/infrastructure/config.js';
import { ErrorLogger } from '../../src/infrastructure/logger.js';
import { SlidingWindowRateLimiter } from '../../src/infrastructure/rateLimiter.js';
import { SocrataClient } from '../../src/infrastructure/socrataClient.js';
import { createHttpServer } from '../../src/interfaces/http/server.js';

const servers: Array<{ close: (cb: () => void) => void }> = [];

async function startServer(options?: {
  rateLimiter?: SlidingWindowRateLimiter;
  offlineFixtures?: boolean;
  fetchImpl?: typeof fetch;
}) {
  const config = loadConfig({
    OFFLINE_FIXTURES: options?.offlineFixtures === false ? 'false' : 'true',
    CACHE_DIR: '/tmp/radar-escola-api-test-cache',
    LOG_DIR: '/tmp/radar-escola-api-test-logs'
  });
  const logger = new ErrorLogger(config.logDir, '');
  const cache = new AtomicDiskCache(config.cacheDir);
  const client = new SocrataClient({
    config,
    cache,
    logger,
    retryDelayMs: 1,
    ...(options?.fetchImpl ? { fetchImpl: options.fetchImpl } : {})
  });
  const server = createHttpServer({
    config,
    logger,
    publicDir: path.resolve(process.cwd(), 'public'),
    radarService: new RadarService(client),
    ...(options?.rateLimiter ? { rateLimiter: options.rateLimiter } : {})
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

describe('REST API integration', () => {
  it('serves locations, centres, centre detail, and radiografia with official attribution', async () => {
    const baseUrl = await startServer();

    const locRes = await fetch(`${baseUrl}/api/locations`);
    expect(locRes.status).toBe(200);
    expect(locRes.headers.get('cache-control')).toContain('max-age=300');
    const loc = (await locRes.json()) as { catalog: { totalCentres: number }; attribution: { source: string } };
    expect(loc.catalog.totalCentres).toBe(8);
    expect(loc.attribution.source).toContain('CC BY 4.0');

    const listRes = await fetch(`${baseUrl}/api/centres?municipi=Barcelona&etapa=i3`);
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as { total: number; count: number; items: unknown[] };
    expect(list.total).toBe(2);
    expect(list.count).toBe(2);

    const detailRes = await fetch(`${baseUrl}/api/centres/08001443`);
    expect(detailRes.status).toBe(200);

    const missingRes = await fetch(`${baseUrl}/api/centres/99999999`);
    expect(missingRes.status).toBe(404);

    const invalidCodeRes = await fetch(`${baseUrl}/api/centres/abc`);
    expect(invalidCodeRes.status).toBe(400);

    const badBboxRes = await fetch(`${baseUrl}/api/centres?bbox=bad`);
    expect(badBboxRes.status).toBe(400);

    const onlyOfferRes = await fetch(`${baseUrl}/api/centres?onlyWithOffer=true`);
    expect(onlyOfferRes.status).toBe(200);
    expect(((await onlyOfferRes.json()) as { total: number }).total).toBe(7);

    const badOnlyOfferRes = await fetch(`${baseUrl}/api/centres?onlyWithOffer=invalid`);
    expect(badOnlyOfferRes.status).toBe(400);

    const radioRes = await fetch(`${baseUrl}/api/radiografia?municipi=Barcelona`);
    expect(radioRes.status).toBe(200);
    const radio = (await radioRes.json()) as { radiografia: { totalCentres: number } };
    expect(radio.radiografia.totalCentres).toBe(2);

    const unknownApiRes = await fetch(`${baseUrl}/api/unknown`);
    expect(unknownApiRes.status).toBe(404);
  });

  it('enforces rate limiting (429 + Retry-After) and maps upstream errors to 502', async () => {
    const limitedUrl = await startServer({ rateLimiter: new SlidingWindowRateLimiter(2, 60_000) });
    expect((await fetch(`${limitedUrl}/api/locations`)).status).toBe(200);
    expect((await fetch(`${limitedUrl}/api/locations`)).status).toBe(200);
    const blocked = await fetch(`${limitedUrl}/api/locations`);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBeTruthy();
    expect((await fetch(`${limitedUrl}/api/health`)).status).toBe(200);

    const failingFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response('down', { status: 503 }));
    const upstreamUrl = await startServer({ offlineFixtures: false, fetchImpl: failingFetch });
    const badGateway = await fetch(`${upstreamUrl}/api/locations`);
    expect(badGateway.status).toBe(502);
    expect(await badGateway.json()).toEqual({ error: 'upstream_unavailable' });
  });
});

describe('MCP HTTP integration', () => {
  it('supports Streamable HTTP JSON-RPC lifecycle, rejects bad methods, bad JSON, and oversized bodies', async () => {
    const baseUrl = await startServer();

    const optRes = await fetch(`${baseUrl}/mcp`, { method: 'OPTIONS' });
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get('allow')).toBe('POST, OPTIONS');
    expect(optRes.headers.get('access-control-allow-origin')).toBe('*');
    expect(optRes.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS');
    expect(optRes.headers.get('access-control-allow-headers')).toContain('MCP-Protocol-Version');

    const getRes = await fetch(`${baseUrl}/mcp`);
    expect(getRes.status).toBe(405);

    const initRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })
    });
    expect(initRes.status).toBe(200);
    expect(initRes.headers.get('access-control-allow-origin')).toBe('*');

    const notifRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })
    });
    expect(notifRes.status).toBe(202);

    const toolsRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    });
    expect(toolsRes.status).toBe(200);
    const toolsJson = (await toolsRes.json()) as { result: { tools: Array<{ name: string }> } };
    expect(toolsJson.result.tools.map((tool) => tool.name)).toEqual([
      'list_locations',
      'search_centres',
      'get_centre_detail',
      'get_territory_radiografia'
    ]);

    const badJsonRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid'
    });
    expect(badJsonRes.status).toBe(400);
    expect((await badJsonRes.json() as { error: { code: number } }).error.code).toBe(-32700);

    const oversizedRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'x'.repeat(40_000)
    });
    expect(oversizedRes.status).toBe(413);
  });
});
