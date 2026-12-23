import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apple-music-'));
const cookiesPath = path.join(dir, 'cookies.txt');
fs.writeFileSync(
  cookiesPath,
  '# Netscape HTTP Cookie File\n' +
    '.music.apple.com\tTRUE\t/\tTRUE\t0\tmedia-user-token\tmedia-token-1\n'
);
function jwt(exp: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'ES256' })).toString(
    'base64url'
  );
  const payload = Buffer.from(JSON.stringify({ exp })).toString('base64url');
  return `${header}.${payload}.sig`;
}
const devToken = jwt(Math.floor(Date.now() / 1000) + 7200);
const authPath = path.join(dir, 'apple-auth.json');
fs.writeFileSync(
  authPath,
  JSON.stringify({
    media_user_token: 'media-token-1',
    developer_token: devToken,
    updated_at: new Date().toISOString(),
  })
);
process.env.APPLE_COOKIES_PATH = cookiesPath;
process.env.APPLE_AUTH_PATH = authPath;
process.env.APPLE_WEB_ORIGIN = 'https://web.test';
process.env.APPLE_AMP_ORIGIN = 'https://amp.test';
process.env.APPLE_STOREFRONT = 'us';
process.env.APPLE_CACHE_TTL_MS = '60000';
process.env.DOWNLOADER_URL = 'https://dl.test';

const apple = await import('@/lib/apple-music');

type FetchCall = { url: string; options?: RequestInit };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function mockFetch<T>(
  impl: (url: string, options?: RequestInit) => Response | Promise<Response>,
  fn: () => Promise<T>
): Promise<{ result: T; calls: FetchCall[] }> {
  const original = globalThis.fetch;
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (
    input: string | URL | Request,
    options?: RequestInit
  ) => {
    const url = String(input);
    calls.push({ url, options });
    return impl(url, options);
  }) as typeof fetch;
  try {
    const result = await fn();
    return { result, calls };
  } finally {
    globalThis.fetch = original;
  }
}

const SONG_ITEM = (id: string, name: string) => ({
  id,
  type: 'songs',
  attributes: {
    name,
    artistName: 'Artist',
    albumName: 'Album',
    artwork: { url: 'https://img.test/{w}x{h}.jpg' },
    url: `https://music.apple.com/us/album/album/2001?i=${id}`,
  },
});

const ALBUM_ITEM = {
  id: '2001',
  type: 'albums',
  attributes: {
    name: 'Album',
    artistName: 'Artist',
    artwork: { url: 'https://img.test/{w}x{h}.jpg' },
    url: 'https://music.apple.com/us/album/album/2001',
  },
};

test('searchCatalog maps items, sends auth headers, caches and refreshes', async () => {
  const { result, calls } = await mockFetch(
    url => {
      assert.ok(url.startsWith('https://amp.test/v1/catalog/us/search?'));
      return jsonResponse({
        results: {
          songs: { data: [SONG_ITEM('1001', 'Song')] },
          albums: { data: [ALBUM_ITEM] },
        },
      });
    },
    async () => {
      const first = await apple.searchCatalog('Hello');
      const second = await apple.searchCatalog('hello');
      const refreshed = await apple.searchCatalog('hello', { refresh: true });
      return { first, second, refreshed };
    }
  );

  assert.equal(calls.length, 2);
  const headers = calls[0].options?.headers as Record<string, string>;
  assert.equal(headers.authorization, `Bearer ${devToken}`);
  assert.match(headers.cookie, /media-user-token=media-token-1/);
  assert.equal(headers.origin, 'https://web.test');
  assert.equal(headers.referer, 'https://web.test/');

  assert.equal(result.first.songs[0].title, 'Song');
  assert.equal(result.first.songs[0].artist, 'Artist');
  assert.equal(result.first.songs[0].album, 'Album');
  assert.equal(result.first.songs[0].artwork, 'https://img.test/300x300.jpg');
  assert.equal(result.first.songs[0].catalogId, '1001');
  assert.equal(result.first.songs[0].albumId, '2001');
  assert.equal(result.first.albums[0].title, 'Album');
  assert.deepEqual(result.second, result.first);
  assert.deepEqual(result.refreshed, result.first);
});

