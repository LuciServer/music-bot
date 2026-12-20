import fs from "node:fs";
import path from "node:path";
import { cacheDelete, invalidateCache, withCache } from "./cache.js";
import { notify } from "./downloader.js";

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

export class AppleAuthError extends Error {}

export function mediaUserTokenFromCookies(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    throw new AppleAuthError(`Cookies file not found at ${file}`);
  }
  for (let line of text.split(/\r?\n/)) {
    if (line.startsWith("#HttpOnly_")) line = line.slice("#HttpOnly_".length);
    else if (!line || line.startsWith("#")) continue;
    const parts = line.split("\t");
    if (parts.length < 7) continue;
    const [domain, , , , , name, value] = parts;
    if (
      name === "media-user-token" &&
      domain.replace(/^\./, "").toLowerCase() === "music.apple.com" &&
      value
    ) {
      return value;
    }
  }
  throw new AppleAuthError("media-user-token cookie missing from cookies.txt");
}

export function jwtExpired(token) {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
    );
    return (
      typeof payload.exp === "number" &&
      payload.exp * 1000 < Date.now() + 60_000
    );
  } catch {
    return false;
  }
}

async function fetchDeveloperToken() {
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

let cached = null;
let cachedMtime = 0;
let notifiedToken = null;

async function loadCredentials() {
  let mtime = 0;
  try {
    mtime = fs.statSync(COOKIES_PATH).mtimeMs;
  } catch {
    // No cookies file; fall back to the cached auth file.
  }
  if (cached && cachedMtime === mtime && !jwtExpired(cached.developer_token)) {
    return cached;
  }

  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(AUTH_PATH, "utf8"));
  } catch {
    // First run or unreadable cache.
  }

  let mediaUserToken;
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

  const fresh = {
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

async function amp(pathname, { method = "GET", params, body } = {}) {
  const creds = await loadCredentials();
  const url = new URL(pathname, `${AMP_ORIGIN}/`);
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  }
  const headers = {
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
  let data;
  try {
    data = text ? JSON.parse(text) : {};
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

function artworkUrl(attributes, size = 300) {
  const url = attributes?.artwork?.url;
  return url ? url.replace("{w}x{h}", `${size}x${size}`) : "";
}

function toSong(item) {
  const a = item.attributes || {};
  return {
    id: item.id,
    title: a.name || "Unknown",
    artist: a.artistName || "",
    album: a.albumName || "",
    artwork: artworkUrl(a),
    url: a.url || null,
  };
}

function toAlbum(item) {
  const a = item.attributes || {};
  return {
    id: item.id,
    title: a.name || "Unknown",
    artist: a.artistName || "",
    artwork: artworkUrl(a),
    url: a.url || null,
  };
}

export async function searchCatalog(term, { refresh = false } = {}) {
  const key = `search:${STOREFRONT}:${term.toLowerCase()}`;
  return withCache(
    key,
    CACHE_TTL_MS,
    async () => {
      const data = await amp(`/v1/catalog/${STOREFRONT}/search`, {
        params: { term, types: "songs,albums", limit: 10 },
      });
      const results = data.results || {};
      return {
        songs: (results.songs?.data || []).map(toSong),
        albums: (results.albums?.data || []).map(toAlbum),
      };
    },
    refresh,
  );
}

function libraryItem(item, kind) {
  const a = item.attributes || {};
  const rel = item.relationships?.catalog?.data?.[0];
  const catalogId = rel?.id || a.playParams?.catalogId || a.playParams?.id;
  const url =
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

export async function getLibrary({ refresh = false } = {}) {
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
        playlists: (playlists.data || []).map((item) => {
          const a = item.attributes || {};
          return {
            id: item.id,
            title: a.name || "Unknown",
            trackCount: a.trackCount ?? null,
            artwork: artworkUrl(a),
          };
        }),
        songs: (songs.data || []).map((item) => libraryItem(item, "song")),
        albums: (albums.data || []).map((item) => libraryItem(item, "album")),
      };
    },
    refresh,
  );
}

export async function getLibraryPlaylist(id, { refresh = false } = {}) {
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
      const item = data.data?.[0];
      if (!item) throw new Error("Playlist not found");
      const a = item.attributes || {};
      const description =
        typeof a.description === "string"
          ? a.description
          : a.description?.standard || "";
      const tracks = (item.relationships?.tracks?.data || []).map((track) => {
        const ta = track.attributes || {};
        const rel = track.relationships?.catalog?.data?.[0];
        const catalogId = rel?.id || ta.playParams?.catalogId || ta.playParams?.id;
        const url =
          rel?.attributes?.url ||
          (catalogId ? `${WEB_ORIGIN}/${STOREFRONT}/song/${catalogId}` : null);
        return {
          id: track.id,
          title: ta.name || "Unknown",
          artist: ta.artistName || "",
          artwork: artworkUrl(ta),
          url,
        };
      });
      return {
        id: item.id,
        title: a.name || "Playlist",
        description,
        tracks,
      };
    },
    refresh,
  );
}

export async function createPlaylist(name, description = "") {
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

export async function addTrackToPlaylist(playlistId, songId) {
  return addTracksToPlaylist(playlistId, [songId]);
}

export async function addTracksToPlaylist(playlistId, songIds) {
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

export async function deletePlaylist(id) {
  const data = await amp(`/v1/me/library/playlists/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  invalidateCache("library");
  cacheDelete(`playlist:${id}`);
  return data;
}

function normalizeMatch(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export async function matchCatalogSong(title, artist) {
  const results = await searchCatalog(`${title} ${artist}`.trim());
  const wantTitle = normalizeMatch(title);
  const wantArtist = normalizeMatch(artist);
  let best = null;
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
