import Link from "next/link";
import DownloadButton from "../../components/DownloadButton";
import SaveToDeviceButton from "../../components/SaveToDeviceButton";
import { getCatalogSong } from "../../../lib/apple-music";
import { requirePageUser } from "../../../lib/auth";
import type { SongDetail } from "../../../lib/types";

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

  const year = song.releaseDate ? song.releaseDate.slice(0, 4) : "";

  return (
    <>
      <Link href="/" className="text-sm text-lemon hover:underline">
        ← Home
      </Link>
      <section className="mt-4 flex flex-wrap items-end gap-6 rounded-3xl border border-paper/10 bg-gradient-to-b from-blue-deep/80 via-ink/80 to-ink p-5 md:p-8">
        <div className="size-44 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-blue-deep to-ink shadow-2xl shadow-black/50 md:size-56">
          {song.artwork ? (
            <img
              src={song.artwork}
              alt=""
              className="size-full object-cover"
            />
          ) : null}
        </div>
        <div className="min-w-0 flex-1 md:min-w-[260px]">
          <p className="mb-2 text-[0.7rem] font-semibold tracking-[0.2em] text-paper/60 uppercase">
            Song
          </p>
          <h1 className="mb-2 font-display text-[clamp(2rem,5vw,3.4rem)] leading-[0.98] font-extrabold tracking-[-0.03em]">
            {song.title}
          </h1>
          <p className="mb-1 text-base text-paper/80">{song.artist}</p>
          <p className="mb-4 text-sm text-paper/55">
            {song.albumId ? (
              <Link
                href={`/albums/${encodeURIComponent(song.albumId)}`}
                className="hover:text-paper hover:underline"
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
            />
            <SaveToDeviceButton title={song.title} artist={song.artist} />
          </div>
        </div>
      </section>
    </>
  );
}
