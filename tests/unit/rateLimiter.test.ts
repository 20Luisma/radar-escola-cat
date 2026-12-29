import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { SlidingWindowRateLimiter, extractClientIp } from '../../src/infrastructure/rateLimiter.js';

describe('SlidingWindowRateLimiter', () => {
  it('enforces window limit, returns Retry-After, isolates IPs, and resets after expiry', () => {
    const limiter = new SlidingWindowRateLimiter(2, 10_000, 10);

    expect(limiter.check('192.0.2.1', 1_000)).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
    expect(limiter.check('192.0.2.1', 2_000)).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0 });
    expect(limiter.check('192.0.2.1', 3_000)).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 8 });

    expect(limiter.check('192.0.2.2', 3_000)).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
    expect(limiter.check('192.0.2.1', 11_500)).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0 });
  });

  it('bounds tracked IP buckets via eviction', () => {
    const limiter = new SlidingWindowRateLimiter(1, 60_000, 2);
    expect(limiter.check('ip-1', 1_000).allowed).toBe(true);
    expect(limiter.check('ip-2', 1_000).allowed).toBe(true);
    expect(limiter.check('ip-3', 1_000).allowed).toBe(true);
    // ip-1 was evicted when ip-3 was inserted
    expect(limiter.check('ip-1', 1_000).allowed).toBe(true);
  });
});

describe('extractClientIp', () => {
  function fakeReq(
    forwarded: string | string[] | undefined,
    remoteAddress: string | undefined,
    realIp?: string
  ): IncomingMessage {
    const headers: Record<string, string | string[]> = {};
    if (forwarded !== undefined) headers['x-forwarded-for'] = forwarded;
    if (realIp !== undefined) headers['x-real-ip'] = realIp;
    return {
      headers,
      socket: { remoteAddress }
    } as unknown as IncomingMessage;
  }

  it('prefers X-Real-IP and last X-Forwarded-For hop only when trustProxy is true', () => {
    expect(fakeReq('192.0.2.1, 203.0.113.10', '127.0.0.1', '198.51.100.9').headers['x-real-ip']).toBe('198.51.100.9');
    expect(extractClientIp(fakeReq('192.0.2.1, 203.0.113.10', '127.0.0.1'), false)).toBe('127.0.0.1');
    expect(extractClientIp(fakeReq('192.0.2.1, 203.0.113.10', '127.0.0.1', '198.51.100.9'), true)).toBe('198.51.100.9');
    expect(extractClientIp(fakeReq('192.0.2.1, 203.0.113.10', '127.0.0.1'), true)).toBe('203.0.113.10');
    expect(extractClientIp(fakeReq(['192.0.2.2', '198.51.100.5'], '127.0.0.1'), true)).toBe('198.51.100.5');
    expect(extractClientIp(fakeReq(undefined, undefined), true)).toBe('unknown');
  });
});
