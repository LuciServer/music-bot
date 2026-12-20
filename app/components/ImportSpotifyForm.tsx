"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, UploadIcon } from "lucide-react";
import Input from "./Input";
import Select from "./Select";
import { useToast } from "./Toast";
import { Button } from "./ui/button";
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
  const [target, setTarget] = useState("new");
  const [busy, setBusy] = useState(false);

  const locked = busy || disabled;
  const options = [
    { value: "new", label: "New playlist" },
    ...playlists.map((p) => ({ value: p.id, label: p.title })),
  ];

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!url.trim() || locked) return;
    setBusy(true);
    try {
      const res = await fetch("/api/import/spotify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url.trim(),
          playlistId: target === "new" ? "" : target,
        }),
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
        value={target}
        onValueChange={setTarget}
        options={options}
        disabled={locked}
        aria-label="Target playlist"
      />
      <Button type="submit" disabled={locked} className="h-11">
        {busy ? (
          <Loader2Icon className="size-4 animate-spin" />
        ) : (
          <UploadIcon className="size-4" />
        )}
        {busy ? "Importing" : "Import from Spotify"}
      </Button>
    </form>
  );
}
