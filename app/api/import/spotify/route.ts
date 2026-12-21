import { NextRequest, NextResponse } from "next/server";
import { authorize } from "../../../../lib/auth";
import {
  addTracksToPlaylist,
  createPlaylist,
  matchCatalogSong,
} from "../../../../lib/apple-music";
import {
  assignPlaylistOwner,
  canManagePlaylist,
} from "../../../../lib/ownership";
import { fetchSpotifyPlaylist } from "../../../../lib/spotify";

const CONCURRENCY = 4;
const BATCH_SIZE = 50;

async function mapLimited<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let index = 0;
  async function run() {
    while (index < items.length) {
      const i = index++;
      out[i] = await worker(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return out;
}

export async function POST(request: NextRequest) {
  const { user, response } = await authorize(request);
  if (response) return response;
  try {
    const body = (await request.json()) as {
      url?: string;
      playlistId?: string;
    };
    let playlistId = String(body.playlistId || "").trim();
    if (playlistId && !(await canManagePlaylist(user, playlistId))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const spotify = await fetchSpotifyPlaylist(body.url || "");
    if (!spotify.tracks.length) {
      throw new Error("Spotify playlist has no tracks");
    }

    let created = false;
    if (!playlistId) {
      const createdData = await createPlaylist(
        spotify.name,
        spotify.description || "Imported from Spotify",
      );
      playlistId = createdData?.data?.[0]?.id;
      if (!playlistId) throw new Error("Could not create Apple Music playlist");
      await assignPlaylistOwner(playlistId, user.id, "spotify");
      created = true;
    }

    const unmatched: { title: string; artist: string; reason?: string }[] = [];
    const matched = await mapLimited(
      spotify.tracks,
      CONCURRENCY,
      async (track) => {
        try {
          const song = await matchCatalogSong(track.title, track.artist);
          if (song) return song.id;
        } catch (err) {
          unmatched.push({
            ...track,
            reason: err instanceof Error ? err.message : String(err),
          });
          return null;
        }
        unmatched.push(track);
        return null;
      },
    );

    const matchedCount = matched.filter(Boolean).length;
    const songIds = [...new Set(matched.filter((id): id is string => Boolean(id)))];
    for (let i = 0; i < songIds.length; i += BATCH_SIZE) {
      await addTracksToPlaylist(playlistId, songIds.slice(i, i + BATCH_SIZE));
    }

    return NextResponse.json({
      playlistId,
      created,
      name: spotify.name,
      total: spotify.tracks.length,
      matched: matchedCount,
      added: songIds.length,
      unmatched,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
