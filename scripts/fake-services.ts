import fs from 'node:fs';
import http from 'node:http';
import process from 'node:process';

// Local stand-in for the Python downloader API, Apple Music amp-api, and the
// Spotify embed page, used by the Playwright E2E suite.
const PORT = Number(process.env.FAKE_PORT || 3098);

type Job = {
  id: string;
  url: string;
  state: string;
  progress: number;
  done: boolean;
  ok: boolean;
  message: string;
  out_dir: string;
};

type Playlist = {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
};

const ART = `http://127.0.0.1:${PORT}/img/{w}x{h}.png`;
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);
const BASE_SONGS: Record<string, Record<string, unknown>> = {
  '1001': {
    title: 'Test Track',
    artist: 'Test Artist',
    album: 'Test Album',
    albumId: '2001',
    artistId: '3001',
    duration: 180000,
    track: 1,
  },
  '1002': {
    title: 'Other Song',
    artist: 'Other Artist',
    album: 'Other Album',
    albumId: '2002',
    artistId: '3002',
    duration: 200000,
    track: 1,
  },
  '1003': {
    title: 'Album Track',
    artist: 'Test Artist',
    album: 'Test Album',
    albumId: '2001',
    artistId: '3001',
    duration: 150000,
    track: 2,
  },
  '1004': {
    title: 'Second Track',
    artist: 'Test Artist',
    album: 'Second Album',
    albumId: '2003',
    artistId: '3001',
    duration: 120000,
    track: 1,
  },
};

const BASE_ALBUMS: Record<string, Record<string, unknown>> = {
  '2001': {
    name: 'Test Album',
    artist: 'Test Artist',
    artistId: '3001',
    tracks: ['1001', '1003'],
  },
  '2002': {
    name: 'Other Album',
    artist: 'Other Artist',
    artistId: '3002',
    tracks: ['1002'],
  },
  '2003': {
    name: 'Second Album',
    artist: 'Test Artist',
    artistId: '3001',
    tracks: ['1004'],
  },
};

function basePlaylists(): Playlist[] {
  return [
    {
      id: 'p-admin',
      name: 'Admin Private',
      description: '',
      trackIds: ['1001'],
    },
    {
      id: 'p-member',
      name: 'Member Owned',
      description: '',
      trackIds: ['1002'],
    },
    {
      id: 'p-shared',
      name: 'Shared With Member',
      description: '',
      trackIds: ['1003'],
    },
  ];
}

const state = {
  jobs: new Map<string, Job>(),
  downloads: [] as { id: string; url: string }[],
  notifications: [] as string[],
  playlists: basePlaylists(),
  downloadError: false,
  autoComplete: false,
  failAmp: false,
  ignoreClientJobId: false,
  playlistSeq: 0,
};

function b64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function devToken(): string {
  const header = b64url({ alg: 'ES256', kid: 'fake' });
  const payload = b64url({ exp: Math.floor(Date.now() / 1000) + 7200 });
  return `${header}.${payload}.fakesig`;
}

function songAttributes(id: string) {
  const s = BASE_SONGS[id];
  const title = String(s.title);
  const artist = String(s.artist);
  const albumId = String(s.albumId);
  return {
    name: title,
    artistName: artist,
    albumName: s.album,
    albumArtistName: s.artistId === '3001' ? 'Test Artist' : artist,
    artwork: { url: ART },
    url: `https://music.apple.com/us/album/test-album/${albumId}?i=${id}`,
    genreNames: ['Pop'],
    releaseDate: '2020-01-01',
    durationInMillis: s.duration,
    trackNumber: s.track,
    discNumber: 1,
    composerName: '',
    isrc: `US${id}`,
    contentRating: 'clean',
    hasLyrics: true,
    isAppleDigitalMaster: true,
    isMasteredForItunes: true,
    playParams: { catalogId: id },
  };
}

function songItem(id: string) {
  return { id, type: 'songs', attributes: songAttributes(id) };
}

function albumAttributes(id: string) {
  const a = BASE_ALBUMS[id];
  return {
    name: a.name,
    artistName: a.artist,
    artwork: { url: ART },
    url: `https://music.apple.com/us/album/test-album/${id}`,
    releaseDate: '2020-01-01',
    genreNames: ['Pop'],
    recordLabel: 'Test Records',
    copyright: 'Test Copyright',
    upc: `UPC${id}`,
    editorialNotes: { standard: 'Editorial notes.' },
    isSingle: false,
    isCompilation: false,
    contentRating: 'clean',
    isMasteredForItunes: true,
  };
}

