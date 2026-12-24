import test from 'node:test';
import assert from 'node:assert/strict';

import { fetchSpotifyPlaylist } from '../spotify.ts';

const ID = '37i9dQZF1DXcBWIGoYBM5M';

function embedHtml(entity: unknown): string {
  const payload = {
    props: { pageProps: { state: { data: { entity } } } },
  };
  return `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(payload)}</script>`;
}

function withEnv(vars: Record<string, string | undefined>) {
  const previous: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(vars)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

async function withFetch<T>(
  impl: (url: string, options?: RequestInit) => Response | Promise<Response>,
  fn: () => Promise<T>
): Promise<T> {
  const original = globalThis.fetch;
  const calls: { url: string; options?: RequestInit }[] = [];
  globalThis.fetch = (async (
    input: string | URL | Request,
    options?: RequestInit
  ) => {
    const url = String(input);
    calls.push({ url, options });
    return impl(url, options);
  }) as typeof fetch;
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

test('embed path parses tracks, normalizes nbsp, truncates at 50', async () => {
  const restore = withEnv({
    SPOTIFY_CLIENT_ID: undefined,
    SPOTIFY_CLIENT_SECRET: undefined,
    SPOTIFY_EMBED_URL: 'https://embed.test',
  });
  try {
    const trackList = Array.from({ length: 52 }, (_, index) => ({
      title: `Track ${index + 1}`,
      subtitle: index === 0 ? 'Artist\u00a0Name' : 'Artist',
    }));
    trackList.push({ title: '', subtitle: 'Ignored' });
    await withFetch(
      () =>
        new Response(embedHtml({ name: 'My Mix', trackList }), { status: 200 }),
      async () => {
        const playlist = await fetchSpotifyPlaylist(ID);
        assert.equal(playlist.name, 'My Mix');
        assert.equal(playlist.description, '');
        assert.equal(playlist.tracks.length, 50);
        assert.equal(playlist.truncated, true);
        assert.deepEqual(playlist.tracks[0], {
          title: 'Track 1',
          artist: 'Artist Name',
        });
      }
    );
  } finally {
    restore();
  }
});

test('embed path falls back to entity.title and surfaces errors', async () => {
  const restore = withEnv({
    SPOTIFY_CLIENT_ID: undefined,
    SPOTIFY_CLIENT_SECRET: undefined,
    SPOTIFY_EMBED_URL: 'https://embed.test',
  });
  try {
    await withFetch(
      () =>
        new Response(embedHtml({ title: 'Fallback Title', trackList: [] }), {
          status: 200,
        }),
      async () => {
        const playlist = await fetchSpotifyPlaylist(ID);
        assert.equal(playlist.name, 'Fallback Title');
        assert.equal(playlist.truncated, false);
      }
    );

    await withFetch(
      () => new Response('no next data', { status: 200 }),
      async () => {
        await assert.rejects(
          () => fetchSpotifyPlaylist(ID),
          /Spotify playlist data was not found/
        );
      }
    );

    await withFetch(
      () => new Response('missing', { status: 404 }),
      async () => {
        await assert.rejects(
          () => fetchSpotifyPlaylist(ID),
          /Spotify embed returned 404/
        );
      }
    );

    await withFetch(
      () => new Response(embedHtml(undefined), { status: 200 }),
      async () => {
        await assert.rejects(
          () => fetchSpotifyPlaylist(ID),
          /Spotify playlist not found or is private/
        );
      }
    );
  } finally {
    restore();
  }
});

test('api path authenticates, paginates and cleans tracks', async () => {
  const restore = withEnv({
    SPOTIFY_CLIENT_ID: 'client-id',
    SPOTIFY_CLIENT_SECRET: 'client-secret',
    SPOTIFY_ACCOUNTS_URL: 'https://accounts.test',
    SPOTIFY_API_URL: 'https://api.test',
    SPOTIFY_EMBED_URL: 'https://embed.test',
  });
  try {
    let tokenCalls = 0;
    const urls: string[] = [];
    await withFetch(
      (url, options) => {
        urls.push(url);
        if (url === 'https://accounts.test/api/token') {
          tokenCalls += 1;
          assert.equal(options?.method, 'POST');
          assert.equal(options?.body, 'grant_type=client_credentials');
          const headers = new Headers(options?.headers);
          assert.equal(
            headers.get('Authorization'),
            `Basic ${Buffer.from('client-id:client-secret').toString('base64')}`
          );
          return new Response(
            JSON.stringify({ access_token: 'tok', expires_in: 3600 }),
            { status: 200 }
          );
        }
        if (url.startsWith(`https://api.test/v1/playlists/${ID}?`)) {
          return new Response(
            JSON.stringify({
              name: 'Api Mix',
              description: 'Api description',
              tracks: {
                items: [
                  {
                    track: {
                      name: ' Song ',
                      type: 'track',
                      artists: [{ name: 'Artist' }],
                    },
                  },
                  { track: { name: 'Episode', type: 'episode' } },
                  { track: { name: 'No Artist', type: 'track' } },
                ],
                next: `https://api.test/v1/playlists/${ID}/tracks?offset=100`,
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes('offset=100')) {
          return new Response(
            JSON.stringify({
              items: [
                {
                  item: {
                    name: 'Second',
                    type: 'track',
                    artists: [{ name: 'A2' }],
                  },
                },
              ],
              next: null,
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ error: { message: 'nope' } }), {
          status: 400,
        });
      },
      async () => {
        const playlist = await fetchSpotifyPlaylist(
          `https://open.spotify.com/playlist/${ID}?si=abc`
        );
        assert.equal(playlist.name, 'Api Mix');
        assert.equal(playlist.description, 'Api description');
        assert.deepEqual(playlist.tracks, [
          { title: 'Song', artist: 'Artist' },
          { title: 'No Artist', artist: '' },
          { title: 'Second', artist: 'A2' },
        ]);
        assert.equal(playlist.truncated, false);
        assert.ok(urls.some(url => url.includes('offset=100')));

        await fetchSpotifyPlaylist(ID);
        assert.equal(tokenCalls, 1);
      }
    );
  } finally {
    restore();
  }
});

test('api path truncates at 200 and surfaces token/playlist errors', async () => {
  const restore = withEnv({
    SPOTIFY_CLIENT_ID: 'client-id',
    SPOTIFY_CLIENT_SECRET: 'client-secret',
    SPOTIFY_ACCOUNTS_URL: 'https://accounts.test',
    SPOTIFY_API_URL: 'https://api.test',
  });
  try {
    await withFetch(
      url => {
        if (url === 'https://accounts.test/api/token') {
          return new Response(
            JSON.stringify({ access_token: 'tok', expires_in: 3600 }),
            { status: 200 }
          );
        }
        const items = Array.from({ length: 205 }, (_, index) => ({
          track: {
            name: `T${index}`,
            type: 'track',
            artists: [{ name: 'A' }],
          },
        }));
        return new Response(
          JSON.stringify({
            name: 'Big Mix',
            description: '',
            tracks: { items, next: null },
          }),
          { status: 200 }
        );
      },
      async () => {
        const playlist = await fetchSpotifyPlaylist(ID);
        assert.equal(playlist.tracks.length, 200);
        assert.equal(playlist.truncated, true);
      }
    );

    await withFetch(
      url => {
        if (url === 'https://accounts.test/api/token') {
          return new Response(
            JSON.stringify({ access_token: 'tok-token', expires_in: 3600 }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({ error: { message: 'playlist not found' } }),
          { status: 400 }
        );
      },
      async () => {
        await assert.rejects(
          () => fetchSpotifyPlaylist(ID),
          /playlist not found/
        );
      }
    );

    let pageCalls = 0;
    await withFetch(
      url => {
        if (url === 'https://accounts.test/api/token') {
          return new Response(
            JSON.stringify({ access_token: 'tok-token', expires_in: 3600 }),
            { status: 200 }
          );
        }
        pageCalls += 1;
        if (pageCalls === 1) {
          return new Response(
            JSON.stringify({
              name: 'Paged Mix',
              description: '',
              tracks: {
                items: [
                  {
                    track: {
                      name: 'First',
                      type: 'track',
                      artists: [{ name: 'A' }],
                    },
                  },
                ],
                next: `https://api.test/v1/playlists/${ID}/tracks?offset=100`,
              },
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 500 });
      },
      async () => {
        const playlist = await fetchSpotifyPlaylist(ID);
        assert.equal(playlist.tracks.length, 1);
        assert.equal(playlist.tracks[0].title, 'First');
        assert.equal(playlist.truncated, false);
      }
    );
  } finally {
    restore();
  }
});
