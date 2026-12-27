import { mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AtomicDiskCache } from '../../src/infrastructure/cache.js';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'radar-escola-cache-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe('AtomicDiskCache', () => {
  it('builds deterministic keys independent of parameter order', () => {
    const cache = new AtomicDiskCache('/tmp/unused');
    const a = cache.buildKey('kvmv-ahh4', { b: '2', a: '1' });
    const b = cache.buildKey('kvmv-ahh4', { a: '1', b: '2' });
    const c = cache.buildKey('99md-r3rq', { a: '1', b: '2' });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[a-f0-9]{64}$/);
  });

  it('writes atomically, returns fresh then stale, and tolerates missing/corrupt files', async () => {
    const dir = await makeTempDir();
    const cache = new AtomicDiskCache(dir, 10_000);
    const key = cache.buildKey('test', { scope: 'all' });

    expect(await cache.get(key)).toEqual({ status: 'miss' });

    await cache.set(key, [{ codi_centre: '08005771' }]);
    const fresh = await cache.get<Array<{ codi_centre: string }>>(key, 10_000);
    expect(fresh.status).toBe('fresh');
    if (fresh.status === 'fresh') {
      expect(fresh.data[0]?.codi_centre).toBe('08005771');
    }

    const stale = await cache.get<Array<{ codi_centre: string }>>(key, -1);
    expect(stale.status).toBe('stale');

    const corruptKey = cache.buildKey('corrupt', { id: '1' });
    await writeFile(path.join(dir, `${corruptKey}.json`), '{not-json', 'utf8');
    expect(await cache.get(corruptKey)).toEqual({ status: 'miss' });

    const invalidEnvelopeKey = cache.buildKey('invalid', { id: '2' });
    await writeFile(path.join(dir, `${invalidEnvelopeKey}.json`), JSON.stringify({ savedAt: 'bad', data: [] }), 'utf8');
    expect(await cache.get(invalidEnvelopeKey)).toEqual({ status: 'miss' });
  });

  it('serves hot entries from RAM without re-reading disk and updates coherently on set', async () => {
    const dir = await makeTempDir();
    const cache = new AtomicDiskCache(dir, 10_000);
    const key = cache.buildKey('hot', { scope: 'all' });

    await cache.set(key, [{ id: 1 }]);
    await unlink(path.join(dir, `${key}.json`));

    const memHit = await cache.get<Array<{ id: number }>>(key, 10_000);
    expect(memHit.status).toBe('fresh');
    if (memHit.status === 'fresh') {
      expect(memHit.data[0]?.id).toBe(1);
    }

    await cache.set(key, [{ id: 2 }]);
    const updatedHit = await cache.get<Array<{ id: number }>>(key, 10_000);
    expect(updatedHit.status).toBe('fresh');
    if (updatedHit.status === 'fresh') {
      expect(updatedHit.data[0]?.id).toBe(2);
    }
  });
});
