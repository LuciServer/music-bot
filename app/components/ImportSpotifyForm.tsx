"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Input from "./Input";
import Select from "./Select";
import { useToast } from "./Toast";
import type { LibraryPlaylist } from "../../lib/types";

interface ImportSpotifyFormProps {
  playlists?: LibraryPlaylist[];
  disabled?: boolean;
}

export default function ImportSpotifyForm({
  playlists = [],
  disabled = false,
}: ImportSpotifyFormProps) {
  const router = useRouter();
  const toast = useToast();
  const [url, setUrl] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);

  const locked = busy || disabled;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!url.trim() || locked) return;
    setBusy(true);
    try {
      const res = await fetch("/api/import/spotify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), playlistId: target }),
      });
      const data = (await res.json()) as {
        playlistId?: string;
        total?: number;
        added?: number;
        unmatched?: unknown[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Import failed");
      const missed = data.unmatched?.length || 0;
      toast(
        `Imported ${data.added} of ${data.total} tracks${
          missed ? ` (${missed} not found)` : ""
        }`,
        (data.added || 0) > 0 ? "success" : "error",
      );
      setUrl("");
      if (data.playlistId) {
        router.push(`/playlists/${encodeURIComponent(data.playlistId)}`);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-wrap gap-2.5 [&_input]:max-w-[280px]"
      onSubmit={onSubmit}
    >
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
