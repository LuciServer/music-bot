"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import ViewToggle from "./ViewToggle";
import type { LibraryPlaylist } from "../../lib/types";

const STORAGE_KEY = "library-playlists-view";

export default function PlaylistsView({
  playlists,
}: {
  playlists: LibraryPlaylist[];
}) {
  const [view, setView] = useState<"list" | "grid">("list");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "grid" || saved === "list") setView(saved);
    } catch {
      // Storage unavailable; keep the default view.
    }
  }, []);

  function choose(next: "list" | "grid") {
    setView(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage unavailable; ignore.
    }
  }

  if (playlists.length === 0) {
    return <p className="text-paper/65">No playlists.</p>;
  }

  return (
    <div>
      <ViewToggle value={view} onChange={choose} label="Playlist view" />

      {view === "grid" ? (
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
      ) : (
        <ul className="grid list-none gap-2.5 p-0">
          {playlists.map((p) => (
            <li
              key={p.id}
              className="flex items-center gap-3.5 rounded-2xl bg-ink px-3.5 py-2.5 shadow-[0_20px_50px_rgba(5,8,60,0.35)] transition hover:bg-[#121848]"
            >
              {p.artwork ? (
                <img
                  src={p.artwork}
                  alt=""
                  loading="lazy"
                  className="size-[52px] shrink-0 rounded-lg object-cover"
                />
              ) : null}
              <div className="grid min-w-0 flex-1">
                <Link
                  href={`/playlists/${encodeURIComponent(p.id)}`}
                  className="text-paper no-underline hover:[&_strong]:underline"
                >
                  <strong className="truncate font-semibold">{p.title}</strong>
                </Link>
                <small className="text-[0.88rem] text-paper/65">
                  {p.trackCount != null ? `${p.trackCount} tracks` : "Playlist"}
                </small>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