test('catalog song, album and artist albums: mapping and 404 storefront fallback', async () => {
  process.env.APPLE_STOREFRONT = 'ca';
  const paths: string[] = [];
  const songFixture = {
    id: '5001',
    type: 'songs',
    attributes: {
      name: 'Detail Song',
      artistName: 'Detail Artist',
      albumName: 'Detail Album',
      albumArtistName: 'Detail Artist',
      artwork: { url: 'https://img.test/{w}x{h}.jpg' },
      url: 'https://music.apple.com/us/album/detail/6001?i=5001',
      genreNames: ['Rock'],
      releaseDate: '2021-05-01',
      durationInMillis: 210000,
      trackNumber: 3,
      discNumber: 2,
      composerName: 'Comp',
      isrc: 'USAAA',
      contentRating: 'explicit',
      hasLyrics: true,
      isAppleDigitalMaster: true,
      isMasteredForItunes: true,
    },
    relationships: {
      albums: {
        data: [
          {
            id: '6001',
            attributes: {
              name: 'Detail Album',
              url: 'https://music.apple.com/us/album/detail/6001',
            },
          },
        ],
      },
      artists: {
        data: [{ id: '7001', attributes: { name: 'Detail Artist' } }],
      },
    },
  };
  const albumFixture = {
    id: '6001',
    type: 'albums',
    attributes: {
      name: 'Detail Album',
      artistName: 'Detail Artist',
      artwork: { url: 'https://img.test/{w}x{h}.jpg' },
      url: 'https://music.apple.com/us/album/detail/6001',
      releaseDate: '2021-05-01',
      genreNames: ['Rock'],
      recordLabel: 'Label',
      copyright: 'Copy',
      upc: 'UPC1',
      editorialNotes: { standard: 'Notes' },
      isSingle: false,
      isCompilation: true,
      contentRating: 'clean',
      isMasteredForItunes: true,
    },
    relationships: {
      tracks: {
        data: [
          {
            id: '5001',
            attributes: {
              name: 'Detail Song',
              artistName: 'Detail Artist',
              artwork: { url: 'https://img.test/{w}x{h}.jpg' },
              url: 'https://music.apple.com/us/album/detail/6001?i=5001',
              durationInMillis: 210000,
              trackNumber: 1,
              discNumber: 1,
              composerName: 'Comp',
              contentRating: 'explicit',
              hasLyrics: true,
            },
          },
        ],
      },
      artists: {
        data: [{ id: '7001', attributes: { name: 'Detail Artist' } }],
      },
    },
  };

  const { result } = await mockFetch(
    url => {
      const pathname = new URL(url).pathname;
      paths.push(pathname);
      if (pathname.startsWith('/v1/catalog/ca/')) {
        return jsonResponse({ errors: [{ detail: 'not found' }] }, 404);
      }
      if (pathname === '/v1/catalog/us/songs/5001') {
        return jsonResponse({ data: [songFixture] });
      }
      if (pathname === '/v1/catalog/us/albums/6001') {
        return jsonResponse({ data: [albumFixture] });
      }
      if (pathname === '/v1/catalog/us/artists/7001/albums') {
        return jsonResponse({ data: [ALBUM_ITEM] });
      }
      return jsonResponse({ errors: [{ detail: 'unexpected' }] }, 500);
    },
    async () => {
      const song = await apple.getCatalogSong('5001');
      const album = await apple.getCatalogAlbum('6001');
      process.env.APPLE_STOREFRONT = 'us';
      const albums = await apple.getArtistAlbums('7001');
      return { song, album, albums };
    }
  );

  assert.deepEqual(paths.slice(0, 4), [
    '/v1/catalog/ca/songs/5001',
    '/v1/catalog/us/songs/5001',
    '/v1/catalog/ca/albums/6001',
    '/v1/catalog/us/albums/6001',
  ]);
  assert.equal(result.song.title, 'Detail Song');
  assert.equal(result.song.primaryArtist, 'Detail Artist');
  assert.equal(result.song.albumArtist, 'Detail Artist');
  assert.equal(result.song.album, 'Detail Album');
  assert.equal(result.song.albumId, '6001');
  assert.equal(result.song.artwork, 'https://img.test/600x600.jpg');
  assert.equal(result.song.genre, 'Rock');
  assert.equal(result.song.explicit, true);
  assert.equal(result.song.isrc, 'USAAA');
  assert.equal(result.song.artistId, '7001');

  assert.equal(result.album.title, 'Detail Album');
  assert.equal(result.album.primaryArtist, 'Detail Artist');
  assert.equal(result.album.recordLabel, 'Label');
  assert.equal(result.album.copyright, 'Copy');
  assert.equal(result.album.upc, 'UPC1');
  assert.equal(result.album.editorialNotes, 'Notes');
  assert.equal(result.album.isCompilation, true);
  assert.equal(result.album.explicit, true);
  assert.equal(result.album.trackCount, 1);
  assert.equal(result.album.totalDurationMs, 210000);
  assert.equal(result.album.artistId, '7001');
  assert.equal(result.album.tracks[0].title, 'Detail Song');
  assert.equal(result.album.tracks[0].artwork, 'https://img.test/300x300.jpg');
  assert.equal(result.album.tracks[0].explicit, true);

  assert.equal(result.albums[0].title, 'Album');
  assert.equal(result.albums[0].catalogId, '2001');
  assert.equal(result.albums[0].albumId, undefined);

  await mockFetch(
    () => jsonResponse({ errors: [{ detail: 'server boom' }] }, 500),
    async () => {
      await assert.rejects(
        () => apple.getCatalogSong('5002'),
        /Apple Music API 500: server boom/
      );
    }
  );
});