function albumItem(id: string) {
  return { id, type: 'albums', attributes: albumAttributes(id) };
}

function albumDetail(id: string) {
  const a = BASE_ALBUMS[id];
  return {
    id,
    type: 'albums',
    attributes: albumAttributes(id),
    relationships: {
      tracks: {
        data: (a.tracks as string[]).map(trackId => ({
          id: trackId,
          type: 'songs',
          attributes: {
            ...songAttributes(trackId),
            artwork: { url: ART },
            url: `https://music.apple.com/us/album/test-album/${id}?i=${trackId}`,
          },
        })),
      },
      artists: {
        data: [
          {
            id: a.artistId,
            type: 'artists',
            attributes: { name: a.artist },
          },
        ],
      },
    },
  };
}

function songDetail(id: string) {
  const s = BASE_SONGS[id];
  return {
    id,
    type: 'songs',
    attributes: songAttributes(id),
    relationships: {
      albums: {
        data: [
          {
            id: s.albumId,
            type: 'albums',
            attributes: {
              name: s.album,
              url: `https://music.apple.com/us/album/test-album/${s.albumId}`,
            },
          },
        ],
      },
      artists: {
        data: [
          {
            id: s.artistId,
            type: 'artists',
            attributes: {
              name: s.artistId === '3001' ? 'Test Artist' : s.artist,
            },
          },
        ],
      },
    },
  };
}

function playlistSummary(p: Playlist) {
  return {
    id: p.id,
    type: 'library-playlists',
    attributes: {
      name: p.name,
      description: p.description,
      artwork: { url: ART },
      trackCount: p.trackIds.length,
    },
  };
}

function playlistDetail(p: Playlist) {
  return {
    id: p.id,
    type: 'library-playlists',
    attributes: {
      name: p.name,
      description: p.description,
      artwork: { url: ART },
    },
    relationships: {
      tracks: {
        data: p.trackIds.map(trackId => {
          const attrs = songAttributes(trackId);
          return {
            id: `lib-${trackId}`,
            type: 'library-songs',
            attributes: attrs,
            relationships: {
              catalog: {
                data: [{ id: trackId, type: 'songs', attributes: attrs }],
              },
            },
          };
        }),
      },
    },
  };
}

function librarySong() {
  const attrs = songAttributes('1001');
  return {
    id: 'lib-1001',
    type: 'library-songs',
    attributes: {
      name: 'Saved Song',
      artistName: 'Test Artist',
      artwork: { url: ART },
    },
    relationships: {
      catalog: {
        data: [{ id: '1001', type: 'songs', attributes: attrs }],
      },
    },
  };
}

function libraryAlbum() {
  return {
    id: 'lib-2001',
    type: 'library-albums',
    attributes: {
      name: 'Saved Album',
      artistName: 'Test Artist',
      artwork: { url: ART },
    },
    relationships: {
      catalog: {
        data: [
          {
            id: '2001',
            type: 'albums',
            attributes: {
              name: 'Test Album',
              url: 'https://music.apple.com/us/album/test-album/2001',
            },
          },
        ],
      },
    },
  };
}

const SPOTIFY_EMBED: Record<string, unknown> = {
  '37i9dQZF1DXcBWIGoYBM5M': {
    name: 'Spoti Mix',
    trackList: [
      { title: 'Test Track', subtitle: 'Test Artist' },
      { title: 'Other Song', subtitle: 'Other Artist' },
      { title: 'Nonexistent Tune', subtitle: 'Nobody' },
    ],
  },
};

function json(res: http.ServerResponse, status: number, body: unknown) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(data),
  });
  res.end(data);
}

