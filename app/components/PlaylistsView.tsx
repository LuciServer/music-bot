"use client";

import Link from "next/link";
import type { LibraryPlaylist } from "../../lib/types";

export default function PlaylistsView({
  playlists,
}: {
  playlists: LibraryPlaylist[];
}) {
  if (playlists.length === 0) {
    return <p className="text-paper/60">No playlists.</p>;
  }

  return (
    <ul className="grid list-none grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-4 p-0">
      {playlists.map((p) => (
        <li key={p.id}>
          <Link
            href={`/playlists/${encodeURIComponent(p.id)}`}
            className="group block rounded-2xl bg-ink/50 p-3 text-paper no-underline transition hover:bg-ink"
          >
            <div className="relative mb-3 overflow-hidden rounded-xl bg-gradient-to-br from-blue-deep to-ink shadow-lg shadow-black/40">
              {p.artwork ? (
                <img
                  src={p.artwork}
                  alt=""
                  loading="lazy"
                  className="block aspect-square w-full object-cover transition duration-300 group-hover:scale-[1.04]"
                />
              ) : (
                <div className="aspect-square w-full" aria-hidden="true" />
              )}
            </div>
            <strong className="block truncate text-sm font-semibold">
              {p.title}
            </strong>
            <small className="block truncate text-xs text-paper/55">
              {p.trackCount != null ? `${p.trackCount} tracks` : "Playlist"}
            </small>
          </Link>
        </li>
      ))}
    </ul>
  );
}