test('library and playlist detail mapping including URL fallbacks', async () => {
  const playlistFixture = {
    id: 'p1',
    type: 'library-playlists',
    attributes: {
      name: 'List',
      description: { standard: 'Desc' },
      artwork: { url: 'https://img.test/{w}x{h}.jpg' },
    },
    relationships: {
      tracks: {
        data: [
          {
            id: 't1',
            attributes: {
              name: 'Track One',
              artistName: 'Artist',
              artwork: { url: 'https://img.test/{w}x{h}.jpg' },
              durationInMillis: 123456,
              trackNumber: 2,
              discNumber: 1,
              contentRating: 'explicit',
              hasLyrics: true,
              composerName: 'Comp1',
            },
            relationships: {
              catalog: {
                data: [
                  {
                    id: '1001',
                    attributes: {
                      url: 'https://music.apple.com/us/album/x/2001?i=1001',
                    },
                  },
                ],
              },
            },
          },
          {
            id: 't2',
            attributes: {
              name: 'Track Two',
              artistName: 'Artist2',
              artwork: {},
              playParams: { catalogId: '1003' },
              durationInMillis: 5000,
              trackNumber: 0,
              composerName: '',
            },
          },
        ],
      },
    },
  };

  const { result } = await mockFetch(
    url => {
      const pathname = new URL(url).pathname;
      if (pathname === '/v1/me/library/playlists') {
        return jsonResponse({
          data: [
            {
              id: 'p1',
              attributes: {
                name: 'List',
                trackCount: 2,
                artwork: { url: 'https://img.test/{w}x{h}.jpg' },
              },
            },
          ],
        });
      }
      if (pathname === '/v1/me/library/songs') {
        return jsonResponse({
          data: [
            {
              id: 'lib-1001',
              attributes: {
                name: 'Saved Song',
                artistName: 'Artist',
                artwork: { url: 'https://img.test/{w}x{h}.jpg' },
              },
              relationships: {
                catalog: {
                  data: [
                    {
                      id: '1001',
                      attributes: {
                        url: 'https://music.apple.com/us/album/a/2001?i=1001',
                      },
                    },
                  ],
                },
              },
            },
            {
              id: 'lib-1002',
              attributes: {
                name: 'Fallback Song',
                playParams: { catalogId: '1002' },
              },
            },
            {
              id: 'lib-1003',
              attributes: { name: 'No Catalog' },
            },
          ],
        });
      }
      if (pathname === '/v1/me/library/albums') {
        return jsonResponse({
          data: [
            {
              id: 'lib-2001',
              attributes: {
                name: 'Saved Album',
                artistName: 'Artist',
                artwork: { url: 'https://img.test/{w}x{h}.jpg' },
              },
              relationships: {
                catalog: {
                  data: [
                    {
                      id: '2001',
                      attributes: {
                        url: 'https://music.apple.com/us/album/a/2001',
                      },
                    },
                  ],
                },
              },
            },
          ],
        });
      }
      if (pathname === '/v1/me/library/playlists/p1') {
        return jsonResponse({ data: [playlistFixture] });
      }
      return jsonResponse({ errors: [{ detail: 'unexpected' }] }, 500);
    },
    async () => ({
      library: await apple.getLibrary(),
      playlist: await apple.getLibraryPlaylist('p1'),
    })
  );

  assert.equal(result.library.playlists[0].title, 'List');
  assert.equal(result.library.playlists[0].trackCount, 2);
  assert.equal(result.library.songs[0].catalogId, '1001');
  assert.equal(result.library.songs[0].albumId, '2001');
  assert.equal(
    result.library.songs[0].url,
    'https://music.apple.com/us/album/a/2001?i=1001'
  );
  assert.equal(result.library.songs[1].catalogId, '1002');
  assert.equal(result.library.songs[1].url, 'https://web.test/us/song/1002');
  assert.equal(result.library.songs[2].catalogId, null);
  assert.equal(result.library.songs[2].url, null);
  assert.equal(result.library.albums[0].title, 'Saved Album');
  assert.equal(result.library.albums[0].catalogId, '2001');

  assert.equal(result.playlist.title, 'List');
  assert.equal(result.playlist.description, 'Desc');
  const [first, second] = result.playlist.tracks;
  assert.equal(first.catalogId, '1001');
  assert.equal(first.albumId, '2001');
  assert.equal(first.durationMs, 123456);
  assert.equal(first.trackNumber, 2);
  assert.equal(first.explicit, true);
  assert.equal(first.hasLyrics, true);
  assert.equal(first.composer, 'Comp1');
  assert.equal(first.url, 'https://music.apple.com/us/album/x/2001?i=1001');
  assert.equal(second.catalogId, '1003');
  assert.equal(second.url, 'https://web.test/us/song/1003');
  assert.equal(second.albumId, null);
  assert.equal(second.discNumber, 1);
  assert.equal(second.explicit, false);
  assert.equal(second.hasLyrics, false);
  assert.equal(second.durationMs, 5000);
  assert.equal(second.trackNumber, 0);
  assert.equal(second.composer, '');
});

