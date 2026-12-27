import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AtomicDiskCache } from '../../src/infrastructure/cache.js';
import { loadConfig } from '../../src/infrastructure/config.js';
import { ErrorLogger } from '../../src/infrastructure/logger.js';
import { SocrataClient } from '../../src/infrastructure/socrataClient.js';

const tempDirs: string[] = [];

async function setupClient(overrides: {
  offlineFixtures?: boolean;
  fetchImpl?: typeof fetch;
  cacheTtlMs?: number;
}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'radar-escola-socrata-'));
  tempDirs.push(dir);
  const config = loadConfig({
    OFFLINE_FIXTURES: overrides.offlineFixtures ? 'true' : 'false',
    CACHE_DIR: path.join(dir, 'cache'),
    LOG_DIR: path.join(dir, 'logs')
  });
  const cache = new AtomicDiskCache(config.cacheDir, overrides.cacheTtlMs ?? 60_000);
  const logger = new ErrorLogger(config.logDir, '');
  const client = new SocrataClient({
    config,
    cache,
    logger,
    retryDelayMs: 1,
    ...(overrides.fetchImpl ? { fetchImpl: overrides.fetchImpl } : {}),
    ...(overrides.cacheTtlMs !== undefined ? { cacheTtlMs: overrides.cacheTtlMs } : {})
  });
  return { client, cache };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe('SocrataClient', () => {
  it('filters offline fixtures by scope and rejects invalid SoQL scope values', async () => {
    const { client } = await setupClient({ offlineFixtures: true });

    const dirRes = await client.fetchCentresDirectory();
    expect(dirRes.meta.source).toBe('fixtures');
    expect(dirRes.rows).toHaveLength(8);

    const bcnOblig = await client.fetchObligatoria({ codiMunicipi: '08019' });
    expect(bcnOblig.rows).toHaveLength(2);

    const centrePost = await client.fetchPostObligatoria({ codiCentre: '08001443' });
    expect(centrePost.rows).toHaveLength(1);

    await expect(client.fetchObligatoria({ codiCentre: "08001' OR 1=1--" })).rejects.toThrow(
      'Invalid SoQL scope parameter'
    );
    await expect(client.fetchObligatoria({ codiMunicipi: 'abc' })).rejects.toThrow(
      'Invalid SoQL scope parameter'
    );
    await expect(client.fetchPostObligatoria({ codiComarca: '130' })).rejects.toThrow(
      'Invalid SoQL scope parameter'
    );
  });

  it('fetches live data, caches responses, retries once on 429/5xx, and falls back to stale cache', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ codi_centre: '08005771', denominaci_completa: 'Sagrat Cor' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      );

    const { client } = await setupClient({ fetchImpl: fetchMock, cacheTtlMs: 60_000 });
    const live = await client.fetchCentresDirectory();
    expect(live.meta.source).toBe('live');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const cached = await client.fetchCentresDirectory();
    expect(cached.meta.source).toBe('cache');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const failingFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response('down', { status: 503 }));
    const configDir = await mkdtemp(path.join(tmpdir(), 'radar-escola-stale-'));
    tempDirs.push(configDir);
    const cache = new AtomicDiskCache(path.join(configDir, 'cache'), -1);
    const logger = new ErrorLogger(path.join(configDir, 'logs'), '');
    const config = loadConfig({
      OFFLINE_FIXTURES: 'false',
      CACHE_DIR: path.join(configDir, 'cache'),
      LOG_DIR: path.join(configDir, 'logs')
    });
    const staleClient = new SocrataClient({
      config,
      cache,
      logger,
      fetchImpl: vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(JSON.stringify([{ codi_centre: '08000013' }]), { status: 200 })),
      retryDelayMs: 1,
      cacheTtlMs: -1
    });
    await staleClient.fetchCentresDirectory();

    const fallbackClient = new SocrataClient({
      config,
      cache,
      logger,
      fetchImpl: failingFetch,
      retryDelayMs: 1,
      cacheTtlMs: -1
    });
    const stale = await fallbackClient.fetchCentresDirectory();
    expect(stale.meta.source).toBe('stale_cache');
    expect(stale.meta.stale).toBe(true);
    expect(stale.rows).toHaveLength(1);
  });

  it('propagates errors when fetch fails and no cache exists', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('bad', { status: 404 }));
    const { client } = await setupClient({ fetchImpl: fetchMock });
    await expect(client.fetchCentresDirectory()).rejects.toThrow('Socrata HTTP 404');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('coalesces concurrent cold requests over the same cache key into a single fetch', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve(
                new Response(JSON.stringify([{ codi_centre: '08005771' }]), {
                  status: 200,
                  headers: { 'Content-Type': 'application/json' }
                })
              ),
            30
          )
        )
    );
    const { client } = await setupClient({ fetchImpl: fetchMock });
    const [first, second] = await Promise.all([
      client.fetchCentresDirectory(),
      client.fetchCentresDirectory()
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
    expect(first.meta.source).toBe('live');
  });
});
