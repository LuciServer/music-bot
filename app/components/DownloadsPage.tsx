"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2Icon, RefreshCwIcon } from "lucide-react";
import SaveToDeviceButton from "./SaveToDeviceButton";
import { Button } from "./ui/button";

interface DownloadRow {
  jobId: string;
  ownerId: string;
  ownerUsername?: string;
  url: string;
  title: string | null;
  artist: string | null;
  kind: string | null;
  state: string;
  progress: number;
  done: boolean;
  ok: boolean;
  message: string;
  outDir: string;
  createdAt: string;
}

export default function DownloadsPage() {
  const [downloads, setDownloads] = useState<DownloadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/downloads", { cache: "no-store" });
      const data = (await res.json()) as {
        downloads?: DownloadRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Could not load downloads");
      setDownloads(data.downloads || []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!downloads.some((d) => !d.done)) return;
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [downloads, load]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="mb-3 mr-auto mt-4 font-display text-[clamp(2.2rem,6vw,3.6rem)] leading-[0.98] font-extrabold tracking-[-0.03em] [font-variation-settings:'wdth'_78]">
          Your <span className="text-lemon">downloads</span>
        </h1>
        <Button
          variant="outline"
          type="button"
          onClick={load}
          className="h-11"
        >
          <RefreshCwIcon className="size-4" />
          Refresh
        </Button>
      </div>
      {error ? (
        <p className="mt-4 rounded-xl border border-red-400/40 bg-red-400/15 px-4 py-3.5 break-words">
          {error}
        </p>
      ) : loading ? (
        <div
          className="flex min-h-[30vh] flex-col items-center justify-center gap-3 py-6 text-[0.95rem] text-paper/75"
          role="status"
          aria-live="polite"
        >
          <Loader2Icon className="size-8 animate-spin text-lemon" />
          <span>Loading…</span>
        </div>
      ) : downloads.length === 0 ? (
        <p className="mt-4 text-paper/65">No downloads yet.</p>
      ) : (
        <ul className="mt-4 grid list-none gap-2.5 p-0">
          {downloads.map((d) => (
            <li
              key={d.jobId}
              className="flex flex-wrap items-center gap-3.5 rounded-2xl bg-ink px-3.5 py-2.5 shadow-[0_20px_50px_rgba(5,8,60,0.35)]"
            >
              <div className="grid min-w-0 flex-1">
                <strong className="truncate font-semibold">
                  {d.title || d.url}
                </strong>
                <small className="text-[0.88rem] text-paper/65">
                  {[
                    d.artist,
                    d.ownerUsername,
                    new Date(d.createdAt).toLocaleString(),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                <small
                  className={
                    d.done
                      ? d.ok
                        ? "text-lemon"
                        : "text-red-300"
                      : "text-paper/65"
                  }
                >
                  {d.done
                    ? d.ok
                      ? d.message || "Done"
                      : d.message || "Failed"
                    : `${d.state} ${d.progress}%`}
                </small>
              </div>
              {d.ok && d.kind === "song" && d.title && d.artist ? (
                <SaveToDeviceButton title={d.title} artist={d.artist} />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