test('playlist mutations invalidate library and playlist caches', async () => {
  const log: { method: string; path: string; body?: any }[] = [];
  let libraryGets = 0;
  let playlistGets = 0;
  const playlistFixture = (id: string) => ({
    id,
    type: 'library-playlists',
    attributes: { name: 'P9', description: '', artwork: { url: '' } },
    relationships: { tracks: { data: [] } },
  });
  const { result } = await mockFetch(
    (url, options) => {
      const pathname = new URL(url).pathname;
      const method = options?.method || 'GET';
      const body = options?.body ? JSON.parse(String(options.body)) : undefined;
      log.push({ method, path: pathname, body });
      if (method === 'GET' && pathname === '/v1/me/library/playlists') {
        libraryGets += 1;
        return jsonResponse({ data: [] });
      }
      if (method === 'GET' && pathname === '/v1/me/library/songs') {
        return jsonResponse({ data: [] });
      }
      if (method === 'GET' && pathname === '/v1/me/library/albums') {
        return jsonResponse({ data: [] });
      }
      if (method === 'POST' && pathname === '/v1/me/library/playlists') {
        return jsonResponse({
          data: [{ id: 'p-new', attributes: { name: 'Name' } }],
        });
      }
      if (
        method === 'POST' &&
        pathname === '/v1/me/library/playlists/p9/tracks'
      ) {
        return jsonResponse({ data: [] });
      }
      if (method === 'GET' && pathname === '/v1/me/library/playlists/p9') {
        playlistGets += 1;
        return jsonResponse({ data: [playlistFixture('p9')] });
      }
      if (method === 'DELETE' && pathname === '/v1/me/library/playlists/p9') {
        return jsonResponse({ data: [] });
      }
      return jsonResponse({ errors: [{ detail: 'unexpected' }] }, 500);
    },
    async () => {
      await apple.getLibrary({ refresh: true });
      await apple.getLibrary();
      const created = await apple.createPlaylist('Name', 'Desc');
      await apple.getLibrary();

      const emptyAdd = await apple.addTracksToPlaylist('p9', []);
      await apple.getLibraryPlaylist('p9');
      await apple.getLibraryPlaylist('p9');
      await apple.addTracksToPlaylist('p9', ['1001', '1002']);
      await apple.getLibraryPlaylist('p9');
      await apple.addTrackToPlaylist('p9', '1003');
      const deleted = await apple.deletePlaylist('p9');
      await apple.getLibrary();
      await apple.getLibraryPlaylist('p9');
      return { created, emptyAdd, deleted };
    }
  );

  assert.deepEqual(result.emptyAdd, { data: [] });
  assert.equal(result.created.data[0].id, 'p-new');
  const createCall = log.find(
    c => c.method === 'POST' && c.path === '/v1/me/library/playlists'
  );
  assert.deepEqual(createCall?.body, {
    attributes: { name: 'Name', description: 'Desc' },
    relationships: { tracks: { data: [] } },
  });
  const addCalls = log.filter(
    c => c.method === 'POST' && c.path === '/v1/me/library/playlists/p9/tracks'
  );
  assert.equal(addCalls.length, 2);
  assert.deepEqual(addCalls[0].body, {
    data: [
      { id: '1001', type: 'songs' },
      { id: '1002', type: 'songs' },
    ],
  });
  assert.deepEqual(addCalls[1].body, {
    data: [{ id: '1003', type: 'songs' }],
  });
  const deleteCall = log.find(c => c.method === 'DELETE');
  assert.equal(deleteCall?.path, '/v1/me/library/playlists/p9');
  assert.equal(deleteCall?.body, undefined);
  assert.equal(libraryGets, 3);
  assert.equal(playlistGets, 3);
});

