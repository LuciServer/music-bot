"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2Icon, Share2Icon, Trash2Icon } from "lucide-react";
import AddTrackButton from "./AddTrackButton";
import ConfirmDialog from "./ConfirmDialog";
import DownloadButton from "./DownloadButton";
import { usePlayer } from "./Player";
import PlaylistSharing from "./PlaylistSharing";
import SaveToDeviceButton from "./SaveToDeviceButton";
import SearchForm from "./SearchForm";
import { useToast } from "./Toast";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import type { MediaItem, PlaylistDetail } from "../../lib/types";

interface PlaylistViewProps {
  id: string;
  add: string;
  isAdmin: boolean;
  canShare: boolean;
}

export default function PlaylistView({
  id,
  add,
  isAdmin,
  canShare,
}: PlaylistViewProps) {
  const router = useRouter();
  const toast = useToast();
  const { select, track: selectedTrack } = usePlayer();
  const [playlist, setPlaylist] = useState<PlaylistDetail | null>(null);
  const [addResults, setAddResults] = useState<MediaItem[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = add ? `?add=${encodeURIComponent(add)}` : "";
      const res = await fetch(
        `/api/playlists/${encodeURIComponent(id)}${query}`,
        { cache: "no-store" },
      );
      const data = (await res.json()) as {
        playlist?: PlaylistDetail;
        addResults?: MediaItem[];
        canManage?: boolean;
        error?: string;
      };
      if (!res.ok || !data.playlist) {
        throw new Error(data.error || "Could not load playlist");
      }
      setPlaylist(data.playlist);
      setAddResults(data.addResults || []);
      setCanManage(Boolean(data.canManage));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [id, add]);

  useEffect(() => {
    load();
  }, [load]);

  async function removePlaylist() {
    if (deleting || !playlist) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/playlists/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not delete playlist");
      toast(`Playlist "${playlist.title}" deleted`, "success");
      setConfirmOpen(false);
      router.push("/playlists");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="mb-3 mr-auto mt-4 font-display text-[clamp(2.2rem,6vw,3.6rem)] leading-[0.98] font-extrabold tracking-[-0.03em] [font-variation-settings:'wdth'_78]">
          {playlist ? playlist.title : "Playlist"}
        </h1>
        {playlist && canManage ? (
          <div className="flex items-center gap-2">
            {isAdmin ? (
              <Button
                variant="outline"
                size="icon-sm"
                type="button"
                onClick={() => setShareOpen(true)}
                disabled={!canShare}
                title={canShare ? "Share playlist" : "No users to share with"}
                aria-label="Share playlist"
              >
                <Share2Icon className="size-4" />
              </Button>
            ) : null}
            <Button
              variant="destructive"
              size="icon-sm"
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={deleting || loading}
              title="Delete playlist"
              aria-label="Delete playlist"
            >
              <Trash2Icon className="size-4" />
            </Button>
          </div>
        ) : null}
      </div>
      <p className="mb-5 max-w-[50ch] text-paper/80">
        <Link href="/playlists" className="text-lemon">
          ← Playlists
        </Link>
        {playlist?.description ? ` — ${playlist.description}` : ""}
      </p>
      {error ? (
        <p className="mt-4 rounded-xl border border-red-400/40 bg-red-400/15 px-4 py-3.5 break-words">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div
          className="flex min-h-[30vh] flex-col items-center justify-center gap-3 py-6 text-[0.95rem] text-paper/75"
          role="status"
          aria-live="polite"
        >
          <Loader2Icon className="size-8 animate-spin text-lemon" />
          <span>Loading…</span>
        </div>
      ) : playlist ? (
        <>
          {canManage ? (
            <>
              <h2 className="mb-2.5 mt-7 font-display text-lg font-bold text-lemon">
                Add songs
              </h2>
              <SearchForm
                action={`/playlists/${encodeURIComponent(id)}`}
                param="add"
                defaultValue={add}
                placeholder="Search songs to add"
                label="Search songs to add"
                id="add"
                busy={loading}
              />
              {addResults.length > 0 ? (
                <ul className="mt-3 grid list-none gap-2.5 p-0">
                  {addResults.map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center gap-3.5 rounded-2xl bg-ink px-3.5 py-2.5 shadow-[0_20px_50px_rgba(5,8,60,0.35)] transition hover:bg-[#121848]"
                    >
                      {s.artwork ? (
                        <img
                          src={s.artwork}
                          alt=""
                          loading="lazy"
                          className="size-[52px] shrink-0 rounded-lg object-cover"
                        />
                      ) : null}
                      <div className="grid min-w-0 flex-1">
                        <strong className="truncate font-semibold">
                          {s.title}
                        </strong>
                        <small className="text-[0.88rem] text-paper/65">
                          {s.artist}
                        </small>
                      </div>
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <SaveToDeviceButton
                          title={s.title}
                          artist={s.artist}
                        />
                        <AddTrackButton
                          playlistId={id}
                          songId={s.id}
                          title={s.title}
                          onAdded={load}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}

          <h2 className="mb-2.5 mt-7 font-display text-lg font-bold text-lemon">
            Tracks ({playlist.tracks.length})
          </h2>
          {playlist.tracks.length === 0 ? (
            <p className="text-paper/65">Empty playlist.</p>
          ) : (
            <ul className="grid list-none gap-2.5 p-0">
              {playlist.tracks.map((t) => (
                <li
                  key={t.id}
                  onClick={() =>
                    select({
                      title: t.title,
                      artist: t.artist,
                      artwork: t.artwork,
                      url: t.url,
                    })
                  }
                  className={`flex cursor-pointer items-center gap-3.5 rounded-2xl bg-ink px-3.5 py-2.5 shadow-[0_20px_50px_rgba(5,8,60,0.35)] transition hover:bg-[#121848] ${
                    selectedTrack?.title === t.title &&
                    selectedTrack?.artist === t.artist
                      ? "ring-1 ring-lemon"
                      : ""
                  }`}
                >
                  {t.artwork ? (
                    <img
                      src={t.artwork}
                      alt=""
                      loading="lazy"
                      className="size-[52px] shrink-0 rounded-lg object-cover"
                    />
                  ) : null}
                  <div className="grid min-w-0 flex-1">
                    <strong className="truncate font-semibold">{t.title}</strong>
                    <small className="text-[0.88rem] text-paper/65">
                      {t.artist}
                    </small>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <SaveToDeviceButton title={t.title} artist={t.artist} />
                    <DownloadButton
                      url={t.url}
                      title={t.title}
                      artist={t.artist}
                      kind="song"
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="gap-4 rounded-2xl border-paper/15 bg-ink p-5 text-paper shadow-[0_30px_70px_rgba(5,8,60,0.6)]">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-bold">
              Share playlist
            </DialogTitle>
            <DialogDescription className="text-paper/80">
              Grant or revoke access for users.
            </DialogDescription>
          </DialogHeader>
          <PlaylistSharing playlistId={id} />
        </DialogContent>
      </Dialog>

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
