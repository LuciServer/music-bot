"use client";

import { useEffect, useState } from "react";
import { DownloadIcon, Loader2Icon } from "lucide-react";
import { useToast } from "./Toast";
import { Button } from "./ui/button";
import type { DownloadJob } from "../../lib/types";

interface DownloadButtonProps {
  url: string | null;
  title?: string;
  artist?: string;
  kind?: string;
}

export default function DownloadButton({
  url,
  title,
  artist,
  kind,
}: DownloadButtonProps) {
  const toast = useToast();
  const [job, setJob] = useState<DownloadJob | null>(null);
  const [starting, setStarting] = useState(false);

  async function start() {
    if (!url) return;
    setStarting(true);
    try {
      const res = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, title, artist, kind }),
      });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) {
        throw new Error(data.error || "Could not start download");
      }
      setJob({
        id: data.id,
        url,
        state: "Queued",
        progress: 0,
        done: false,
        ok: false,
        message: "",
        out_dir: "",
      });
      toast("Download started", "info");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setStarting(false);
    }
  }

  const jobId = job?.id;
  const jobDone = job?.done;
  useEffect(() => {
    if (!jobId || jobDone) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/job/${encodeURIComponent(jobId)}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as DownloadJob & { error?: string };
        if (!res.ok) throw new Error(data.error || "Lost job");
        setJob(data);
        if (data.done) {
          clearInterval(timer);
          toast(data.message, data.ok ? "success" : "error");
        }
      } catch (err) {
        clearInterval(timer);
        toast(err instanceof Error ? err.message : String(err), "error");
      }
    }, 800);
    return () => clearInterval(timer);
  }, [jobId, jobDone, toast]);

  if (!url) return null;

  const running = starting || Boolean(job && !job.done);

  const label = starting
    ? "Starting"
    : job && !job.done
      ? `${job.state} ${job.progress}%`
      : "Download";

  return (
    <div className="flex min-w-0 max-w-full items-center">
      <Button
        type="button"
        size="sm"
        onClick={start}
        disabled={running}
        title={label}
        className="min-w-0 max-w-full"
      >
        {running ? (
          <Loader2Icon className="size-4 shrink-0 animate-spin" />
        ) : (
          <DownloadIcon className="size-4 shrink-0" />
        )}
        <span className="truncate">{label}</span>
      </Button>
    </div>
  );
}
