import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apple-auth-'));
const cookiesPath = path.join(dir, 'cookies.txt');
const authPath = path.join(dir, 'apple-auth.json');
process.env.APPLE_COOKIES_PATH = cookiesPath;
process.env.APPLE_AUTH_PATH = authPath;
process.env.APPLE_WEB_ORIGIN = 'https://web.test';
process.env.APPLE_AMP_ORIGIN = 'https://amp.test';
process.env.APPLE_STOREFRONT = 'us';
process.env.APPLE_CACHE_TTL_MS = '60000';

const apple = await import('@/lib/apple-music');

function jwt(exp: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'ES256' })).toString(
    'base64url'
  );
  const payload = Buffer.from(JSON.stringify({ exp })).toString('base64url');
  return `${header}.${payload}.sig`;
}

async function withFetch<T>(
  impl: (url: string) => Response,
  fn: () => Promise<T>
): Promise<{ result: T; urls: string[] }> {
  const original = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    urls.push(url);
    return impl(url);
  }) as typeof fetch;
  try {
    return { result: await fn(), urls };
  } finally {
    globalThis.fetch = original;
  }
}

test('credentials errors and developer token discovery', async () => {
  // No cookies file and no cached auth file.
  await assert.rejects(() => apple.searchCatalog('x'), /No cookies file at/);

  fs.writeFileSync(
    cookiesPath,
    '.music.apple.com\tTRUE\t/\tTRUE\t0\tmedia-user-token\tsaved-token\n'
  );
  // Saved auth file with an expired developer token forces a refetch.
  fs.writeFileSync(
    authPath,
    JSON.stringify({
      media_user_token: 'saved-token',
      developer_token: jwt(Math.floor(Date.now() / 1000) - 100),
      updated_at: new Date().toISOString(),
    })
  );

  const { urls } = await withFetch(
    url => {
      if (url === 'https://web.test') {
        return new Response('<script src="/assets/index~abc123.js"></script>', {
          status: 200,
        });
      }
      if (url === 'https://web.test/assets/index~abc123.js') {
        const token = jwt(Math.floor(Date.now() / 1000) + 7200);
        return new Response(`const token = "${token}";`, { status: 200 });
      }
      if (url.startsWith('https://amp.test/v1/catalog/us/search')) {
        return new Response(
          JSON.stringify({
            results: { songs: { data: [] }, albums: { data: [] } },
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 500 });
    },
    async () => {
      return apple.searchCatalog('AuthFlow');
    }
  );

  assert.ok(urls.includes('https://web.test'));
  assert.ok(urls.includes('https://web.test/assets/index~abc123.js'));
  const saved = JSON.parse(fs.readFileSync(authPath, 'utf8'));
  assert.equal(saved.media_user_token, 'saved-token');
  const payload = JSON.parse(
    Buffer.from(saved.developer_token.split('.')[1], 'base64url').toString()
  ) as { exp?: number };
  assert.ok((payload.exp || 0) > Math.floor(Date.now() / 1000));
  assert.equal(fs.statSync(authPath).mode & 0o777, 0o600);

  // Cookies file removed: falls back to the cached auth file values.
  fs.rmSync(cookiesPath);
  const fallback = await withFetch(
    url => {
      if (url.startsWith('https://amp.test/v1/catalog/us/search')) {
        return new Response(
          JSON.stringify({
            results: { songs: { data: [] }, albums: { data: [] } },
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 500 });
    },
    async () => apple.searchCatalog('AuthFallback')
  );
  assert.ok(fallback.urls.length >= 1);
});

test('developer token discovery errors', async () => {
  // Reset to no cached auth file and a fresh cookies file.
  fs.rmSync(authPath, { force: true });
  fs.writeFileSync(
    cookiesPath,
    '.music.apple.com\tTRUE\t/\tTRUE\t0\tmedia-user-token\tsaved-token\n'
  );

  await withFetch(
    () => new Response('down', { status: 500 }),
    async () => {
      await assert.rejects(
        () => apple.searchCatalog('AuthHome500'),
        /returned 500/
      );
    }
  );

  await withFetch(
    () => new Response('<html>no script</html>', { status: 200 }),
    async () => {
      await assert.rejects(
        () => apple.searchCatalog('AuthNoScript'),
        /web-player script was not found/
      );
    }
  );

  await withFetch(
    url => {
      if (url === 'https://web.test') {
        return new Response('<script src="/assets/index~xyz.js"></script>', {
          status: 200,
        });
      }
      if (url === 'https://web.test/assets/index~xyz.js') {
        return new Response('const other = "nope";', { status: 200 });
      }
      return new Response('{}', { status: 500 });
    },
    async () => {
      await assert.rejects(
        () => apple.searchCatalog('AuthNoToken'),
        /developer token was not found/
      );
    }
  );
});