function text(
  res: http.ServerResponse,
  status: number,
  body: string,
  type = 'text/html; charset=utf-8'
) {
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJson(req: http.IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function matches(term: string, textValue: string): boolean {
  const t = term.toLowerCase();
  const v = textValue.toLowerCase();
  return v.includes(t) || t.includes(v);
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const path = url.pathname;
  const method = req.method || 'GET';

  if (method === 'GET' && path === '/health')
    return json(res, 200, { ok: true });
  if (method === 'GET' && path === '/') {
    return text(
      res,
      200,
      '<!doctype html><html><head><script src="/assets/index~fake.js"></script></head><body>apple</body></html>'
    );
  }
  if (method === 'GET' && path === '/assets/index~fake.js') {
    return text(res, 200, `const token = "${devToken()}";`, 'text/javascript');
  }

  // ---- fake downloader (Python) API ----
  if (method === 'POST' && path === '/api/download') {
    const body = await readJson(req);
    if (state.downloadError) {
      return json(res, 500, { error: 'fake downloader failure' });
    }
    const fallbackId = `job-${state.downloads.length + 1}`;
    const id = state.ignoreClientJobId
      ? fallbackId
      : String(body.id || fallbackId);
    const job: Job = state.autoComplete
      ? {
          id,
          url: String(body.url || ''),
          state: 'Done',
          progress: 100,
          done: true,
          ok: true,
          message: 'Files are in /srv/music',
          out_dir: '/srv/music',
        }
      : {
          id,
          url: String(body.url || ''),
          state: 'Queued',
          progress: 0,
          done: false,
          ok: false,
          message: '',
          out_dir: '',
        };
    state.jobs.set(id, job);
    state.downloads.push({ id, url: String(body.url || '') });
    return json(res, 202, { id });
  }
  if (method === 'GET' && path.startsWith('/api/job/')) {
    const id = path.slice('/api/job/'.length);
    const job = state.jobs.get(id);
    return job ? json(res, 200, job) : json(res, 404, { error: 'not found' });
  }
  if (method === 'POST' && path === '/api/notify') {
    const body = await readJson(req);
    state.notifications.push(String(body.text || ''));
    return json(res, 200, { ok: true });
  }

  // ---- fake Spotify embed ----
  if (method === 'GET' && path.startsWith('/embed/playlist/')) {
    const id = path.slice('/embed/playlist/'.length);
    const entity = SPOTIFY_EMBED[id];
    if (!entity) return text(res, 404, 'not found', 'text/plain');
    const payload = {
      props: { pageProps: { state: { data: { entity } } } },
    };
    return text(
      res,
      200,
      `<!doctype html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(payload)}</script>`
    );
  }

  // ---- fake control endpoints ----
  if (method === 'POST' && path === '/__reset') {
    state.jobs.clear();
    state.downloads.length = 0;
    state.notifications.length = 0;
    state.playlists = basePlaylists();
    state.downloadError = false;
    state.autoComplete = false;
    state.failAmp = false;
    state.ignoreClientJobId = false;
    return json(res, 200, { ok: true });
  }
  if (method === 'GET' && path === '/__state') {
    return json(res, 200, {
      jobs: [...state.jobs.values()],
      downloads: state.downloads,
      notifications: state.notifications,
      playlists: state.playlists,
      downloadError: state.downloadError,
      autoComplete: state.autoComplete,
      failAmp: state.failAmp,
    });
  }
  if (method === 'POST' && path.startsWith('/__jobs/')) {
    const id = path.slice('/__jobs/'.length);
    const job = state.jobs.get(id);
    if (!job) return json(res, 404, { error: 'not found' });
    Object.assign(job, await readJson(req));
    return json(res, 200, job);
  }
  if (method === 'POST' && path === '/__download-error') {
    state.downloadError = Boolean((await readJson(req)).enabled);
    return json(res, 200, { ok: true });
  }
  if (method === 'POST' && path === '/__auto-complete') {
    state.autoComplete = Boolean((await readJson(req)).enabled);
    return json(res, 200, { ok: true });
  }
  if (method === 'POST' && path === '/__fail-amp') {
    state.failAmp = Boolean((await readJson(req)).enabled);
    return json(res, 200, { ok: true });
  }
  if (method === 'POST' && path === '/__ignore-job-id') {
    state.ignoreClientJobId = Boolean((await readJson(req)).enabled);
    return json(res, 200, { ok: true });
  }

  // ---- fake Apple amp-api ----
  if (path.startsWith('/v1/')) {
    if (state.failAmp) {
      return json(res, 500, { errors: [{ detail: 'fake amp failure' }] });
    }
    if (method === 'GET' && path === '/v1/me/storefront') {
      return json(res, 200, { data: [{ id: 'us' }] });
    }
    if (method === 'GET' && path === '/v1/me/library/playlists') {
      return json(res, 200, { data: state.playlists.map(playlistSummary) });
    }
    if (method === 'POST' && path === '/v1/me/library/playlists') {
      const body = await readJson(req);
      state.playlistSeq += 1;
      const playlist: Playlist = {
        id: `p-new-${state.playlistSeq}`,
        name: String(body?.attributes?.name || 'New Playlist'),
        description: String(body?.attributes?.description || ''),
        trackIds: [],
      };
      state.playlists.push(playlist);
      return json(res, 201, { data: [playlistSummary(playlist)] });
    }
    const playlistMatch = path.match(
      /^\/v1\/me\/library\/playlists\/([^/]+)(\/tracks)?$/
    );
    if (playlistMatch) {
      const id = decodeURIComponent(playlistMatch[1]);
      const playlist = state.playlists.find(p => p.id === id);
      if (!playlist) {
        return json(res, 404, { errors: [{ detail: 'Playlist not found' }] });
      }
      if (method === 'GET' && !playlistMatch[2]) {
        return json(res, 200, { data: [playlistDetail(playlist)] });
      }
      if (method === 'POST' && playlistMatch[2]) {
        const body = await readJson(req);
        for (const item of body.data || []) {
          if (item?.id) playlist.trackIds.push(String(item.id));
        }
        return json(res, 200, { data: [] });
      }
      if (method === 'DELETE' && !playlistMatch[2]) {
        state.playlists = state.playlists.filter(p => p.id !== id);
        return json(res, 200, { data: [] });
      }
    }
    if (method === 'GET' && path === '/v1/me/library/songs') {
      return json(res, 200, { data: [librarySong()] });
    }
    if (method === 'GET' && path === '/v1/me/library/albums') {
      return json(res, 200, { data: [libraryAlbum()] });
    }
    const artistAlbums = path.match(
      /^\/v1\/catalog\/[^/]+\/artists\/([^/]+)\/albums$/
    );
    if (method === 'GET' && artistAlbums) {
      const artistId = decodeURIComponent(artistAlbums[1]);
      const albums = Object.entries(BASE_ALBUMS)
        .filter(([, a]) => a.artistId === artistId)
        .map(([id]) => albumItem(id));
      return json(res, 200, { data: albums });
    }
    const search = path.match(/^\/v1\/catalog\/([^/]+)\/search$/);
    if (method === 'GET' && search) {
      const term = url.searchParams.get('term') || '';
      const songs = Object.keys(BASE_SONGS)
        .filter(id => {
          const s = BASE_SONGS[id];
          return (
            matches(term, String(s.title)) ||
            matches(term, String(s.artist)) ||
            term.toLowerCase().includes(String(s.title).toLowerCase())
          );
        })
        .map(songItem);
      const albums = Object.keys(BASE_ALBUMS)
        .filter(id => {
          const a = BASE_ALBUMS[id];
          return (
            matches(term, String(a.name)) || matches(term, String(a.artist))
          );
        })
        .map(albumItem);
      return json(res, 200, {
        results: {
          songs: { data: songs },
          albums: { data: albums },
        },
      });
    }
    const songMatch = path.match(/^\/v1\/catalog\/[^/]+\/songs\/([^/]+)$/);
    if (method === 'GET' && songMatch) {
      const id = decodeURIComponent(songMatch[1]);
      return BASE_SONGS[id]
        ? json(res, 200, { data: [songDetail(id)] })
        : json(res, 404, { errors: [{ detail: 'Song not found' }] });
    }
    const albumMatch = path.match(/^\/v1\/catalog\/[^/]+\/albums\/([^/]+)$/);
    if (method === 'GET' && albumMatch) {
      const id = decodeURIComponent(albumMatch[1]);
      return BASE_ALBUMS[id]
        ? json(res, 200, { data: [albumDetail(id)] })
        : json(res, 404, { errors: [{ detail: 'Album not found' }] });
    }
    return json(res, 404, { errors: [{ detail: 'unknown fake endpoint' }] });
  }

  json(res, 404, { error: 'not found' });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(err => {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: String(err) }));
  });
});

server.listen(PORT, '127.0.0.1', () => {
  fs.writeSync(1, `fake services listening on ${PORT}\n`);
});