test('matchCatalogSong scores exact and partial matches', async () => {
  const item = (id: string, name: string, artist: string) => ({
    id,
    type: 'songs',
    attributes: {
      name,
      artistName: artist,
      artwork: { url: '' },
      url: `https://music.apple.com/us/album/a/1?i=${id}`,
    },
  });
  const { result } = await mockFetch(
    url => {
      const term = new URL(url).searchParams.get('term');
      if (term === 'Exact Artist') {
        return jsonResponse({
          results: {
            songs: {
              data: [
                item('s1', 'Exact (Live)', 'Artist'),
                item('s2', 'Exact', 'Someone'),
                item('s3', 'Exact', 'Artist'),
              ],
            },
            albums: { data: [] },
          },
        });
      }
      if (term === 'Title Here Artist') {
        return jsonResponse({
          results: {
            songs: { data: [item('s5', 'Longer Title Here', 'Artist')] },
            albums: { data: [] },
          },
        });
      }
      return jsonResponse({
        results: {
          songs: { data: [item('s4', 'Different', 'Someone')] },
          albums: { data: [] },
        },
      });
    },
    async () => ({
      best: await apple.matchCatalogSong('Exact', 'Artist'),
      partial: await apple.matchCatalogSong('Title Here', 'Artist'),
      none: await apple.matchCatalogSong('Missing', 'Nobody'),
    })
  );
  assert.equal(result.best?.id, 's3');
  assert.equal(result.partial?.id, 's5');
  assert.equal(result.none, null);
});

test('amp 403 notifies Slack once per session token', async () => {
  const { calls } = await mockFetch(
    url => {
      if (url.startsWith('https://dl.test/api/notify')) {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ errors: [{ detail: 'expired' }] }, 403);
    },
    async () => {
      await assert.rejects(
        () => apple.getLibraryPlaylist('p-err', { refresh: true }),
        /rejected the session \(403\)/
      );
      await assert.rejects(
        () => apple.getCatalogSong('9999'),
        /rejected the session \(403\)/
      );
    }
  );
  const notifies = calls.filter(c =>
    c.url.startsWith('https://dl.test/api/notify')
  );
  assert.equal(notifies.length, 1);
  const body = JSON.parse(String(notifies[0].options?.body));
  assert.match(body.text, /Apple Music session expired/);
});

