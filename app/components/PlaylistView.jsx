"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AddTrackButton from "./AddTrackButton";
import ConfirmDialog from "./ConfirmDialog";
import DownloadButton from "./DownloadButton";
import SearchForm from "./SearchForm";
import { useToast } from "./Toast";

export default function PlaylistView({ id, add }) {
  const router = useRouter();
  const toast = useToast();
  const [playlist, setPlaylist] = useState(null);
  const [addResults, setAddResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState("");

  async function removePlaylist() {
    if (deleting || !playlist) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/playlists/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not delete playlist");
      toast(`Playlist "${playlist.title}" deleted`, "success");
      setConfirmOpen(false);
      router.push("/playlists");
      router.refresh();
    } catch (err) {
      toast(err.message, "error");
      setDeleting(false);
    }
  }

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = add ? `?add=${encodeURIComponent(add)}` : "";
      const res = await fetch(`/api/playlists/${encodeURIComponent(id)}${query}`, {
        cache: "no-store",
      });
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
      <div className="row-between">
        <h1>{playlist ? playlist.title : "Playlist"}</h1>
        {playlist ? (
          <button
            className="btn danger"
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={deleting || loading}
          >
            Delete playlist
          </button>
        ) : null}
      </div>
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

      <ConfirmDialog
        open={confirmOpen}
        title="Delete playlist"
        message={
          playlist
            ? `Delete "${playlist.title}"? This cannot be undone.`
            : "Delete this playlist? This cannot be undone."
        }
        confirmLabel="Delete playlist"
        busyLabel="Deleting"
        danger
        busy={deleting}
        onConfirm={removePlaylist}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
