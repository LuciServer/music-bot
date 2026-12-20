"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Input from "./Input";
import { useToast } from "./Toast";

export default function CreatePlaylistForm({ disabled = false }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const locked = busy || disabled;

  async function onSubmit(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || locked) return;
    setBusy(true);
    try {
      const res = await fetch("/api/playlists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, description: description.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create playlist");
      toast(`Playlist "${trimmed}" created`, "success");
      setName("");
      setDescription("");
      if (data.id) {
        router.push(`/playlists/${encodeURIComponent(data.id)}`);
      } else {
        router.refresh();
      }
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="inline-form" onSubmit={onSubmit}>
      <Input
        name="name"
        type="text"
        placeholder="Playlist name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        required
        disabled={locked}
      />
      <Input
        name="description"
        type="text"
        placeholder="Description (optional)"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        disabled={locked}
      />
      <button className="btn" type="submit" disabled={locked}>
        {busy ? <span className="spinner" aria-hidden="true" /> : null}
        {busy ? "Creating" : "Create playlist"}
      </button>
    </form>
  );
}
