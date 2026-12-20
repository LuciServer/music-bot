"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import ViewToggle from "./ViewToggle";

const STORAGE_KEY = "library-playlists-view";

export default function PlaylistsView({ playlists }) {
  const [view, setView] = useState("list");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "grid" || saved === "list") setView(saved);
    } catch {
      // Storage unavailable; keep the default view.
    }
  }, []);

  function choose(next) {
    setView(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage unavailable; ignore.
    }
  }

  if (playlists.length === 0) {
    return <p className="muted">No playlists.</p>;
  }

  return (
    <div>
      <ViewToggle value={view} onChange={choose} label="Playlist view" />

      {view === "grid" ? (
        <ul className="playlist-grid">
          {playlists.map((p) => (
            <li key={p.id}>
              <Link
                href={`/playlists/${encodeURIComponent(p.id)}`}
                className="playlist-card"
              >
                {p.artwork ? (
                  <img src={p.artwork} alt="" loading="lazy" />
                ) : (
                  <div className="playlist-art" aria-hidden="true" />
                )}
                <strong>{p.title}</strong>
                <small>
                  {p.trackCount != null ? `${p.trackCount} tracks` : "Playlist"}
                </small>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="items">
          {playlists.map((p) => (
            <li className="item" key={p.id}>
              {p.artwork ? (
                <img src={p.artwork} alt="" loading="lazy" />
              ) : null}
              <div className="meta">
                <Link href={`/playlists/${encodeURIComponent(p.id)}`}>
                  <strong>{p.title}</strong>
                </Link>
                <small>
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
