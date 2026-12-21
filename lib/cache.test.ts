import test from 'node:test';
import assert from 'node:assert/strict';

import { cacheSet, invalidateCache, withCache } from './cache.ts';

test('withCache caches loader result and refresh bypasses it', async () => {
  const key = 'test:hit';
  let calls = 0;
  const loader = async () => ++calls;

  assert.equal(await withCache(key, 60_000, loader), 1);
  assert.equal(await withCache(key, 60_000, loader), 1);
  assert.equal(await withCache(key, 60_000, loader, true), 2);
  assert.equal(await withCache(key, 60_000, loader), 2);
});

test('withCache refetches after expiry', async () => {
  const key = 'test:expiry';
  let calls = 0;
  const loader = async () => ++calls;

  assert.equal(await withCache(key, -1, loader), 1);
  assert.equal(await withCache(key, 60_000, loader), 2);
});

test('invalidateCache removes matching prefixes only', async () => {
  cacheSet('playlist:1', 'a', 60_000);
  cacheSet('playlist:2', 'b', 60_000);
  cacheSet('library', 'c', 60_000);

  invalidateCache('playlist:');

  assert.equal(await withCache('library', 60_000, async () => 'fresh'), 'c');
  assert.equal(
    await withCache('playlist:1', 60_000, async () => 'fresh'),
    'fresh'
  );
});
