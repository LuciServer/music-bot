"use client";

import { usePathname } from "next/navigation";
import {
  MusicIcon,
  PlayIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from "lucide-react";
import DownloadButton from "./DownloadButton";
import { usePlayer } from "./Player";
import SaveToDeviceButton from "./SaveToDeviceButton";

export default function PlayerBar() {
  const pathname = usePathname();
  const { track } = usePlayer();
  if (pathname === "/login") return null;

  return (
    <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-paper/15 bg-ink/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1400px] items-center gap-4 px-4 py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {track?.artwork ? (
            <img
              src={track.artwork}
              alt=""
              className="size-11 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-blue-deep text-paper/60">
              <MusicIcon className="size-5" />
            </div>
          )}
          <div className="grid min-w-0">
            <strong className="truncate text-sm font-semibold">
              {track ? track.title : "Nothing selected"}
            </strong>
            <small className="truncate text-xs text-paper/65">
              {track ? track.artist : "Pick a song to show it here"}
            </small>
          </div>
        </div>

        <div
          className="hidden items-center gap-2 sm:flex"
          title="Playback is not supported yet"
        >
          <button
            type="button"
            disabled
            className="grid size-8 place-items-center rounded-full text-paper/50"
            aria-label="Previous"
          >
            <SkipBackIcon className="size-4" />
          </button>
          <button
            type="button"
            disabled
            className="grid size-9 place-items-center rounded-full bg-lemon text-ink opacity-50"
            aria-label="Play"
            title="Playback is not supported yet"
          >
            <PlayIcon className="size-4" />
          </button>
          <button
            type="button"
            disabled
            className="grid size-8 place-items-center rounded-full text-paper/50"
            aria-label="Next"
          >
            <SkipForwardIcon className="size-4" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {track?.url ? (
            <DownloadButton
              url={track.url}
              title={track.title}
              artist={track.artist}
              kind="song"
            />
          ) : null}
          {track ? (
            <SaveToDeviceButton title={track.title} artist={track.artist} />
          ) : null}
        </div>
      </div>
      <div className="h-0.5 w-full bg-paper/10">
        <div className="h-full w-0 bg-lemon" />
      </div>
    </footer>
  );
}
