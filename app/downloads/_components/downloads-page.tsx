'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2Icon, RefreshCwIcon } from 'lucide-react';
import SaveToDeviceButton from '@/components/molecules/save-to-device-button';
import { useScrollRestoration } from '@/hooks/use-scroll-restoration';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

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
  const [error, setError] = useState('');
  useScrollRestoration('/downloads', !loading);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/downloads', { cache: 'no-store' });
      const data = (await res.json()) as {
        downloads?: DownloadRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not load downloads');
      setDownloads(data.downloads || []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const hasActive = downloads.some(d => !d.done);

  useEffect(() => {
    if (!hasActive) return;
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [hasActive, load]);

  return (
    <>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <h1 className="mb-3 mr-auto mt-4 font-display text-[clamp(2.2rem,6vw,3.6rem)] leading-[0.98] font-extrabold tracking-[-0.03em] [font-variation-settings:'wdth'_78]">
          Your <span className='text-lemon'>downloads</span>
        </h1>
        <Button variant='outline' type='button' onClick={load} className='h-11'>
          <RefreshCwIcon className='size-4' />
          Refresh
        </Button>
      </div>
      {error ? (
        <p className='mt-4 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3.5 text-sm break-words'>
          {error}
        </p>
      ) : loading ? (
        <div
          className='flex min-h-[30vh] flex-col items-center justify-center gap-3 py-6 text-[0.95rem] text-paper/70'
          role='status'
          aria-live='polite'
        >
          <Loader2Icon className='size-8 animate-spin text-lemon' />
          <span>Loading…</span>
        </div>
      ) : (
        <div className='mt-4 w-full overflow-hidden rounded-2xl border border-paper/10 bg-ink/60'>
          <Table className='table-fixed'>
            <TableHeader>
              <TableRow className='border-paper/10 hover:bg-transparent'>
                <TableHead className='h-10 w-12 px-4 text-right text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase'>
                  #
                </TableHead>
                <TableHead className='h-10 px-2 text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase'>
                  Track
                </TableHead>
                <TableHead className='h-10 w-44 px-2 text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase max-sm:w-32'>
                  Status
                </TableHead>
                <TableHead className='h-10 w-[34%] px-2 text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase'>
                  Location
                </TableHead>
                <TableHead className='h-10 w-20 px-4 text-right text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase'>
                  Save
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {downloads.length === 0 ? (
                <TableRow className='hover:bg-transparent'>
                  <TableCell
                    colSpan={5}
                    className='h-24 text-center text-sm text-paper/50'
                  >
                    No downloads yet.
                  </TableCell>
                </TableRow>
              ) : (
                downloads.map((d, index) => (
                  <TableRow
                    key={d.jobId}
                    className='border-paper/[0.06] hover:bg-paper/[0.05]'
                  >
                    <TableCell className='w-12 px-4 py-2.5 text-right text-sm tabular-nums text-paper/40'>
                      {index + 1}
                    </TableCell>
                    <TableCell className='px-2 py-2.5'>
                      <div className='grid min-w-0'>
                        <strong className='truncate text-sm font-semibold'>
                          {d.title || d.url}
                        </strong>
                        <small className='truncate text-xs text-paper/55'>
                          {[
                            d.artist,
                            d.ownerUsername,
                            new Date(d.createdAt).toLocaleString(),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </div>
                    </TableCell>
                    <TableCell className='w-44 px-2 py-2.5 text-sm whitespace-normal max-sm:w-32'>
                      <span
                        className={
                          d.done
                            ? d.ok
                              ? 'text-lemon'
                              : 'text-red-300'
                            : 'text-paper/60'
                        }
                        title={d.message}
                      >
                        {d.done
                          ? d.ok
                            ? 'Done'
                            : d.message || 'Failed'
                          : `${d.state} ${d.progress}%`}
                      </span>
                    </TableCell>
                    <TableCell className='w-[34%] overflow-hidden px-2 py-2.5'>
                      {d.outDir ? (
                        <span
                          className='block max-w-full truncate font-mono text-xs text-paper/60'
                          title={d.outDir}
                        >
                          {d.outDir}
                        </span>
                      ) : (
                        <span className='text-xs text-paper/30'>—</span>
                      )}
                    </TableCell>
                    <TableCell className='w-20 px-4 py-2.5 text-right'>
                      {d.ok && d.kind === 'song' && d.title && d.artist ? (
                        <div className='flex justify-end'>
                          <SaveToDeviceButton
                            title={d.title}
                            artist={d.artist}
                          />
                        </div>
                      ) : (
                        <span className='text-xs text-paper/30'>—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
