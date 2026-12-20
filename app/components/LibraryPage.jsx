"use client";

import { useCallback, useEffect, useState } from "react";
import CreatePlaylistForm from "./CreatePlaylistForm";
import ImportSpotifyForm from "./ImportSpotifyForm";
import PlaylistsView from "./PlaylistsView";
import { useToast } from "./Toast";

export default function LibraryPage() {
  const toast = useToast();
  const [lib, setLib] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(
    async (refresh = false) => {
      if (refresh) setSyncing(true);
      else setLoading(true);
      setError("");
      try {
        const res = await fetch(`/api/library${refresh ? "?refresh=1" : ""}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not load playlists");
        setLib(data);
        if (refresh) toast("Playlists synced", "success");
      } catch (err) {
        if (refresh) {
          toast(err.message, "error");
        } else {
          setError(err.message);
          setLib(null);
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <div className="row-between">
        <h1>
          Your <span className="accent">playlists</span>
        </h1>
        {!error ? (
          <button
            className="btn"
            type="button"
            onClick={() => load(true)}
            disabled={loading || syncing}
          >
            {syncing ? <span className="spinner" aria-hidden="true" /> : null}
            {syncing ? "Syncing" : "Sync"}
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="error-card">
          {error}. Export your music.apple.com cookies (Netscape format) to{" "}
          <code>config/cookies.txt</code> and reload.
        </p>
      ) : (
        <>
          <h2>New playlist</h2>
          <CreatePlaylistForm disabled={loading} />

          <h2>Import from Spotify</h2>
          <ImportSpotifyForm
            playlists={lib?.playlists || []}
            disabled={loading || syncing}
          />

          {loading ? (
            <div className="loading" role="status" aria-live="polite">
              <span className="spinner spinner-lg" aria-hidden="true" />
              <span>Loading…</span>
            </div>
          ) : lib ? (
            <>
              <h2>Playlists ({lib.playlists.length})</h2>
              <PlaylistsView playlists={lib.playlists} />
            </>
          ) : null}
        </>
      )}
    </>
  );
}
