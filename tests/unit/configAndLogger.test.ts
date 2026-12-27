import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/infrastructure/config.js';
import { ErrorLogger } from '../../src/infrastructure/logger.js';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe('loadConfig', () => {
  it('applies safe defaults and parses valid overrides', () => {
    const defaults = loadConfig({});
    expect(defaults.port).toBe(4192);
    expect(defaults.host).toBe('127.0.0.1');
    expect(defaults.offlineFixtures).toBe(false);
    expect(defaults.trustProxy).toBe(false);
    expect(defaults.fetchTimeoutMs).toBe(25_000);

    const custom = loadConfig({
      PORT: '5000',
      HOST: '0.0.0.0',
      OFFLINE_FIXTURES: 'true',
      TRUST_PROXY: '1',
      FETCH_TIMEOUT_MS: '10000',
      SENTRY_DSN: 'https://example@sentry.invalid/1'
    });
    expect(custom.port).toBe(5000);
    expect(custom.host).toBe('0.0.0.0');
    expect(custom.offlineFixtures).toBe(true);
    expect(custom.trustProxy).toBe(true);
    expect(custom.fetchTimeoutMs).toBe(10_000);
    expect(custom.sentryDsn).toContain('sentry');

    const invalid = loadConfig({ PORT: '99999', OFFLINE_FIXTURES: 'maybe', FETCH_TIMEOUT_MS: '10' });
    expect(invalid.port).toBe(4192);
    expect(invalid.offlineFixtures).toBe(false);
    expect(invalid.fetchTimeoutMs).toBe(25_000);
  });
});

describe('ErrorLogger', () => {
  it('writes structured JSON lines and never throws when logging', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'radar-escola-log-'));
    tempDirs.push(dir);
    const logger = new ErrorLogger(dir, 'https://example@sentry.invalid/1');
    logger.info('boot', { port: 4192 });
    logger.warn('slow_source', { id: 'kvmv-ahh4' });
    logger.error('boom', { reason: 'timeout' });

    await new Promise((resolve) => setTimeout(resolve, 60));
    const content = await readFile(path.join(dir, 'app.jsonl'), 'utf8');
    expect(content).toContain('"event":"boot"');
    expect(content).toContain('"event":"slow_source"');
    expect(content).toContain('"event":"boom"');
    expect(content).toContain('"sentryEnabled":true');
  });
});
