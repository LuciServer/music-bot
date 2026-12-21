"use client";

import { useEffect, useState } from "react";
import { Loader2Icon } from "lucide-react";
import DownloadButton from "./DownloadButton";
import { usePlayer } from "./Player";
import SaveToDeviceButton from "./SaveToDeviceButton";
import SearchForm from "./SearchForm";
import type { MediaItem, SearchResults } from "../../lib/types";

function MediaList({ items, kind }: { items: MediaItem[]; kind: string }) {
  const { select, track } = usePlayer();
  if (!items.length) return null;
  return (
    <ul className="grid list-none grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3 p-0">
      {items.map((item) => {
        const selectable = kind === "song";
        const selected =
          selectable &&
          track?.title === item.title &&
          track?.artist === item.artist;
        return (
        <li
          key={`${kind}-${item.id}`}
          onClick={
            selectable
              ? () =>
                  select({
                    title: item.title,
                    artist: item.artist,
                    artwork: item.artwork,
                    url: item.url,
                  })
              : undefined
          }
          className={`grid gap-1.5 rounded-2xl bg-ink p-2.5 shadow-[0_20px_50px_rgba(5,8,60,0.35)] transition hover:-translate-y-0.5 hover:bg-[#121848] ${
            selectable ? "cursor-pointer" : ""
          } ${selected ? "ring-1 ring-lemon" : ""}`}
        >
          {item.artwork ? (
            <img
              src={item.artwork}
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
            {item.title}
          </strong>
          <small className="truncate text-xs text-paper/65">
            {[item.artist, item.album].filter(Boolean).join(" · ")}
          </small>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
            {kind === "song" ? (
              <SaveToDeviceButton title={item.title} artist={item.artist} />
            ) : null}
            <DownloadButton
              url={item.url}
              title={item.title}
              artist={item.artist}
              kind={kind}
            />
          </div>
        </li>
        );
      })}
    </ul>
  );
}

function Section({
  title,
  items,
  kind,
}: {
  title: string;
  items: MediaItem[];
  kind: string;
}) {
  if (!items.length) return null;
  return (
    <>
      <h2 className="mb-2.5 mt-7 font-display text-lg font-bold text-lemon">
        {title}
      </h2>
      <MediaList items={items} kind={kind} />
    </>
  );
}

export default function SearchPage({ q }: { q: string }) {
  const [results, setResults] = useState<SearchResults | null>(null);
  const [recommended, setRecommended] = useState<MediaItem[]>([]);
  const [albums, setAlbums] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const url = q ? `/api/search?q=${encodeURIComponent(q)}` : "/api/library";
    fetch(url, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Request failed");
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        if (q) {
          setResults(data.results as SearchResults);
          setRecommended([]);
          setAlbums([]);
        } else {
          setResults(null);
          setRecommended(((data.songs || []) as MediaItem[]).slice(0, 20));
          setAlbums(((data.albums || []) as MediaItem[]).slice(0, 20));
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setResults(null);
        setRecommended([]);
        setAlbums([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [q]);

  const emptySearch =
    results && results.songs.length + results.albums.length === 0;
  const hasContent = results
    ? results.songs.length + results.albums.length > 0
    : recommended.length + albums.length > 0;

  return (
    <>
      <h1 className="mb-3 mt-4 font-display text-[clamp(2.2rem,6vw,3.6rem)] leading-[0.98] font-extrabold tracking-[-0.03em] [font-variation-settings:'wdth'_78]">
        Apple Music <span className="text-lemon">downloader</span>
      </h1>
      <SearchForm
        action="/"
        param="q"
        defaultValue={q}
        placeholder="Search songs and albums"
        label="Search Apple Music"
        autoFocus
        busy={loading}
      />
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
      ) : results ? (
        emptySearch ? (
          <p className="text-paper/65">No results.</p>
        ) : (
          <>
            <Section title="Songs" items={results.songs} kind="song" />
            <Section title="Albums" items={results.albums} kind="album" />
          </>
        )
      ) : hasContent ? (
        <>
          <Section title="Recommended" items={recommended} kind="song" />
          <Section title="Albums" items={albums} kind="album" />
        </>
      ) : (
        <p className="text-paper/65">Search for songs or albums.</p>
      )}
    </>
  );
}
