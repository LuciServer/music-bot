const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;

function spotifyBase(envName: string, fallback: string): string {
  return (process.env[envName] || fallback).replace(/\/+$/, '');
}
const TRACK_LIMIT = 200;
const EMBED_TRACK_LIMIT = 50;

export interface SpotifyTrack {
  title: string;
  artist: string;
}

export interface SpotifyPlaylist {
  name: string;
  description: string;
  tracks: SpotifyTrack[];
  truncated: boolean;
}

interface TokenCache {
  token: string;
  expires: number;
}

let tokenCache: TokenCache | null = null;

export function parseSpotifyPlaylistId(input: string): string | null {
  const text = String(input || '').trim();
  if (!text) return null;
  if (SPOTIFY_ID.test(text)) return text;
  const uri = text.match(/^spotify:playlist:([A-Za-z0-9]{22})$/);
  if (uri) return uri[1];
  try {
    const url = new URL(text.includes('://') ? text : `https://${text}`);
    if (url.hostname.toLowerCase() === 'open.spotify.com') {
      const match = url.pathname.match(/\/playlist\/([A-Za-z0-9]{22})/);
      if (match) return match[1];
    }
  } catch {
    // Not a URL.
  }
  return null;
}

async function clientCredentialsToken(): Promise<string | null> {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  if (tokenCache && tokenCache.expires > Date.now() + 30_000) {
    return tokenCache.token;
  }
  const accounts = spotifyBase(
    'SPOTIFY_ACCOUNTS_URL',
    'https://accounts.spotify.com'
  );
  const res = await fetch(`${accounts}/api/token`, {
    method: 'POST',
    headers: {
      Authorization:
        'Basic ' +
        Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    cache: 'no-store',
  });
  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || 'Spotify authentication failed');
  }
  tokenCache = {
    token: data.access_token,
    expires: Date.now() + (data.expires_in || 3600) * 1000,
  };
  return tokenCache.token;
}

function cleanTracks(items: any[]): SpotifyTrack[] {
  return items
    .map(entry => {
      const track = entry?.track || entry?.item || entry;
      if (!track || track.type === 'episode' || !track.name) return null;
      const artist = ((track.artists || []) as { name?: string }[])
        .map(a => a.name)
        .filter(Boolean)
        .join(', ');
      return { title: String(track.name).trim(), artist: artist.trim() };
    })
    .filter((t): t is SpotifyTrack => Boolean(t));
}

export function spotifyApiUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const url = new URL(raw);
    const base = new URL(
      spotifyBase('SPOTIFY_API_URL', 'https://api.spotify.com')
    );
    if (url.origin !== base.origin) return null;
    return url.toString();
  } catch {
    return null;
  }
}

async function fetchViaApi(
  id: string,
  token: string
): Promise<SpotifyPlaylist> {
  const fields =
    'name,description,tracks.total,tracks.items(track(name,type,artists(name))),tracks.next';
  const api = spotifyBase('SPOTIFY_API_URL', 'https://api.spotify.com');
  const first = `${api}/v1/playlists/${id}?limit=100&fields=${encodeURIComponent(fields)}`;
  const res = await fetch(first, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = (await res.json()) as any;
  if (!res.ok) {
    throw new Error(data?.error?.message || `Spotify API ${res.status}`);
  }
  const tracks = cleanTracks(data.tracks?.items || []);
  let next: string | null = spotifyApiUrl(data.tracks?.next);
  while (next && tracks.length < TRACK_LIMIT) {
    const pageRes = await fetch(next, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const page = (await pageRes.json()) as any;
    if (!pageRes.ok) break;
    tracks.push(...cleanTracks(page.items || []));
    next = spotifyApiUrl(page.next);
  }
  return {
    name: data.name || 'Spotify playlist',
    description: typeof data.description === 'string' ? data.description : '',
    tracks: tracks.slice(0, TRACK_LIMIT),
    truncated: tracks.length > TRACK_LIMIT,
  };
}

async function fetchViaEmbed(id: string): Promise<SpotifyPlaylist> {
  const embed = spotifyBase('SPOTIFY_EMBED_URL', 'https://open.spotify.com');
  const res = await fetch(`${embed}/embed/playlist/${id}`, {
    headers: { 'user-agent': 'Mozilla/5.0' },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Spotify embed returned ${res.status}`);
  const html = await res.text();
  const match = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
  );
  if (!match) throw new Error('Spotify playlist data was not found');
  const data = JSON.parse(match[1]) as any;
  const entity = data?.props?.pageProps?.state?.data?.entity;
  if (!entity) throw new Error('Spotify playlist not found or is private');
  const tracks: SpotifyTrack[] = (entity.trackList || [])
    .map((track: any) => ({
      title: String(track.title || '').trim(),
      artist: String(track.subtitle || '')
        .replace(/\u00a0/g, ' ')
        .trim(),
    }))
    .filter((track: SpotifyTrack) => track.title);
  return {
    name: entity.name || entity.title || 'Spotify playlist',
    description: '',
    tracks: tracks.slice(0, EMBED_TRACK_LIMIT),
    truncated: tracks.length > EMBED_TRACK_LIMIT,
  };
}

export async function fetchSpotifyPlaylist(
  input: string
): Promise<SpotifyPlaylist> {
  const id = parseSpotifyPlaylistId(input);
  if (!id) throw new Error('Invalid Spotify playlist link or ID');
  const token = await clientCredentialsToken();
  if (token) return fetchViaApi(id, token);
  return fetchViaEmbed(id);
}
