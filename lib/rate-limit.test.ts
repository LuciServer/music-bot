import test from 'node:test';
import assert from 'node:assert/strict';

import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
} from './rate-limit.ts';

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
