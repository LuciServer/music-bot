"use client";

import Link from "next/link";
import type { LibraryPlaylist } from "../../lib/types";

export default function PlaylistsView({
  playlists,
}: {
  playlists: LibraryPlaylist[];
}) {
  if (playlists.length === 0) {
    return <p className="text-paper/65">No playlists.</p>;
  }

  return (
    <ul className="grid list-none grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3 p-0">
      {playlists.map((p) => (
        <li key={p.id}>
          <Link
            href={`/playlists/${encodeURIComponent(p.id)}`}
            className="grid gap-1.5 rounded-2xl bg-ink p-2.5 text-paper no-underline shadow-[0_20px_50px_rgba(5,8,60,0.35)] transition hover:-translate-y-0.5 hover:bg-[#121848]"
          >
            {p.artwork ? (
              <img
                src={p.artwork}
                alt=""
                loading="lazy"
                className="block aspect-square w-full rounded-[10px] bg-blue-deep object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="block aspect-square w-full rounded-[10px] bg-blue-deep"
              />
            )}
            <strong className="truncate text-[0.92rem] font-semibold">
              {p.title}
            </strong>
            <small className="truncate text-xs text-paper/65">
              {p.trackCount != null ? `${p.trackCount} tracks` : "Playlist"}
            </small>
          </Link>
        </li>
      ))}
    </ul>
  );
}
