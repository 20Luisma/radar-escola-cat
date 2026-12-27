import type { IncomingMessage } from 'node:http';

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Memory-bounded in-process sliding-window rate limiter keyed by client IP.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(
    private readonly maxRequests = 60,
    private readonly windowMs = 60_000,
    private readonly maxTrackedIps = 5_000
  ) {}

  check(clientIp: string, now = Date.now()): RateLimitDecision {
    const windowStart = now - this.windowMs;
    const existing = this.buckets.get(clientIp) ?? [];
    const active = existing.filter((timestamp) => timestamp > windowStart);

    if (active.length >= this.maxRequests) {
      const oldest = active[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.buckets.set(clientIp, active);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    if (!this.buckets.has(clientIp) && this.buckets.size >= this.maxTrackedIps) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey !== undefined) {
        this.buckets.delete(oldestKey);
      }
    }

    active.push(now);
    this.buckets.set(clientIp, active);
    return {
      allowed: true,
      remaining: this.maxRequests - active.length,
      retryAfterSeconds: 0
    };
  }
}

/** Extracts the client IP safely, trusting `X-Forwarded-For` only when configured. */
export function extractClientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = req.headers['x-forwarded-for'];
    const rawHeader = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    if (typeof rawHeader === 'string') {
      const first = rawHeader.split(',')[0]?.trim();
      if (first) return first;
    }
  }
  return req.socket.remoteAddress ?? 'unknown';
}
