import path from 'node:path';

export interface AppConfig {
  port: number;
  host: string;
  offlineFixtures: boolean;
  trustProxy: boolean;
  fetchTimeoutMs: number;
  cacheDir: string;
  logDir: string;
  sentryDsn: string;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return fallback;
}

function parsePositiveInt(value: string | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

/** Loads typed runtime configuration exclusively from environment variables. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    port: parsePositiveInt(env['PORT'], 4192, 1, 65535),
    host: env['HOST']?.trim() || '127.0.0.1',
    offlineFixtures: parseBoolean(env['OFFLINE_FIXTURES'], false),
    trustProxy: parseBoolean(env['TRUST_PROXY'], false),
    fetchTimeoutMs: parsePositiveInt(env['FETCH_TIMEOUT_MS'], 25_000, 500, 60_000),
    cacheDir: path.resolve(env['CACHE_DIR']?.trim() || './storage/.cache'),
    logDir: path.resolve(env['LOG_DIR']?.trim() || './storage/logs'),
    sentryDsn: env['SENTRY_DSN']?.trim() || ''
  };
}