test('defaultStorefront falls back to us when storefront lookup fails', async () => {
  delete process.env.APPLE_STOREFRONT;
  const seen: string[] = [];
  try {
    await mockFetch(
      url => {
        seen.push(url);
        if (url.endsWith('/v1/me/storefront')) {
          return jsonResponse({ errors: [{ detail: 'storefront down' }] }, 500);
        }
        if (url.includes('/v1/catalog/us/search')) {
          return jsonResponse({
            results: { songs: { data: [] }, albums: { data: [] } },
          });
        }
        return jsonResponse({ errors: [{ detail: 'unexpected' }] }, 500);
      },
      async () => {
        assert.deepEqual(await apple.searchCatalog('StorefrontFallback'), {
          songs: [],
          albums: [],
        });
      }
    );
  } finally {
    process.env.APPLE_STOREFRONT = 'us';
  }
  assert.ok(seen.some(u => u.endsWith('/v1/me/storefront')));
  assert.ok(seen.some(u => u.includes('/v1/catalog/us/search')));
});

test('library handles malformed URLs; amp handles non-JSON and statusText errors', async () => {
  const { result } = await mockFetch(
    url => {
      const pathname = new URL(url).pathname;
      if (pathname === '/v1/me/library/playlists') {
        return jsonResponse({ data: [] });
      }
      if (pathname === '/v1/me/library/songs') {
        return jsonResponse({
          data: [
            {
              id: 'bad-1',
              attributes: { name: 'Bad URL', url: 'http://[bad' },
            },
          ],
        });
      }
      if (pathname === '/v1/me/library/albums') {
        return jsonResponse({ data: [] });
      }
      return jsonResponse({ errors: [{ detail: 'unexpected' }] }, 500);
    },
    async () => ({
      library: await apple.getLibrary({ refresh: true }),
    })
  );
  const song = result.library.songs[0];
  assert.equal(song.catalogId, null);
  assert.equal(song.url, null);
  assert.equal(song.albumId, null);

  await mockFetch(
    () => new Response('not json', { status: 200 }),
    async () => {
      assert.deepEqual(await apple.searchCatalog('NonJsonResponse'), {
        songs: [],
        albums: [],
      });
    }
  );

  await mockFetch(
    () => new Response('{}', { status: 500, statusText: 'Boom' }),
    async () => {
      await assert.rejects(
        () => apple.getCatalogSong('5003'),
        /Apple Music API 500: Boom/
      );
    }
  );
});

