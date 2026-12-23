import test from 'node:test';
import assert from 'node:assert/strict';

import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
} from '../rate-limit.ts';

test('login rate limit blocks after repeated failures and clears on success', () => {
  const key = 'test-block:user';
  const now = 1_000_000;

  assert.equal(checkLoginRateLimit(key, now).allowed, true);
  for (let i = 0; i < 5; i++) recordLoginFailure(key, now);

  const blocked = checkLoginRateLimit(key, now);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);

  clearLoginFailures(key);
  assert.equal(checkLoginRateLimit(key, now).allowed, true);
});

test('login rate limit window expires and allows attempts again', () => {
  const key = 'test-expiry:user';
  const now = 2_000_000;
  for (let i = 0; i < 5; i++) recordLoginFailure(key, now);
  assert.equal(checkLoginRateLimit(key, now).allowed, false);

  const later = now + 15 * 60_000 + 1;
  assert.equal(checkLoginRateLimit(key, later).allowed, true);
  recordLoginFailure(key, later);
  const entry = checkLoginRateLimit(key, later);
  assert.equal(entry.allowed, true);
});

test('recordLoginFailure prunes the oldest keys above MAX_KEYS', () => {
  type GlobalRate = typeof globalThis & {
    __musicLoginAttempts?: Map<string, { count: number; resetAt: number }>;
  };
  const g = globalThis as GlobalRate;
  const previous = g.__musicLoginAttempts;
  const map = new Map<string, { count: number; resetAt: number }>();
  const now = 5_000_000;
  for (let i = 0; i < 10_001; i++) {
    map.set(`prune:${i}`, { count: 1, resetAt: now + 60_000 });
  }
  g.__musicLoginAttempts = map;
  try {
    recordLoginFailure('prune:new', now);
    assert.equal(map.has('prune:0'), false);
    assert.equal(map.has('prune:new'), true);
    assert.equal(map.has('prune:10000'), true);
  } finally {
    g.__musicLoginAttempts = previous;
  }
});

test('checkLoginRateLimit supports custom maxAttempts', () => {
  const key = 'test-custom:user';
  const now = 9_000_000;
  recordLoginFailure(key, now);
  recordLoginFailure(key, now);
  assert.equal(checkLoginRateLimit(key, now, 2).allowed, false);
  assert.equal(checkLoginRateLimit(key, now, 3).allowed, true);
});
