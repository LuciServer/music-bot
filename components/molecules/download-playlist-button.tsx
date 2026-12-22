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
      const res = await fetch(
        `/api/playlists/${encodeURIComponent(playlistId)}/download`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(data.error || `Download failed (${res.status})`);
      }
      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const utf8 = disposition.match(/filename\*=UTF-8''([^;]+)/i);
      const filename = utf8 ? decodeURIComponent(utf8[1]) : `${title}.zip`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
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
