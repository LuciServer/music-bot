import test from 'node:test';
import assert from 'node:assert/strict';

import { notify } from './downloader.ts';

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
