import fs from "node:fs";
import path from "node:path";
import {
  AppleAuthError,
  jwtExpired,
  mediaUserTokenFromCookies,
} from "./apple-auth";
import { cacheDelete, invalidateCache, withCache } from "./cache";
import { notify } from "./downloader";
import type {
  AlbumDetail,
  AlbumTrack,
  LibraryData,
  MediaItem,
  PlaylistDetail,
  PlaylistTrack,
  SearchResults,
  SongDetail,
} from "./types";

type Raw = Record<string, any>;

interface Credentials {
  media_user_token: string;
  developer_token: string;
  updated_at: string;
}

const CONFIG_DIR = process.env.MUSIC_CONFIG_DIR || path.join(process.cwd(), "config");
const COOKIES_PATH =
  process.env.APPLE_COOKIES_PATH || path.join(CONFIG_DIR, "cookies.txt");
const AUTH_PATH =
  process.env.APPLE_AUTH_PATH || path.join(CONFIG_DIR, "apple-auth.json");
const STOREFRONT = (process.env.APPLE_STOREFRONT || "us").toLowerCase();
const CACHE_TTL_MS = Number(process.env.APPLE_CACHE_TTL_MS || 5 * 60_000);

const WEB_ORIGIN = "https://music.apple.com";
const AMP_ORIGIN = "https://amp-api.music.apple.com";
const JS_URI = /\/((?:assets\/)?index[~-][^/"\s]+\.js)/;
const TOKEN = /"(eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)"/;

async function fetchDeveloperToken(): Promise<string> {
  const home = await fetch(WEB_ORIGIN, {
    headers: { "user-agent": "Mozilla/5.0" },
  });
  if (!home.ok) {
    throw new AppleAuthError(`music.apple.com returned ${home.status}`);
  }
  const match = (await home.text()).match(JS_URI);
  if (!match) {
    throw new AppleAuthError("Apple Music web-player script was not found");
  }
  const scriptUrl = new URL(match[1], `${WEB_ORIGIN}/`).toString();
  const script = await (await fetch(scriptUrl)).text();
  const token = script.match(TOKEN);
  if (!token) {
    throw new AppleAuthError("Apple Music developer token was not found");
  }
  return token[1];
}

let cached: Credentials | null = null;
let cachedMtime = 0;
let notifiedToken: string | null = null;

async function loadCredentials(): Promise<Credentials> {
  let mtime = 0;
  try {
    mtime = fs.statSync(COOKIES_PATH).mtimeMs;
  } catch {
    // No cookies file; fall back to the cached auth file.
  }
  if (cached && cachedMtime === mtime && !jwtExpired(cached.developer_token)) {
    return cached;
  }

  let saved: Partial<Credentials> = {};
  try {
    saved = JSON.parse(fs.readFileSync(AUTH_PATH, "utf8")) as Partial<Credentials>;
  } catch {
    // First run or unreadable cache.
  }

  let mediaUserToken: string;
  if (mtime) {
    mediaUserToken = mediaUserTokenFromCookies(COOKIES_PATH);
  } else if (saved.media_user_token) {
    mediaUserToken = saved.media_user_token;
  } else {
    throw new AppleAuthError(
      `No cookies file at ${COOKIES_PATH} and no cached token in ${AUTH_PATH}`,
    );
  }

  let developerToken = saved.developer_token;
  if (!developerToken || jwtExpired(developerToken)) {
    developerToken = await fetchDeveloperToken();
  }

  const fresh: Credentials = {
    media_user_token: mediaUserToken,
    developer_token: developerToken,
    updated_at: new Date().toISOString(),
  };
  if (
    fresh.media_user_token !== saved.media_user_token ||
    fresh.developer_token !== saved.developer_token
  ) {
    fs.mkdirSync(path.dirname(AUTH_PATH), { recursive: true });
    fs.writeFileSync(AUTH_PATH, JSON.stringify(fresh, null, 2), { mode: 0o600 });
    fs.chmodSync(AUTH_PATH, 0o600);
  }
  cached = fresh;
  cachedMtime = mtime;
  return fresh;
}

interface AmpOptions {
  method?: string;
  params?: Record<string, string | number | undefined | null>;
  body?: unknown;
}

async function amp(
  pathname: string,
  { method = "GET", params, body }: AmpOptions = {},
): Promise<Raw> {
  const creds = await loadCredentials();
  const url = new URL(pathname, `${AMP_ORIGIN}/`);
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  }
  const headers: Record<string, string> = {
    authorization: `Bearer ${creds.developer_token}`,
    origin: WEB_ORIGIN,
    referer: `${WEB_ORIGIN}/`,
    cookie: `media-user-token=${creds.media_user_token}`,
    accept: "application/json",
    "user-agent": "Mozilla/5.0",
  };
  if (body !== undefined) headers["content-type"] = "application/json";

  const res = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const text = await res.text();
  let data: Raw;
  try {
    data = text ? (JSON.parse(text) as Raw) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok || data?.errors) {
    if (res.status === 401 || res.status === 403) {
      if (creds.media_user_token !== notifiedToken) {
        notifiedToken = creds.media_user_token;
        await notify(
          `Apple Music session expired (amp-api HTTP ${res.status}). ` +
            "Re-export cookies.txt to config/cookies.txt.",
        );
      }
      throw new AppleAuthError(
        `Apple Music rejected the session (${res.status}). Re-export cookies.txt.`,
      );
    }
    const detail =
      data?.errors?.[0]?.detail || data?.errors?.[0]?.title || res.statusText;
    throw new Error(`Apple Music API ${res.status}: ${detail}`);
  }
  return data;
}

function artworkUrl(attributes: Raw, size = 300): string {
  const url: string | undefined = attributes?.artwork?.url;
  return url ? url.replace("{w}x{h}", `${size}x${size}`) : "";
}

function toSong(item: Raw): MediaItem {
  const a: Raw = item.attributes || {};
  return {
    id: item.id,
    title: a.name || "Unknown",
    artist: a.artistName || "",
    album: a.albumName || "",
    artwork: artworkUrl(a),
    url: a.url || null,
  };
}

function toAlbum(item: Raw): MediaItem {
  const a: Raw = item.attributes || {};
  return {
    id: item.id,
    title: a.name || "Unknown",
    artist: a.artistName || "",
    artwork: artworkUrl(a),
    url: a.url || null,
  };
}

export async function searchCatalog(
  term: string,
  { refresh = false }: { refresh?: boolean } = {},
): Promise<SearchResults> {
  const key = `search:${STOREFRONT}:${term.toLowerCase()}`;
  return withCache(
    key,
    CACHE_TTL_MS,
    async () => {
      const data = await amp(`/v1/catalog/${STOREFRONT}/search`, {
        params: { term, types: "songs,albums", limit: 10 },
      });
      const results: Raw = data.results || {};
      return {
        songs: (results.songs?.data || []).map(toSong),
        albums: (results.albums?.data || []).map(toAlbum),
      };
    },
    refresh,
  );
}

function libraryItem(item: Raw, kind: "song" | "album"): MediaItem {
  const a: Raw = item.attributes || {};
  const rel: Raw | undefined = item.relationships?.catalog?.data?.[0];
  const catalogId: string | undefined =
    rel?.id || a.playParams?.catalogId || a.playParams?.id;
  const url: string | null =
    rel?.attributes?.url ||
    (catalogId ? `${WEB_ORIGIN}/${STOREFRONT}/${kind}/${catalogId}` : null);
  return {
    id: item.id,
    title: a.name || "Unknown",
    artist: a.artistName || a.curatorName || "",
    artwork: artworkUrl(a),
    url,
  };
}

export async function getLibrary({
  refresh = false,
}: { refresh?: boolean } = {}): Promise<LibraryData> {
  return withCache(
    "library",
    CACHE_TTL_MS,
    async () => {
      const [playlists, songs, albums] = await Promise.all([
        amp("/v1/me/library/playlists", { params: { limit: 100 } }),
        amp("/v1/me/library/songs", { params: { limit: 100, include: "catalog" } }),
        amp("/v1/me/library/albums", { params: { limit: 100, include: "catalog" } }),
      ]);
      return {
        playlists: (playlists.data || []).map((item: Raw) => {
          const a: Raw = item.attributes || {};
          return {
            id: item.id,
            title: a.name || "Unknown",
            trackCount: a.trackCount ?? null,
            artwork: artworkUrl(a),
          };
        }),
        songs: (songs.data || []).map((item: Raw) => libraryItem(item, "song")),
        albums: (albums.data || []).map((item: Raw) => libraryItem(item, "album")),
      };
    },
    refresh,
  );
}

export async function getLibraryPlaylist(
  id: string,
  { refresh = false }: { refresh?: boolean } = {},
): Promise<PlaylistDetail> {
  return withCache(
    `playlist:${id}`,
    CACHE_TTL_MS,
    async () => {
      const data = await amp(`/v1/me/library/playlists/${encodeURIComponent(id)}`, {
        params: {
          include: "catalog,tracks",
          "limit[catalog]": 100,
          "limit[tracks]": 100,
          extend: "extendedAssetUrls",
        },
      });
      const item: Raw | undefined = data.data?.[0];
      if (!item) throw new Error("Playlist not found");
      const a: Raw = item.attributes || {};
      const description =
        typeof a.description === "string"
          ? a.description
          : a.description?.standard || "";
      const tracks: PlaylistTrack[] = (
        item.relationships?.tracks?.data || []
      ).map((track: Raw) => {
        const ta: Raw = track.attributes || {};
        const rel: Raw | undefined = track.relationships?.catalog?.data?.[0];
        const catalogId: string | undefined =
          rel?.id || ta.playParams?.catalogId || ta.playParams?.id;
        const url: string | null =
          rel?.attributes?.url ||
          (catalogId ? `${WEB_ORIGIN}/${STOREFRONT}/song/${catalogId}` : null);
        return {
          id: track.id,
          title: ta.name || "Unknown",
          artist: ta.artistName || "",
          artwork: artworkUrl(ta),
          url,
          catalogId: catalogId || null,
        };
      });
      return {
        id: item.id,
        title: a.name || "Playlist",
        description,
        artwork: artworkUrl(a),
        tracks,
      };
    },
    refresh,
  );
}

export async function getCatalogSong(id: string): Promise<SongDetail> {
  return withCache(`catalog-song:${id}`, CACHE_TTL_MS, async () => {
    const data = await amp(
      `/v1/catalog/${STOREFRONT}/songs/${encodeURIComponent(id)}`,
      { params: { include: "albums" } },
    );
    const item: Raw | undefined = data.data?.[0];
    if (!item) throw new Error("Song not found");
    const a: Raw = item.attributes || {};
    const albumRel: Raw | undefined = item.relationships?.albums?.data?.[0];
    return {
      id: item.id,
      title: a.name || "Unknown",
      artist: a.artistName || "",
      album: a.albumName || albumRel?.attributes?.name || "",
      albumId: albumRel?.id || null,
      artwork: artworkUrl(a, 600),
      url: a.url || null,
      genre: (a.genreNames || [])[0] || "",
      releaseDate: a.releaseDate || "",
      durationMs: Number(a.durationInMillis || 0),
    };
  });
}

export async function getCatalogAlbum(id: string): Promise<AlbumDetail> {
  return withCache(`catalog-album:${id}`, CACHE_TTL_MS, async () => {
    const data = await amp(
      `/v1/catalog/${STOREFRONT}/albums/${encodeURIComponent(id)}`,
      { params: { include: "tracks", "limit[tracks]": 100 } },
    );
    const item: Raw | undefined = data.data?.[0];
    if (!item) throw new Error("Album not found");
    const a: Raw = item.attributes || {};
    const tracks: AlbumTrack[] = (item.relationships?.tracks?.data || []).map(
      (track: Raw) => {
        const ta: Raw = track.attributes || {};
        return {
          id: track.id,
          title: ta.name || "Unknown",
          artist: ta.artistName || "",
          artwork: artworkUrl(ta, 300),
          url: ta.url || null,
          durationMs: Number(ta.durationInMillis || 0),
          trackNumber: Number(ta.trackNumber || 0),
        };
      },
    );
    return {
      id: item.id,
      title: a.name || "Album",
      artist: a.artistName || "",
      artwork: artworkUrl(a, 600),
      url: a.url || null,
      releaseDate: a.releaseDate || "",
      genre: (a.genreNames || [])[0] || "",
      trackCount: tracks.length,
      tracks,
    };
  });
}

export async function createPlaylist(
  name: string,
  description = "",
): Promise<Raw> {
  const data = await amp("/v1/me/library/playlists", {
    method: "POST",
    body: {
      attributes: { name, description },
      relationships: { tracks: { data: [] } },
    },
  });
  invalidateCache("library");
  return data;
}

export async function addTrackToPlaylist(
  playlistId: string,
  songId: string,
): Promise<Raw> {
  return addTracksToPlaylist(playlistId, [songId]);
}

export async function addTracksToPlaylist(
  playlistId: string,
  songIds: string[],
): Promise<Raw> {
  if (!songIds.length) return { data: [] };
  const data = await amp(
    `/v1/me/library/playlists/${encodeURIComponent(playlistId)}/tracks`,
    {
      method: "POST",
      body: { data: songIds.map((id) => ({ id, type: "songs" })) },
    },
  );
  invalidateCache("library");
  cacheDelete(`playlist:${playlistId}`);
  return data;
}

export async function deletePlaylist(id: string): Promise<Raw> {
  const data = await amp(`/v1/me/library/playlists/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  invalidateCache("library");
  cacheDelete(`playlist:${id}`);
  return data;
}

function normalizeMatch(text: string): string {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export async function matchCatalogSong(
  title: string,
  artist: string,
): Promise<MediaItem | null> {
  const results = await searchCatalog(`${title} ${artist}`.trim());
  const wantTitle = normalizeMatch(title);
  const wantArtist = normalizeMatch(artist);
  let best: MediaItem | null = null;
  let bestScore = -1;
  for (const song of results.songs || []) {
    const gotTitle = normalizeMatch(song.title);
    const gotArtist = normalizeMatch(song.artist);
    let score = 0;
    let titleMatch = false;
    if (wantTitle && gotTitle === wantTitle) {
      score = 3;
      titleMatch = true;
    } else if (
      wantTitle &&
      gotTitle &&
      (gotTitle.includes(wantTitle) || wantTitle.includes(gotTitle))
    ) {
      score = 1;
      titleMatch = true;
    }
    if (!titleMatch) continue;
    if (
      wantArtist &&
      gotArtist &&
      (gotArtist.includes(wantArtist) || wantArtist.includes(gotArtist))
    ) {
      score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = song;
    }
  }
  return best;
}
