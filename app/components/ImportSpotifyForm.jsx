"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Input from "./Input";
import Select from "./Select";
import { useToast } from "./Toast";

export default function ImportSpotifyForm({ playlists = [], disabled = false }) {
  const router = useRouter();
  const toast = useToast();
  const [url, setUrl] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);

  const locked = busy || disabled;

  async function onSubmit(event) {
    event.preventDefault();
    if (!url.trim() || locked) return;
    setBusy(true);
    try {
      const res = await fetch("/api/import/spotify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), playlistId: target }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");
      const missed = data.unmatched?.length || 0;
      toast(
        `Imported ${data.added} of ${data.total} tracks${
          missed ? ` (${missed} not found)` : ""
        }`,
        data.added > 0 ? "success" : "error",
      );
      setUrl("");
      router.push(`/playlists/${encodeURIComponent(data.playlistId)}`);
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="inline-form" onSubmit={onSubmit}>
      <Input
        type="text"
        name="url"
        placeholder="Spotify playlist link or ID"
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        required
        disabled={locked}
      />
      <Select
        name="playlistId"
        value={target}
        onChange={(event) => setTarget(event.target.value)}
        disabled={locked}
        aria-label="Target playlist"
      >
        <option value="">New playlist</option>
        {playlists.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title}
          </option>
        ))}
      </Select>
      <button className="btn" type="submit" disabled={locked}>
        {busy ? <span className="spinner" aria-hidden="true" /> : null}
        {busy ? "Importing" : "Import from Spotify"}
      </button>
    </form>
  );
}
