import Link from "next/link";
import type { MediaItem } from "../../lib/types";

export default function AlbumShelf({
  albums,
  excludeId,
  title,
}: {
  albums: MediaItem[];
  excludeId?: string | null;
  title: string;
}) {
  const items = albums
    .filter((album) => album.catalogId && album.catalogId !== excludeId)
    .slice(0, 10);
  if (!items.length) return null;
  return (
    <section className="mt-10">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="font-display text-2xl font-extrabold tracking-tight">
          {title}
        </h2>
        <span className="text-xs text-paper/50">{items.length} albums</span>
      </div>
      <ul className="grid list-none grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4 p-0">
        {items.map((album) => (
          <li key={album.id}>
            <Link
              href={`/albums/${encodeURIComponent(album.catalogId || album.id)}`}
              className="group block rounded-2xl bg-ink/50 p-3 text-paper no-underline transition hover:bg-ink"
            >
              <div className="relative mb-3 overflow-hidden rounded-xl bg-gradient-to-br from-blue-deep to-ink shadow-lg shadow-black/40">
                {album.artwork ? (
                  <img
                    src={album.artwork}
                    alt=""
                    loading="lazy"
                    className="block aspect-square w-full object-cover transition duration-300 group-hover:scale-[1.04]"
                  />
                ) : (
                  <div className="aspect-square w-full" aria-hidden="true" />
                )}
              </div>
              <strong className="block truncate text-sm font-semibold group-hover:underline">
                {album.title}
              </strong>
              <small className="block truncate text-xs text-paper/55">
                {album.artist}
              </small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
