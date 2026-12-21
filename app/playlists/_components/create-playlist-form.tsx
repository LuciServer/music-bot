'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2Icon, PlusIcon } from 'lucide-react';
import Input from '@/components/atoms/input';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';

interface CreatePlaylistFormProps {
  disabled?: boolean;
  onCancel?: () => void;
  onDone?: () => void;
}

export default function CreatePlaylistForm({
  disabled = false,
  onCancel,
  onDone,
}: CreatePlaylistFormProps) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  const locked = busy || disabled;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || locked) return;
    setBusy(true);
    try {
      const res = await fetch('/api/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          description: description.trim(),
        }),
      });
      const data = (await res.json()) as { id?: string | null; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not create playlist');
      toast(`Playlist "${trimmed}" created`, 'success');
      setName('');
      setDescription('');
      onDone?.();
      if (data.id) {
        router.push(`/playlists/${encodeURIComponent(data.id)}`);
      } else {
        router.refresh();
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className='grid gap-2.5' onSubmit={onSubmit}>
      <Input
        name='name'
        type='text'
        placeholder='Playlist name'
        value={name}
        onChange={event => setName(event.target.value)}
        required
        disabled={locked}
      />
      <Input
        name='description'
        type='text'
        placeholder='Description (optional)'
        value={description}
        onChange={event => setDescription(event.target.value)}
        disabled={locked}
      />
      <div className='mt-1 flex justify-end gap-2'>
        {onCancel ? (
          <Button
            variant='outline'
            type='button'
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </Button>
        ) : null}
        <Button type='submit' disabled={locked}>
          {busy ? (
            <Loader2Icon className='size-4 animate-spin' />
          ) : (
            <PlusIcon className='size-4' />
          )}
          {busy ? 'Creating' : 'Create playlist'}
        </Button>
      </div>
    </form>
  );
}
