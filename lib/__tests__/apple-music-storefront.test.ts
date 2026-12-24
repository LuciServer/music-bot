import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apple-storefront-'));
const cookiesPath = path.join(dir, 'cookies.txt');
fs.writeFileSync(
  cookiesPath,
  '.music.apple.com\tTRUE\t/\tTRUE\t0\tmedia-user-token\tsf-token\n'
);
function jwt(exp: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'ES256' })).toString(
    'base64url'
  );
  const payload = Buffer.from(JSON.stringify({ exp })).toString('base64url');
  return `${header}.${payload}.sig`;
}
const authPath = path.join(dir, 'apple-auth.json');
fs.writeFileSync(
  authPath,
  JSON.stringify({
    media_user_token: 'sf-token',
    developer_token: jwt(Math.floor(Date.now() / 1000) + 7200),
    updated_at: new Date().toISOString(),
  })
);
process.env.APPLE_COOKIES_PATH = cookiesPath;
process.env.APPLE_AUTH_PATH = authPath;
process.env.APPLE_WEB_ORIGIN = 'https://web.test';
process.env.APPLE_AMP_ORIGIN = 'https://amp.test';
delete process.env.APPLE_STOREFRONT;
process.env.APPLE_CACHE_TTL_MS = '60000';
process.env.DOWNLOADER_URL = 'https://dl.test';

const apple = await import('@/lib/apple-music');

test('defaultStorefront discovers the storefront and caches it', async () => {
  const calls: string[] = [];
  const original = globalThis.fetch;
  let storefrontCalls = 0;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (url === 'https://amp.test/v1/me/storefront') {
      storefrontCalls += 1;
      return new Response(JSON.stringify({ data: [{ id: 'gb' }] }), {
        status: 200,
      });
    }
    if (url.startsWith('https://amp.test/v1/catalog/gb/search')) {
      return new Response(
        JSON.stringify({
          results: {
            songs: {
              data: [
                {
                  id: '1001',
                  attributes: {
                    name: 'Song',
                    artistName: 'Artist',
                    artwork: { url: '' },
                    url: 'https://music.apple.com/us/album/a/2001?i=1001',
                  },
                },
              ],
            },
            albums: { data: [] },
          },
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 500 });
  }) as typeof fetch;
  try {
    const first = await apple.searchCatalog('StorefrontSuccess');
    const second = await apple.searchCatalog('StorefrontSuccess Second');
    assert.equal(first.songs[0].title, 'Song');
    assert.equal(second.songs[0].title, 'Song');
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(storefrontCalls, 1);
  assert.ok(calls.some(u => u.includes('/v1/catalog/gb/search')));
});
