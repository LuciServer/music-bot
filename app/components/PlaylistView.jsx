"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AddTrackButton from "./AddTrackButton";
import DownloadButton from "./DownloadButton";
import SearchForm from "./SearchForm";

export default function PlaylistView({ id, add }) {
  const [playlist, setPlaylist] = useState(null);
  const [addResults, setAddResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = add ? `?add=${encodeURIComponent(add)}` : "";
      const res = await fetch(`/api/playlists/${encodeURIComponent(id)}${query}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load playlist");
      setPlaylist(data.playlist);
      setAddResults(data.addResults || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id, add]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <h1>{playlist ? playlist.title : "Playlist"}</h1>
      <p className="lede">
        <Link href="/playlists">← Playlists</Link>
        {playlist?.description ? ` — ${playlist.description}` : ""}
      </p>
      {error ? <p className="error-card">{error}</p> : null}

      {loading ? (
        <div className="loading" role="status" aria-live="polite">
          <span className="spinner spinner-lg" aria-hidden="true" />
          <span>Loading…</span>
        </div>
      ) : playlist ? (
        <>
          <h2>Tracks ({playlist.tracks.length})</h2>
          {playlist.tracks.length === 0 ? (
            <p className="muted">Empty playlist.</p>
          ) : (
            <ul className="items">
              {playlist.tracks.map((t) => (
                <li className="item" key={t.id}>
                  {t.artwork ? (
                    <img src={t.artwork} alt="" loading="lazy" />
                  ) : null}
                  <div className="meta">
                    <strong>{t.title}</strong>
                    <small>{t.artist}</small>
                  </div>
                  <DownloadButton url={t.url} />
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}

      <h2>Add songs</h2>
      <SearchForm
        action={`/playlists/${encodeURIComponent(id)}`}
        param="add"
        defaultValue={add}
        placeholder="Search songs to add"
        label="Search songs to add"
        id="add"
        busy={loading}
      />
      {!loading && addResults.length > 0 ? (
        <ul className="items" style={{ marginTop: 12 }}>
          {addResults.map((s) => (
            <li className="item" key={s.id}>
              {s.artwork ? (
                <img src={s.artwork} alt="" loading="lazy" />
              ) : null}
              <div className="meta">
                <strong>{s.title}</strong>
                <small>{s.artist}</small>
              </div>
              <AddTrackButton
                playlistId={id}
                songId={s.id}
                title={s.title}
                onAdded={load}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
