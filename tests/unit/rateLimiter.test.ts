import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { SlidingWindowRateLimiter, extractClientIp } from '../../src/infrastructure/rateLimiter.js';

describe('SlidingWindowRateLimiter', () => {
  it('enforces window limit, returns Retry-After, isolates IPs, and resets after expiry', () => {
    const limiter = new SlidingWindowRateLimiter(2, 10_000, 10);

    expect(limiter.check('1.1.1.1', 1_000)).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
    expect(limiter.check('1.1.1.1', 2_000)).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0 });
    expect(limiter.check('1.1.1.1', 3_000)).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 8 });

    expect(limiter.check('2.2.2.2', 3_000)).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
    expect(limiter.check('1.1.1.1', 11_500)).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0 });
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
  function fakeReq(forwarded: string | string[] | undefined, remoteAddress: string | undefined): IncomingMessage {
    return {
      headers: forwarded !== undefined ? { 'x-forwarded-for': forwarded } : {},
      socket: { remoteAddress }
    } as unknown as IncomingMessage;
  }

  it('trusts X-Forwarded-For only when trustProxy is true', () => {
    expect(extractClientIp(fakeReq('203.0.113.10, 10.0.0.1', '127.0.0.1'), false)).toBe('127.0.0.1');
    expect(extractClientIp(fakeReq('203.0.113.10, 10.0.0.1', '127.0.0.1'), true)).toBe('203.0.113.10');
    expect(extractClientIp(fakeReq(['198.51.100.5, 10.0.0.2'], '127.0.0.1'), true)).toBe('198.51.100.5');
    expect(extractClientIp(fakeReq(undefined, undefined), true)).toBe('unknown');
  });
});
