import { Fragment } from "react";
import Link from "next/link";
import AlbumShelf from "../../components/AlbumShelf";
import DownloadButton from "../../components/DownloadButton";
import SaveToDeviceButton from "../../components/SaveToDeviceButton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table";
import {
  getArtistAlbums,
  getCatalogAlbum,
  getLibraryPlaylist,
} from "../../../lib/apple-music";
import { requirePageUser } from "../../../lib/auth";
import { canAccessPlaylist } from "../../../lib/ownership";
import type { AlbumDetail, MediaItem } from "../../../lib/types";

export const dynamic = "force-dynamic";

function formatDuration(ms: number): string {
  if (!ms) return "";
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function formatTotal(ms: number): string {
  if (!ms) return "";
  const minutes = Math.round(ms / 60000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours} hr ${rest} min` : `${rest} min`;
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
  const rawTrack = query.track;
  const trackId = Array.isArray(rawTrack) ? rawTrack[0] : rawTrack;
  const rawFrom = query.from;
  const from = Array.isArray(rawFrom) ? rawFrom[0] : rawFrom;

  let album: AlbumDetail | null = null;
  let error = "";
  try {
    album = await getCatalogAlbum(id);
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }

  if (!album) {
    return (
      <>
        <Link href="/" className="text-sm text-lemon hover:underline">
          ← Home
        </Link>
        <h1 className="mt-4 font-display text-3xl font-extrabold">Album</h1>
        <p className="mt-4 max-w-3xl rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3.5 text-sm break-words">
          {error || "Album not found"}
        </p>
      </>
    );
  }

  let moreAlbums: MediaItem[] = [];
  if (album.artistId) {
    moreAlbums = await getArtistAlbums(album.artistId, 12).catch(() => []);
  }
  let fromPlaylistTitle: string | null = null;
  if (from && (await canAccessPlaylist(user, from))) {
    const list = await getLibraryPlaylist(from).catch(() => null);
    fromPlaylistTitle = list?.title || null;
  }

  const year = album.releaseDate ? album.releaseDate.slice(0, 4) : "";
  const kindLabel = album.isSingle
    ? "Single"
    : album.tracks.length > 0 && album.tracks.length <= 6
      ? "EP"
      : "Album";
  const multiDisc = album.tracks.some((track) => track.discNumber > 1);
  const fromQuery = from ? `&from=${encodeURIComponent(from)}` : "";
  const details: [string, string][] = [
    album.recordLabel ? ["Label", album.recordLabel] : null,
    album.copyright ? ["Copyright", album.copyright] : null,
    album.upc ? ["UPC", album.upc] : null,
    album.releaseDate ? ["Released", album.releaseDate] : null,
    album.genre ? ["Genre", album.genre] : null,
    ["Duration", formatTotal(album.totalDurationMs)],
  ].filter((entry): entry is [string, string] => Boolean(entry));

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-0 h-[460px] w-full rounded-[50%] bg-cover bg-center opacity-25 blur-3xl"
        style={{
          backgroundImage: album.artwork ? `url("${album.artwork}")` : undefined,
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
                {album.title}
              </span>
            </>
          ) : (
            <span className="max-w-[280px] truncate text-paper/70">
              {album.title}
            </span>
          )}
        </nav>

        <section className="mt-4 flex flex-wrap items-end gap-6 md:gap-8">
          <div className="size-48 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-blue-deep to-ink shadow-2xl shadow-black/60 sm:size-56 md:size-64">
            {album.artwork ? (
              <img
                src={album.artwork}
                alt=""
                className="size-full object-cover"
              />
            ) : null}
          </div>
          <div className="min-w-0 flex-1 md:min-w-[280px]">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[0.7rem] font-semibold tracking-[0.16em] uppercase">
              <span className="rounded-full border border-paper/15 px-2.5 py-1 text-paper/60">
                {kindLabel}
              </span>
              <span
                className={`rounded-full px-2.5 py-1 ${
                  album.explicit
                    ? "bg-lemon/15 text-lemon"
                    : "bg-paper/10 text-paper/60"
                }`}
              >
                {album.explicit ? "Explicit" : "Clean"}
              </span>
              {album.isCompilation ? (
                <span className="rounded-full bg-paper/10 px-2.5 py-1 text-paper/60">
                  Compilation
                </span>
              ) : null}
              {album.masteredForItunes ? (
                <span className="rounded-full bg-paper/10 px-2.5 py-1 text-paper/60">
                  Mastered for iTunes
                </span>
              ) : null}
            </div>
            <h1 className="mb-2 font-display text-[clamp(2.2rem,5.5vw,4rem)] leading-[0.95] font-extrabold tracking-[-0.03em]">
              {album.title}
            </h1>
            <p className="mb-2 text-lg text-paper/80">{album.artist}</p>
            <p className="mb-5 text-sm text-paper/55">
              {[
                year,
                album.genre,
                `${album.trackCount} tracks`,
                formatTotal(album.totalDurationMs),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <DownloadButton
                url={album.url}
                title={album.title}
                artist={album.artist}
                kind="album"
                showLabel
              />
            </div>
          </div>
        </section>

        {album.editorialNotes ? (
          <p className="mt-8 max-w-3xl rounded-2xl border border-paper/10 bg-ink/60 p-5 text-sm leading-relaxed whitespace-pre-line text-paper/75">
            {album.editorialNotes}
          </p>
        ) : null}

        <section className="mt-8">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 className="font-display text-2xl font-extrabold tracking-tight">
              Tracks
            </h2>
            <span className="text-xs text-paper/50">
              {album.tracks.length} songs · {formatTotal(album.totalDurationMs)}
            </span>
          </div>
          {album.tracks.length === 0 ? (
            <p className="text-paper/60">No tracks found.</p>
          ) : (
            <div className="max-w-3xl overflow-hidden rounded-2xl border border-paper/10 bg-ink/60">
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow className="border-paper/10 hover:bg-transparent">
                    <TableHead className="h-10 w-12 px-4 text-right text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase">
                      #
                    </TableHead>
                    <TableHead className="h-10 px-2 text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase">
                      Title
                    </TableHead>
                    <TableHead className="h-10 w-16 px-2 text-right text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase">
                      Time
                    </TableHead>
                    <TableHead className="h-10 w-28 px-4 text-right text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {album.tracks.map((t, index) => {
                    const current = Boolean(trackId && t.id === trackId);
                    return (
                      <Fragment key={t.id}>
                        {multiDisc &&
                        (index === 0 ||
                          album.tracks[index - 1].discNumber !==
                            t.discNumber) ? (
                          <TableRow className="border-paper/[0.06] hover:bg-transparent">
                            <TableCell
                              colSpan={4}
                              className="px-4 py-2 text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase"
                            >
                              Disc {t.discNumber}
                            </TableCell>
                          </TableRow>
                        ) : null}
                        <TableRow
                          aria-current={current ? "true" : undefined}
                          className={`group border-paper/[0.06] ${
                            current
                              ? "bg-lemon/10 ring-1 ring-inset ring-lemon/30 hover:bg-lemon/15"
                              : "hover:bg-paper/[0.05]"
                          }`}
                        >
                          <TableCell
                            className={`w-12 px-4 py-2.5 text-right text-sm tabular-nums transition ${
                              current
                                ? "text-lemon"
                                : "text-paper/40 group-hover:text-lemon"
                            }`}
                          >
                            {t.trackNumber || index + 1}
                          </TableCell>
                          <TableCell className="px-2 py-2.5">
                            <Link
                              href={`/albums/${encodeURIComponent(album.id)}?track=${encodeURIComponent(t.id)}${fromQuery}`}
                              className="flex min-w-0 items-center gap-3.5 hover:underline"
                            >
                              <div className="size-11 shrink-0 overflow-hidden rounded-md bg-gradient-to-br from-blue-deep to-ink">
                                {t.artwork ? (
                                  <img
                                    src={t.artwork}
                                    alt=""
                                    loading="lazy"
                                    className="size-full object-cover"
                                  />
                                ) : null}
                              </div>
                              <div className="grid min-w-0">
                                <span className="flex min-w-0 items-center gap-2">
                                  <strong className="truncate text-sm font-semibold">
                                    {t.title}
                                  </strong>
                                  {t.explicit ? (
                                    <span className="shrink-0 rounded bg-lemon/15 px-1 text-[0.6rem] font-bold text-lemon">
                                      E
                                    </span>
                                  ) : null}
                                  {current ? (
                                    <span className="shrink-0 rounded-full bg-lemon/20 px-2 py-0.5 text-[0.55rem] font-semibold tracking-wider text-lemon uppercase">
                                      Viewing
                                    </span>
                                  ) : null}
                                </span>
                                <small className="truncate text-xs text-paper/55">
                                  {t.artist}
                                  {t.composer && t.composer !== t.artist
                                    ? ` · ${t.composer}`
                                    : ""}
                                </small>
                              </div>
                            </Link>
                          </TableCell>
                          <TableCell className="w-16 px-2 py-2.5 text-right text-xs tabular-nums text-paper/45">
                            {formatDuration(t.durationMs)}
                          </TableCell>
                          <TableCell className="w-28 px-4 py-2.5 text-right">
                            <div className="flex items-center justify-end gap-1.5 opacity-75 transition group-hover:opacity-100">
                              <SaveToDeviceButton
                                title={t.title}
                                artist={t.artist}
                              />
                              <DownloadButton
                                url={t.url}
                                title={t.title}
                                artist={t.artist}
                                kind="song"
                              />
                            </div>
                          </TableCell>
                        </TableRow>
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </section>

        {details.length > 0 ? (
          <section className="mt-10 max-w-3xl rounded-2xl border border-paper/10 bg-ink/60 p-5">
            <h2 className="mb-4 font-display text-xl font-extrabold">
              Details
            </h2>
            <dl className="grid gap-2.5 text-sm sm:grid-cols-2">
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
        ) : null}

        <AlbumShelf
          albums={moreAlbums}
          excludeId={album.id}
          title={
            album.primaryArtist
              ? `More from ${album.primaryArtist}`
              : "More albums"
          }
        />
      </div>
    </div>
  );
}
