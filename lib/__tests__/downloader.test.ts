import test from 'node:test';
import assert from 'node:assert/strict';

import { getJob, isAppleUrl, notify, startDownload } from '../downloader.ts';

test('notify attaches DOWNLOADER_TOKEN when configured', async () => {
  const calls: { url: string; options?: RequestInit }[] = [];
  const original = globalThis.fetch;
  const previous = process.env.DOWNLOADER_TOKEN;
  process.env.DOWNLOADER_TOKEN = 'shared-secret';
  globalThis.fetch = (async (
    url: string | URL | Request,
    options?: RequestInit
  ) => {
    calls.push({ url: String(url), options });
    return { ok: true, json: async () => ({ ok: true }) } as Response;
  }) as typeof fetch;
  try {
    assert.equal(await notify('hello'), true);
    assert.equal(calls.length, 1);
    const headers = new Headers(calls[0].options?.headers);
    assert.equal(headers.get('Authorization'), 'Bearer shared-secret');
  } finally {
    globalThis.fetch = original;
    if (previous === undefined) delete process.env.DOWNLOADER_TOKEN;
    else process.env.DOWNLOADER_TOKEN = previous;
  }
});

test('startDownload rejects non-Apple URLs and forwards the optional id', async () => {
  const calls: { url: string; options?: RequestInit }[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (
    url: string | URL | Request,
    options?: RequestInit
  ) => {
    calls.push({ url: String(url), options });
    return { ok: true, json: async () => ({ id: 'job-1' }) } as Response;
  }) as typeof fetch;
  try {
    await assert.rejects(
      () => startDownload('https://example.com/x'),
      /Only https:\/\/music\.apple\.com/
    );
    assert.equal(calls.length, 0);

    assert.equal(
      await startDownload('https://music.apple.com/us/album/a/1', 'pre-id'),
      'job-1'
    );
    assert.deepEqual(JSON.parse(String(calls[0].options?.body)), {
      url: 'https://music.apple.com/us/album/a/1',
      id: 'pre-id',
    });

    await startDownload('https://music.apple.com/us/album/a/1');
    assert.deepEqual(JSON.parse(String(calls[1].options?.body)), {
      url: 'https://music.apple.com/us/album/a/1',
    });
  } finally {
    globalThis.fetch = original;
  }
});

test('getJob encodes ids and surfaces downloader errors', async () => {
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) => {
    calls.push(String(url));
    return {
      ok: false,
      status: 404,
      json: async () => ({ error: 'not found' }),
    } as Response;
  }) as typeof fetch;
  try {
    await assert.rejects(() => getJob('a b/c'), /not found/);
    assert.ok(calls[0].endsWith('/api/job/a%20b%2Fc'));
  } finally {
    globalThis.fetch = original;
  }
});

test('isAppleUrl rejects malformed URLs and notify returns false on failure', async () => {
  assert.equal(isAppleUrl('not a url'), false);
  assert.equal(isAppleUrl('https://music.apple.com/us/album/a/1'), true);
  assert.equal(isAppleUrl(123), false);

  const original = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('network down');
  }) as typeof fetch;
  try {
    assert.equal(await notify('hello'), false);
  } finally {
    globalThis.fetch = original;
  }
});
