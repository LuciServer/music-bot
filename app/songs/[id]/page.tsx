import Link from "next/link";
import AlbumShelf from "../../components/AlbumShelf";
import DownloadButton from "../../components/DownloadButton";
import SaveToDeviceButton from "../../components/SaveToDeviceButton";
import {
  getArtistAlbums,
  getCatalogAlbum,
  getCatalogSong,
  getLibraryPlaylist,
} from "../../../lib/apple-music";
import { requirePageUser } from "../../../lib/auth";
import { canAccessPlaylist } from "../../../lib/ownership";
import type { AlbumDetail, MediaItem, SongDetail } from "../../../lib/types";

export const dynamic = "force-dynamic";

function formatDuration(ms: number): string {
  if (!ms) return "";
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser();
  const { id } = await params;
  const query = await searchParams;
  const rawFrom = query.from;
  const from = Array.isArray(rawFrom) ? rawFrom[0] : rawFrom;
  let song: SongDetail | null = null;
  let error = "";
  try {
    song = await getCatalogSong(id);
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }

  if (!song) {
    return (
      <>
        <Link href="/" className="text-sm text-lemon hover:underline">
          ← Home
        </Link>
        <h1 className="mt-4 font-display text-3xl font-extrabold">Song</h1>
        <p className="mt-4 max-w-3xl rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3.5 text-sm break-words">
          {error || "Song not found"}
        </p>
      </>
    );
  }

  let album: AlbumDetail | null = null;
  let moreAlbums: MediaItem[] = [];
  try {
    [album, moreAlbums] = await Promise.all([
      song.albumId
        ? getCatalogAlbum(song.albumId).catch(() => null)
        : Promise.resolve(null),
      song.artistId
        ? getArtistAlbums(song.artistId, 12).catch(() => [])
        : Promise.resolve([]),
    ]);
  } catch {
    // Related content is optional.
  }
  let fromPlaylistTitle: string | null = null;
  if (from && (await canAccessPlaylist(user, from))) {
    const list = await getLibraryPlaylist(from).catch(() => null);
    fromPlaylistTitle = list?.title || null;
  }
  const fromQuery = from ? `&from=${encodeURIComponent(from)}` : "";

  const year = song.releaseDate ? song.releaseDate.slice(0, 4) : "";
  const albumTracks = album?.tracks || [];
  const details: [string, string][] = [
    ["Album", song.album],
    ["Artist", song.artist],
    song.composer ? ["Composers", song.composer] : null,
    song.genre ? ["Genre", song.genre] : null,
    song.releaseDate ? ["Released", song.releaseDate] : null,
    ["Duration", formatDuration(song.durationMs)],
    [
      "Track",
      `${song.trackNumber}${song.discNumber > 1 ? ` · Disc ${song.discNumber}` : ""}`,
    ],
    song.isrc ? ["ISRC", song.isrc] : null,
    ["Lyrics", song.hasLyrics ? "Available" : "Not available"],
  ].filter((entry): entry is [string, string] => Boolean(entry));

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-0 h-[420px] w-full rounded-[50%] bg-cover bg-center opacity-25 blur-3xl"
        style={{
          backgroundImage: song.artwork ? `url("${song.artwork}")` : undefined,
        }}
      />
      <div className="relative">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-2 text-sm text-paper/45"
        >
          <Link href="/" className="hover:text-paper">
            Home
          </Link>
          <span>/</span>
          {fromPlaylistTitle && from ? (
            <>
              <Link href="/playlists" className="hover:text-paper">
                Playlists
              </Link>
              <span>/</span>
              <Link
                href={`/playlists/${encodeURIComponent(from)}`}
                className="text-lemon hover:underline"
              >
                {fromPlaylistTitle}
              </Link>
              <span>/</span>
              <span className="max-w-[240px] truncate text-paper/70">
                {song.title}
              </span>
            </>
          ) : (
            <span className="max-w-[280px] truncate text-paper/70">
              {song.title}
            </span>
          )}
        </nav>

        <section className="mt-4 flex flex-wrap items-end gap-6 md:gap-8">
          <div className="size-48 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-blue-deep to-ink shadow-2xl shadow-black/60 sm:size-56 md:size-64">
            {song.artwork ? (
              <img
                src={song.artwork}
                alt=""
                className="size-full object-cover"
              />
            ) : null}
          </div>
          <div className="min-w-0 flex-1 md:min-w-[280px]">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[0.7rem] font-semibold tracking-[0.16em] uppercase">
              <span className="rounded-full border border-paper/15 px-2.5 py-1 text-paper/60">
                Song
              </span>
              <span
                className={`rounded-full px-2.5 py-1 ${
                  song.explicit
                    ? "bg-lemon/15 text-lemon"
                    : "bg-paper/10 text-paper/60"
                }`}
              >
                {song.explicit ? "Explicit" : "Clean"}
              </span>
              {song.appleDigitalMaster ? (
                <span className="rounded-full bg-paper/10 px-2.5 py-1 text-paper/60">
                  Apple Digital Master
                </span>
              ) : null}
              {song.masteredForItunes ? (
                <span className="rounded-full bg-paper/10 px-2.5 py-1 text-paper/60">
                  Mastered for iTunes
                </span>
              ) : null}
              {song.hasLyrics ? (
                <span className="rounded-full bg-paper/10 px-2.5 py-1 text-paper/60">
                  Lyrics
                </span>
              ) : null}
            </div>
            <h1 className="mb-2 font-display text-[clamp(2.2rem,5.5vw,4rem)] leading-[0.95] font-extrabold tracking-[-0.03em]">
              {song.title}
            </h1>
            <p className="mb-2 text-lg text-paper/80">{song.artist}</p>
            <p className="mb-5 text-sm text-paper/55">
              {song.albumId ? (
                <Link
                  href={`/albums/${encodeURIComponent(song.albumId)}?track=${encodeURIComponent(song.id)}${fromQuery}`}
                  className="text-paper/75 hover:text-paper hover:underline"
                >
                  {song.album}
                </Link>
              ) : (
                song.album
              )}
              {[year, song.genre, formatDuration(song.durationMs)]
                .filter(Boolean)
                .map((meta) => ` · ${meta}`)
                .join("")}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <DownloadButton
                url={song.url}
                title={song.title}
                artist={song.artist}
                kind="song"
                showLabel
              />
              <SaveToDeviceButton
                title={song.title}
                artist={song.artist}
                showLabel
              />
            </div>
          </div>
        </section>

        <div
          className={`mt-10 grid gap-6 ${
            album ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]" : "max-w-2xl"
          }`}
        >
          {album ? (
            <section className="rounded-2xl border border-paper/10 bg-ink/60 p-5">
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 className="font-display text-xl font-extrabold">
                  From the album
                </h2>
                <Link
                  href={`/albums/${encodeURIComponent(album.id)}?track=${encodeURIComponent(song.id)}${fromQuery}`}
                  className="text-sm text-lemon hover:underline"
                >
                  View album →
                </Link>
              </div>
              <div className="flex items-center gap-4">
                <div className="size-20 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-blue-deep to-ink shadow-lg">
                  {album.artwork ? (
                    <img
                      src={album.artwork}
                      alt=""
                      className="size-full object-cover"
                    />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/albums/${encodeURIComponent(album.id)}?track=${encodeURIComponent(song.id)}${fromQuery}`}
                    className="block truncate font-display text-lg font-bold hover:underline"
                  >
                    {album.title}
                  </Link>
                  <p className="truncate text-sm text-paper/60">
                    {album.artist} · {album.tracks.length} tracks
                    {album.releaseDate ? ` · ${album.releaseDate.slice(0, 4)}` : ""}
                  </p>
                </div>
              </div>
              {albumTracks.length > 0 ? (
                <ul className="mt-4 grid max-h-[360px] list-none gap-1 overflow-y-auto border-t border-paper/10 p-0 pt-3">
                  {albumTracks.map((track) => {
                    const current = track.id === song.id;
                    return (
                      <li key={track.id}>
                        <Link
                          href={`/albums/${encodeURIComponent(album.id)}?track=${encodeURIComponent(track.id)}${fromQuery}`}
                          aria-current={current ? "page" : undefined}
                          className={`flex items-center gap-3 rounded-xl px-2 py-1.5 transition ${
                            current
                              ? "bg-lemon/10 text-paper ring-1 ring-lemon/40"
                              : "text-paper/75 hover:bg-paper/[0.05] hover:text-paper"
                          }`}
                        >
                          <span
                            className={`w-5 shrink-0 text-right text-xs tabular-nums ${
                              current ? "text-lemon" : "text-paper/35"
                            }`}
                          >
                            {track.trackNumber}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">
                            {track.title}
                          </span>
                          {current ? (
                            <span className="shrink-0 rounded-full bg-lemon/15 px-2 py-0.5 text-[0.6rem] font-semibold tracking-wider text-lemon uppercase">
                              Viewing
                            </span>
                          ) : null}
                          <span className="shrink-0 text-xs tabular-nums text-paper/40">
                            {formatDuration(track.durationMs)}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </section>
          ) : null}

          <section className="rounded-2xl border border-paper/10 bg-ink/60 p-5">
            <h2 className="mb-4 font-display text-xl font-extrabold">
              Details
            </h2>
            <dl className="grid gap-2.5 text-sm">
              {details.map(([label, value]) => (
                <div
                  key={label}
                  className="grid grid-cols-[92px_minmax(0,1fr)] gap-3"
                >
                  <dt className="text-paper/45">{label}</dt>
                  <dd className="truncate text-paper/80" title={value}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        <AlbumShelf
          albums={moreAlbums}
          excludeId={song.albumId}
          title={
            song.primaryArtist
              ? `More from ${song.primaryArtist}`
              : "More albums"
          }
        />
      </div>
    </div>
  );
}
