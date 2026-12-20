"use client";

import { useEffect, useState } from "react";
import { useToast } from "./Toast";

export default function DownloadButton({ url }) {
  const toast = useToast();
  const [job, setJob] = useState(null);
  const [starting, setStarting] = useState(false);

  async function start() {
    setStarting(true);
    try {
      const res = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start download");
      setJob({
        id: data.id,
        state: "Queued",
        progress: 0,
        done: false,
        ok: false,
        message: "",
      });
      toast("Download started", "info");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setStarting(false);
    }
  }

  useEffect(() => {
    if (!job || job.done) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/job/${encodeURIComponent(job.id)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Lost job");
        setJob(data);
        if (data.done) {
          clearInterval(timer);
          toast(data.message, data.ok ? "success" : "error");
        }
      } catch (err) {
        clearInterval(timer);
        toast(err.message, "error");
      }
    }, 800);
    return () => clearInterval(timer);
  }, [job, toast]);

  if (!url) return null;

  const running = starting || Boolean(job && !job.done);

  return (
    <div className="dl">
      <button className="btn" type="button" onClick={start} disabled={running}>
        {running ? <span className="spinner" aria-hidden="true" /> : null}
        {starting
          ? "Starting"
          : job && !job.done
            ? `${job.state} ${job.progress}%`
            : "Download"}
      </button>
    </div>
  );
}