test('mapped items fall back to defaults for sparse data', async () => {
  const { result } = await mockFetch(
    url => {
      const pathname = new URL(url).pathname;
      if (pathname === '/v1/catalog/us/search') {
        return jsonResponse({
          results: {
            songs: { data: [{ id: '1' }] },
            albums: { data: [{ id: '2' }] },
          },
        });
      }
      if (pathname === '/v1/catalog/us/songs/2') {
        return jsonResponse({ data: [{ id: '2' }] });
      }
      if (pathname === '/v1/catalog/us/albums/2') {
        return jsonResponse({
          data: [
            {
              id: '2',
              relationships: {
                tracks: { data: [{ id: 't', attributes: {} }] },
              },
            },
          ],
        });
      }
      if (pathname === '/v1/me/library/playlists') {
        return jsonResponse({ data: [{ id: 'p-s', attributes: {} }] });
      }
      if (pathname === '/v1/me/library/songs') {
        return jsonResponse({
          data: [{ id: 'lib-s1', attributes: { curatorName: 'Curator' } }],
        });
      }
      if (pathname === '/v1/me/library/albums') {
        return jsonResponse({ data: [{ id: 'lib-a1', attributes: {} }] });
      }
      if (pathname === '/v1/me/library/playlists/p-sparse') {
        return jsonResponse({
          data: [
            {
              id: 'p-sparse',
              attributes: { name: '', description: 'Plain desc' },
              relationships: {
                tracks: { data: [{ id: 't1', attributes: {} }] },
              },
            },
          ],
        });
      }
      return jsonResponse({ errors: [{ detail: 'unexpected' }] }, 500);
    },
    async () => ({
      search: await apple.searchCatalog('SparseDefaults'),
      song: await apple.getCatalogSong('2'),
      album: await apple.getCatalogAlbum('2'),
      library: await apple.getLibrary({ refresh: true }),
      playlist: await apple.getLibraryPlaylist('p-sparse', { refresh: true }),
    })
  );

  const song = result.search.songs[0];
  assert.equal(song.title, 'Unknown');
  assert.equal(song.artist, '');
  assert.equal(song.album, '');
  assert.equal(song.artwork, '');
  assert.equal(song.url, null);
  assert.equal(song.albumId, null);
  assert.equal(result.search.albums[0].title, 'Unknown');

  assert.equal(result.song.title, 'Unknown');
  assert.equal(result.song.primaryArtist, '');
  assert.equal(result.song.albumArtist, '');
  assert.equal(result.song.album, '');
  assert.equal(result.song.albumId, null);
  assert.equal(result.song.artwork, '');
  assert.equal(result.song.url, null);
  assert.equal(result.song.genre, '');
  assert.equal(result.song.releaseDate, '');
  assert.equal(result.song.durationMs, 0);
  assert.equal(result.song.trackNumber, 0);
  assert.equal(result.song.discNumber, 1);
  assert.equal(result.song.composer, '');
  assert.equal(result.song.isrc, '');
  assert.equal(result.song.explicit, false);
  assert.equal(result.song.hasLyrics, false);
  assert.equal(result.song.appleDigitalMaster, false);
  assert.equal(result.song.masteredForItunes, false);
  assert.equal(result.song.artistId, null);

  assert.equal(result.album.title, 'Album');
  assert.equal(result.album.artist, '');
  assert.equal(result.album.primaryArtist, '');
  assert.equal(result.album.artwork, '');
  assert.equal(result.album.url, null);
  assert.equal(result.album.releaseDate, '');
  assert.equal(result.album.genre, '');
  assert.equal(result.album.trackCount, 1);
  assert.equal(result.album.recordLabel, '');
  assert.equal(result.album.copyright, '');
  assert.equal(result.album.upc, '');
  assert.equal(result.album.editorialNotes, '');
  assert.equal(result.album.isSingle, false);
  assert.equal(result.album.isCompilation, false);
  assert.equal(result.album.explicit, false);
  assert.equal(result.album.masteredForItunes, false);
  assert.equal(result.album.totalDurationMs, 0);
  assert.equal(result.album.artistId, null);
  const track = result.album.tracks[0];
  assert.equal(track.title, 'Unknown');
  assert.equal(track.artist, '');
  assert.equal(track.artwork, '');
  assert.equal(track.url, null);
  assert.equal(track.durationMs, 0);
  assert.equal(track.trackNumber, 0);
  assert.equal(track.discNumber, 1);
  assert.equal(track.composer, '');
  assert.equal(track.explicit, false);
  assert.equal(track.hasLyrics, false);

  assert.equal(result.library.playlists[0].title, 'Unknown');
  assert.equal(result.library.playlists[0].trackCount, null);
  assert.equal(result.library.playlists[0].artwork, '');
  assert.equal(result.library.songs[0].title, 'Unknown');
  assert.equal(result.library.songs[0].artist, 'Curator');
  assert.equal(result.library.songs[0].catalogId, null);
  assert.equal(result.library.songs[0].url, null);
  assert.equal(result.library.songs[0].albumId, null);
  assert.equal(result.library.albums[0].title, 'Unknown');

  assert.equal(result.playlist.title, 'Playlist');
  assert.equal(result.playlist.description, 'Plain desc');
  assert.equal(result.playlist.artwork, '');
  const sparseTrack = result.playlist.tracks[0];
  assert.equal(sparseTrack.title, 'Unknown');
  assert.equal(sparseTrack.artist, '');
  assert.equal(sparseTrack.url, null);
  assert.equal(sparseTrack.catalogId, null);
  assert.equal(sparseTrack.albumId, null);
  assert.equal(sparseTrack.durationMs, 0);
  assert.equal(sparseTrack.trackNumber, 0);
  assert.equal(sparseTrack.discNumber, 1);
  assert.equal(sparseTrack.explicit, false);
  assert.equal(sparseTrack.hasLyrics, false);
  assert.equal(sparseTrack.composer, '');
});
