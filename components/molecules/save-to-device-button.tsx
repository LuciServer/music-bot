'use client';

import { useState } from 'react';
import { FileDownIcon, Loader2Icon } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';

interface SaveToDeviceButtonProps {
  title: string;
  artist: string;
  showLabel?: boolean;
}

export default function SaveToDeviceButton({
  title,
  artist,
  showLabel = false,
}: SaveToDeviceButtonProps) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      const query = new URLSearchParams({ title, artist }).toString();
      let res = await fetch(`/api/file?${query}`, { cache: 'no-store' });
      if (res.status === 404) {
        res = await fetch(`/api/file?${query}&refresh=1`, {
          cache: 'no-store',
        });
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || `Download failed (${res.status})`);
      }
      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const utf8 = disposition.match(/filename\*=UTF-8''([^;]+)/i);
      const filename = utf8
        ? decodeURIComponent(utf8[1])
        : `${artist} - ${title}.m4a`;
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
      size={showLabel ? 'default' : 'icon-sm'}
      type='button'
      onClick={save}
      disabled={busy}
      aria-label={`Save "${title}" to device`}
      title='Save to device'
    >
      {busy ? (
        <Loader2Icon className='size-4 animate-spin' />
      ) : (
        <FileDownIcon className='size-4' />
      )}
      {showLabel ? 'Save to device' : null}
    </Button>
  );
}
