"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2Icon } from "lucide-react";
import DownloadButton from "./DownloadButton";
import SaveToDeviceButton from "./SaveToDeviceButton";
import SearchForm from "./SearchForm";
import VinylRecord from "./VinylRecord";
import { useScrollRestoration } from "../hooks/useScrollRestoration";
import type { MediaItem, SearchResults } from "../../lib/types";

function MediaList({ items, kind }: { items: MediaItem[]; kind: string }) {
  if (!items.length) return null;
  return (
    <ul className="grid list-none grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-5 p-0">
      {items.map((item) => {
        const href =
          kind === "song"
            ? item.albumId && item.catalogId
              ? `/albums/${encodeURIComponent(item.albumId)}?track=${encodeURIComponent(item.catalogId)}`
              : item.catalogId
                ? `/songs/${encodeURIComponent(item.catalogId)}`
                : null
            : item.catalogId
              ? `/albums/${encodeURIComponent(item.catalogId)}`
              : null;
        const body = (
          <>
            <div className="relative mb-4 overflow-hidden rounded-xl bg-gradient-to-br from-blue-deep to-ink shadow-lg shadow-black/40">
              {item.artwork ? (
                <img
                  src={item.artwork}
                  alt=""
                  loading="lazy"
                  className="block aspect-square w-full object-cover transition duration-300 group-hover:scale-[1.04]"
                />
              ) : (
                <div className="aspect-square w-full" aria-hidden="true" />
              )}
            </div>
            <strong className="block truncate text-base font-semibold group-hover:underline">
              {item.title}
            </strong>
            <small className="block truncate text-[0.82rem] text-paper/55">
              {[item.artist, item.album].filter(Boolean).join(" · ")}
            </small>
          </>
        );
        return (
          <li
            key={`${kind}-${item.id}`}
            className="group rounded-2xl bg-ink/50 p-4 transition hover:bg-ink"
          >
            {href ? (
              <Link href={href} className="block text-paper no-underline">
                {body}
              </Link>
            ) : (
              <div className="block text-paper">{body}</div>
            )}
            <div className="mt-4 flex min-w-0 flex-wrap items-center gap-2">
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
  subtitle,
  items,
  kind,
}: {
  title: string;
  subtitle?: string;
  items: MediaItem[];
  kind: string;
}) {
  if (!items.length) return null;
  return (
    <section className="mt-10">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="font-display text-2xl font-extrabold tracking-tight text-paper">
          {title}
        </h2>
        {subtitle ? (
          <span className="text-xs text-paper/50">{subtitle}</span>
        ) : null}
      </div>
      <MediaList items={items} kind={kind} />
    </section>
  );
}

export default function SearchPage({ q }: { q: string }) {
  const [results, setResults] = useState<SearchResults | null>(null);
  const [recommended, setRecommended] = useState<MediaItem[]>([]);
  const [albums, setAlbums] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useScrollRestoration(q ? `/?q=${q}` : "/", !loading);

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
      <section className="relative overflow-hidden rounded-3xl border border-paper/10 bg-gradient-to-br from-[#fa2d48]/75 via-[#7c3aed]/35 to-ink p-6 md:p-10">
        <div className="relative z-10 max-w-[620px]">
          <p className="mb-2 text-[0.7rem] font-semibold tracking-[0.2em] text-paper/75 uppercase">
            Apple Music → your library
          </p>
          <h1 className="mb-3 font-display text-[clamp(2.2rem,6vw,3.8rem)] leading-[0.95] font-extrabold tracking-[-0.03em]">
            Find it. <span className="text-paper/90">Download it.</span>
          </h1>
          <p className="mb-5 max-w-[46ch] text-sm text-paper/80">
            Search songs and albums, then send them to your server or straight
            to your device.
          </p>
          <SearchForm
            action="/"
            param="q"
            defaultValue={q}
            placeholder="Search songs and albums"
            label="Search Apple Music"
            autoFocus
            busy={loading}
          />
        </div>
        <VinylRecord className="pointer-events-none absolute -right-14 -bottom-20 hidden w-[300px] opacity-90 md:block lg:-right-6 lg:w-[340px]" />
      </section>

      {error ? (
        <p className="mt-6 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3.5 text-sm break-words">
          {error}
        </p>
      ) : null}
      {loading ? (
        <div
          className="flex min-h-[30vh] flex-col items-center justify-center gap-3 py-6 text-[0.95rem] text-paper/70"
          role="status"
          aria-live="polite"
        >
          <Loader2Icon className="size-8 animate-spin text-lemon" />
          <span>Loading…</span>
        </div>
      ) : results ? (
        emptySearch ? (
          <p className="mt-8 text-paper/60">No results for “{q}”.</p>
        ) : (
          <>
            <Section title="Songs" items={results.songs} kind="song" />
            <Section title="Albums" items={results.albums} kind="album" />
          </>
        )
      ) : hasContent ? (
        <>
          <Section
            title="Recommended"
            subtitle="Saved songs"
            items={recommended}
            kind="song"
          />
          <Section
            title="Albums"
            subtitle="From your library"
            items={albums}
            kind="album"
          />
        </>
      ) : (
        <p className="mt-8 text-paper/60">
          Search for songs or albums to get started.
        </p>
      )}
    </>
  );
}
