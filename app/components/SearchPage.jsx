"use client";

import { useEffect, useState } from "react";
import DownloadButton from "./DownloadButton";
import SearchForm from "./SearchForm";
import ViewToggle from "./ViewToggle";

const STORAGE_KEY = "home-view";

function MediaList({ items, kind, view }) {
  if (!items.length) return null;
  if (view === "grid") {
    return (
      <ul className="playlist-grid">
        {items.map((item) => (
          <li key={`${kind}-${item.id}`} className="media-card">
            {item.artwork ? (
              <img src={item.artwork} alt="" loading="lazy" />
            ) : (
              <div className="playlist-art" aria-hidden="true" />
            )}
            <strong>{item.title}</strong>
            <small>{[item.artist, item.album].filter(Boolean).join(" · ")}</small>
            <DownloadButton url={item.url} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="items">
      {items.map((item) => (
        <li className="item" key={`${kind}-${item.id}`}>
          {item.artwork ? (
            <img src={item.artwork} alt="" loading="lazy" />
          ) : null}
          <div className="meta">
            <strong>{item.title}</strong>
            <small>{[item.artist, item.album].filter(Boolean).join(" · ")}</small>
          </div>
          <DownloadButton url={item.url} />
        </li>
      ))}
    </ul>
  );
}

function Section({ title, items, kind, view, toggle }) {
  if (!items.length) return null;
  return (
    <>
      <h2>{title}</h2>
      {toggle}
      <MediaList items={items} kind={kind} view={view} />
    </>
  );
}

export default function SearchPage({ q }) {
  const [results, setResults] = useState(null);
  const [recommended, setRecommended] = useState([]);
  const [albums, setAlbums] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState("list");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "grid" || saved === "list") setView(saved);
    } catch {
      // Storage unavailable; keep the default view.
    }
  }, []);

  function chooseView(next) {
    setView(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage unavailable; ignore.
    }
  }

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
          setResults(data.results);
          setRecommended([]);
          setAlbums([]);
        } else {
          setResults(null);
          setRecommended((data.songs || []).slice(0, 20));
          setAlbums((data.albums || []).slice(0, 20));
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message);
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
      <h1>
        Apple Music <span className="accent">downloader</span>
      </h1>
      <SearchForm
        action="/"
        param="q"
        defaultValue={q}
        placeholder="Songs and albums"
        label="Search Apple Music"
        autoFocus
        busy={loading}
      />
      {error ? <p className="error-card">{error}</p> : null}
      {loading ? (
        <div className="loading" role="status" aria-live="polite">
          <span className="spinner spinner-lg" aria-hidden="true" />
          <span>Loading…</span>
        </div>
      ) : results ? (
        emptySearch ? (
          <p className="muted">No results.</p>
        ) : (
          <>
            <Section
              title="Songs"
              items={results.songs}
              kind="song"
              view={view}
              toggle={
                <ViewToggle value={view} onChange={chooseView} label="Home view" />
              }
            />
            <Section title="Albums" items={results.albums} kind="album" view={view} />
          </>
        )
      ) : hasContent ? (
        <>
          <Section
            title="Recommended"
            items={recommended}
            kind="song"
            view={view}
            toggle={
              <ViewToggle value={view} onChange={chooseView} label="Home view" />
            }
          />
          <Section title="Albums" items={albums} kind="album" view={view} />
        </>
      ) : (
        <p className="muted">Search for songs or albums.</p>
      )}
    </>
  );
}
