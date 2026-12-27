import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface CacheEnvelope<T> {
  savedAt: string;
  data: T;
}

export type CacheLookupResult<T> =
  | { status: 'fresh'; data: T; savedAt: string }
  | { status: 'stale'; data: T; savedAt: string }
  | { status: 'miss' };

const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_MEMORY_ENTRIES = 64;

interface MemoryCacheEntry {
  savedAt: string;
  savedMs: number;
  data: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Atomic JSON disk cache keyed by SHA-256 hash of sorted parameters.
 * Writes to a unique temporary file before renaming to prevent partial reads.
 */
export class AtomicDiskCache {
  private readonly memory = new Map<string, MemoryCacheEntry>();

  constructor(
    private readonly cacheDir: string,
    private readonly defaultTtlMs = DEFAULT_TTL_MS
  ) {}

  private setMemory(key: string, savedAt: string, savedMs: number, data: unknown): void {
    if (!this.memory.has(key) && this.memory.size >= MAX_MEMORY_ENTRIES) {
      const oldestKey = this.memory.keys().next().value;
      if (oldestKey !== undefined) {
        this.memory.delete(oldestKey);
      }
    }
    this.memory.set(key, { savedAt, savedMs, data });
  }

  buildKey(namespace: string, params: Record<string, string>): string {
    const sortedEntries = Object.entries(params).sort(([a], [b]) => a.localeCompare(b));
    const canonical = JSON.stringify({ namespace, params: sortedEntries });
    return createHash('sha256').update(canonical).digest('hex');
  }

  private filePath(key: string): string {
    const safeKey = key.replace(/[^a-f0-9]/gi, '').slice(0, 64);
    return path.join(this.cacheDir, `${safeKey}.json`);
  }

  async get<T>(key: string, ttlMs = this.defaultTtlMs): Promise<CacheLookupResult<T>> {
    const cached = this.memory.get(key);
    if (cached !== undefined) {
      const status = Date.now() - cached.savedMs <= ttlMs ? 'fresh' : 'stale';
      return { status, data: cached.data as T, savedAt: cached.savedAt };
    }
    try {
      const raw = await readFile(this.filePath(key), 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed) || typeof parsed['savedAt'] !== 'string' || !('data' in parsed)) {
        return { status: 'miss' };
      }
      const savedMs = Date.parse(parsed['savedAt']);
      if (!Number.isFinite(savedMs)) {
        return { status: 'miss' };
      }
      this.setMemory(key, parsed['savedAt'], savedMs, parsed['data']);
      const ageMs = Date.now() - savedMs;
      const status = ageMs <= ttlMs ? 'fresh' : 'stale';
      return { status, data: parsed['data'] as T, savedAt: parsed['savedAt'] };
    } catch {
      return { status: 'miss' };
    }
  }

  async set<T>(key: string, data: T): Promise<string> {
    const savedAt = new Date().toISOString();
    const target = this.filePath(key);
    const temp = `${target}.${process.pid}.${randomUUID()}.tmp`;
    const envelope: CacheEnvelope<T> = { savedAt, data };

    await mkdir(this.cacheDir, { recursive: true });
    try {
      await writeFile(temp, JSON.stringify(envelope), 'utf8');
      await rename(temp, target);
      this.setMemory(key, savedAt, Date.parse(savedAt), data);
      return savedAt;
    } catch (err) {
      await unlink(temp).catch(() => undefined);
      throw err;
    }
  }
}
