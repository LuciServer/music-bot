"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2Icon, RefreshCwIcon } from "lucide-react";
import CreatePlaylistForm from "./CreatePlaylistForm";
import ImportSpotifyForm from "./ImportSpotifyForm";
import PlaylistsView from "./PlaylistsView";
import { useToast } from "./Toast";
import { Button } from "./ui/button";
import type { LibraryData } from "../../lib/types";

export default function LibraryPage() {
  const toast = useToast();
  const [lib, setLib] = useState<LibraryData | null>(null);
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
        const data = (await res.json()) as LibraryData & { error?: string };
        if (!res.ok) throw new Error(data.error || "Could not load playlists");
        setLib(data);
        if (refresh) toast("Playlists synced", "success");
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (refresh) {
          toast(message, "error");
        } else {
          setError(message);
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="mb-3 mr-auto mt-4 font-display text-[clamp(2.2rem,6vw,3.6rem)] leading-[0.98] font-extrabold tracking-[-0.03em] [font-variation-settings:'wdth'_78]">
          Your <span className="text-lemon">playlists</span>
        </h1>
        {!error ? (
          <Button
            variant="outline"
            type="button"
            onClick={() => load(true)}
            disabled={loading || syncing}
          >
            {syncing ? (
              <Loader2Icon className="size-4 animate-spin" />
            ) : (
              <RefreshCwIcon className="size-4" />
            )}
            {syncing ? "Syncing" : "Sync"}
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className="mt-4 rounded-xl border border-red-400/40 bg-red-400/15 px-4 py-3.5 break-words">
          {error}. Export your music.apple.com cookies (Netscape format) to{" "}
          <code>config/cookies.txt</code> and reload.
        </p>
      ) : (
        <>
          <h2 className="mb-2.5 mt-7 font-display text-lg font-bold text-lemon">
            New playlist
          </h2>
          <CreatePlaylistForm disabled={loading} />

          <h2 className="mb-2.5 mt-7 font-display text-lg font-bold text-lemon">
            Import from Spotify
          </h2>
          <ImportSpotifyForm
            playlists={lib?.playlists || []}
            disabled={loading || syncing}
          />

          {loading ? (
            <div
              className="flex min-h-[30vh] flex-col items-center justify-center gap-3 py-6 text-[0.95rem] text-paper/75"
              role="status"
              aria-live="polite"
            >
              <Loader2Icon className="size-8 animate-spin text-lemon" />
              <span>Loading…</span>
            </div>
          ) : lib ? (
            <>
              <h2 className="mb-2.5 mt-7 font-display text-lg font-bold text-lemon">
                Playlists ({lib.playlists.length})
              </h2>
              <PlaylistsView playlists={lib.playlists} />
            </>
          ) : null}
        </>
      )}
    </>
  );
}
