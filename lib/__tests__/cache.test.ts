import test from 'node:test';
import assert from 'node:assert/strict';

import { cacheGet, cacheSet, invalidateCache, withCache } from '../cache.ts';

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

test('withCache dedupes concurrent loads for the same key', async () => {
  const key = 'test:inflight';
  let calls = 0;
  const loader = async () => {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 10));
    return calls;
  };

  const [a, b] = await Promise.all([
    withCache(key, 60_000, loader),
    withCache(key, 60_000, loader),
  ]);

  assert.equal(calls, 1);
  assert.equal(a, 1);
  assert.equal(b, 1);
});

test('cacheSet prunes expired entries', () => {
  cacheSet('test:expired', 'old', -1);
  cacheSet('test:fresh', 'new', 60_000);

  assert.equal(cacheGet('test:expired'), undefined);
  assert.equal(cacheGet('test:fresh'), 'new');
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

test('cacheSet evicts the oldest entries above MAX_ENTRIES', () => {
  type GlobalCache = typeof globalThis & {
    __musicWebCache?: Map<string, { value: unknown; expires: number }>;
  };
  const g = globalThis as GlobalCache;
  const previous = g.__musicWebCache;
  const map = new Map<string, { value: unknown; expires: number }>();
  const future = Date.now() + 60_000;
  for (let i = 0; i < 5000; i++) {
    map.set(`cap:${i}`, { value: i, expires: future });
  }
  g.__musicWebCache = map;
  try {
    cacheSet('cap:new', 'v', 60_000);
    assert.equal(map.size, 5000);
    assert.equal(map.has('cap:0'), false);
    assert.equal(map.has('cap:new'), true);
  } finally {
    g.__musicWebCache = previous;
  }
});
