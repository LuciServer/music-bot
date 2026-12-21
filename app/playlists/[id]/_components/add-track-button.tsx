'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2Icon, PlusIcon } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';

interface AddTrackButtonProps {
  playlistId: string;
  songId: string;
  title?: string;
  onAdded?: () => void;
}

export default function AddTrackButton({
  playlistId,
  songId,
  title,
  onAdded,
}: AddTrackButtonProps) {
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
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ songId }),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not add song');
      toast(`Added${title ? ` "${title}"` : ''} to playlist`, 'success');
      if (onAdded) onAdded();
      else router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type='button' size='sm' onClick={add} disabled={busy}>
      {busy ? (
        <Loader2Icon className='size-4 animate-spin' />
      ) : (
        <PlusIcon className='size-4' />
      )}
      {busy ? 'Adding' : 'Add'}
    </Button>
  );
}
