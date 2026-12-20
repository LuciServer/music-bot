"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "./Toast";

export default function AddTrackButton({ playlistId, songId, title, onAdded }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function add() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/playlists/${encodeURIComponent(playlistId)}/tracks`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ songId }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not add song");
      toast(`Added${title ? ` "${title}"` : ""} to playlist`, "success");
      if (onAdded) onAdded();
      else router.refresh();
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button className="btn" type="button" onClick={add} disabled={busy}>
      {busy ? <span className="spinner" aria-hidden="true" /> : null}
      {busy ? "Adding" : "Add"}
    </button>
  );
}
