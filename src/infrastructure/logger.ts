import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  event: string;
  meta: Record<string, unknown>;
}

/**
 * Fail-safe structured JSON logger for local observability.
 * Optional `SENTRY_DSN` hook is accepted without coupling runtime availability.
 */
export class ErrorLogger {
  private readonly logFile: string;
  private readonly sentryConfigured: boolean;

  constructor(
    private readonly logDir: string,
    sentryDsn = ''
  ) {
    this.logFile = path.join(this.logDir, 'app.jsonl');
    this.sentryConfigured = sentryDsn.trim().length > 0;
  }

  private async write(level: LogLevel, event: string, meta: Record<string, unknown> = {}): Promise<void> {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      event,
      meta: this.sentryConfigured ? { ...meta, sentryEnabled: true } : meta
    };
    try {
      await mkdir(this.logDir, { recursive: true });
      await appendFile(this.logFile, `${JSON.stringify(entry)}\n`, 'utf8');
    } catch {
      // Never break the application if local log storage is unavailable.
    }
  }

  info(event: string, meta?: Record<string, unknown>): void {
    void this.write('info', event, meta);
  }

  warn(event: string, meta?: Record<string, unknown>): void {
    void this.write('warn', event, meta);
  }

  error(event: string, meta?: Record<string, unknown>): void {
    void this.write('error', event, meta);
  }
}
