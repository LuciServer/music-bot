'use client';

import { useState } from 'react';
import { FileArchiveIcon, Loader2Icon } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';

interface DownloadPlaylistButtonProps {
  playlistId: string;
  title: string;
}

export default function DownloadPlaylistButton({
  playlistId,
  title,
}: DownloadPlaylistButtonProps) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function download() {
    if (busy) return;
    setBusy(true);
    try {
      const base = `/api/playlists/${encodeURIComponent(playlistId)}/download`;
      const metaRes = await fetch(`${base}?meta=1`, { cache: 'no-store' });
      if (!metaRes.ok) {
        const data = (await metaRes.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(data.error || `Download failed (${metaRes.status})`);
      }
      const meta = (await metaRes.json()) as { filename?: string };
      // Let the browser stream the zip straight to disk instead of buffering
      // the whole archive in memory via res.blob().
      const anchor = document.createElement('a');
      anchor.href = base;
      anchor.download = meta.filename || `${title}.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      variant='outline'
      size='sm'
      type='button'
      onClick={download}
      disabled={busy}
      title='Download playlist as ZIP'
      aria-label='Download playlist ZIP'
    >
      {busy ? (
        <Loader2Icon className='size-4 animate-spin' />
      ) : (
        <FileArchiveIcon className='size-4' />
      )}
      {busy ? 'Zipping' : 'Download ZIP'}
    </Button>
  );
}
