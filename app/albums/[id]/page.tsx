import Link from "next/link";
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
import { getCatalogAlbum } from "../../../lib/apple-music";
import { requirePageUser } from "../../../lib/auth";
import type { AlbumDetail } from "../../../lib/types";

export const dynamic = "force-dynamic";

function formatDuration(ms: number): string {
  if (!ms) return "";
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePageUser();
  const { id } = await params;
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

  const year = album.releaseDate ? album.releaseDate.slice(0, 4) : "";

  return (
    <>
      <Link href="/" className="text-sm text-lemon hover:underline">
        ← Home
      </Link>
      <section className="mt-4 flex flex-wrap items-end gap-6 rounded-3xl border border-paper/10 bg-gradient-to-b from-blue-deep/80 via-ink/80 to-ink p-5 md:p-8">
        <div className="size-44 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-blue-deep to-ink shadow-2xl shadow-black/50 md:size-56">
          {album.artwork ? (
            <img
              src={album.artwork}
              alt=""
              className="size-full object-cover"
            />
          ) : null}
        </div>
        <div className="min-w-0 flex-1 md:min-w-[260px]">
          <p className="mb-2 text-[0.7rem] font-semibold tracking-[0.2em] text-paper/60 uppercase">
            Album
          </p>
          <h1 className="mb-2 font-display text-[clamp(2rem,5vw,3.4rem)] leading-[0.98] font-extrabold tracking-[-0.03em]">
            {album.title}
          </h1>
          <p className="mb-1 text-base text-paper/80">{album.artist}</p>
          <p className="mb-4 text-sm text-paper/55">
            {[year, album.genre, `${album.trackCount} tracks`]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <DownloadButton
              url={album.url}
              title={album.title}
              artist={album.artist}
              kind="album"
            />
          </div>
        </div>
      </section>

      <section className="mt-8">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className="font-display text-2xl font-extrabold tracking-tight">
            Tracks
          </h2>
          <span className="text-xs text-paper/50">
            {album.tracks.length} songs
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
                  <TableHead className="h-10 w-28 px-4 text-right text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {album.tracks.map((t, index) => (
                  <TableRow
                    key={t.id}
                    className="group border-paper/[0.06] hover:bg-paper/[0.05]"
                  >
                    <TableCell className="w-12 px-4 py-2.5 text-right text-sm tabular-nums text-paper/40 transition group-hover:text-lemon">
                      {t.trackNumber || index + 1}
                    </TableCell>
                    <TableCell className="px-2 py-2.5">
                      <Link
                        href={`/songs/${encodeURIComponent(t.id)}`}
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
                          <strong className="truncate text-sm font-semibold">
                            {t.title}
                          </strong>
                          <small className="truncate text-xs text-paper/55">
                            {t.artist}
                            {t.durationMs
                              ? ` · ${formatDuration(t.durationMs)}`
                              : ""}
                          </small>
                        </div>
                      </Link>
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
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </>
  );
}
