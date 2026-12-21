'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Loader2Icon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  UploadIcon,
  XIcon,
} from 'lucide-react';
import CreatePlaylistForm from './create-playlist-form';
import ImportSpotifyForm from './import-spotify-form';
import Input from '@/components/atoms/input';
import PlaylistsView from './playlists-view';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useScrollRestoration } from '@/hooks/use-scroll-restoration';
import type { LibraryData } from '@/types/music';

type ModalKind = 'new' | 'import' | null;

const PlaylistsPage = () => {
  const toast = useToast();
  const [lib, setLib] = useState<LibraryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<ModalKind>(null);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query.trim().toLowerCase(), 250);
  useScrollRestoration('/playlists', !loading);

  const load = useCallback(
    async (refresh = false) => {
      if (refresh) setSyncing(true);
      else setLoading(true);
      setError('');
      try {
        const res = await fetch(`/api/library${refresh ? '?refresh=1' : ''}`, {
          cache: 'no-store',
        });
        const data = (await res.json()) as LibraryData & { error?: string };
        if (!res.ok) throw new Error(data.error || 'Could not load playlists');
        setLib(data);
        if (refresh) toast('Playlists synced', 'success');
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (refresh) {
          toast(message, 'error');
        } else {
          setError(message);
          setLib(null);
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    load();
  }, [load]);

  const filtered = lib
    ? lib.playlists.filter(p => p.title.toLowerCase().includes(debouncedQuery))
    : [];

  return (
    <>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <h1 className="mb-3 mr-auto mt-4 font-display text-[clamp(2.2rem,6vw,3.6rem)] leading-[0.98] font-extrabold tracking-[-0.03em] [font-variation-settings:'wdth'_78]">
          Your <span className='text-lemon'>playlists</span>
        </h1>
        <div className='flex flex-wrap items-center gap-2'>
          <Button
            type='button'
            onClick={() => setModal('new')}
            disabled={loading || syncing}
            className='h-11'
          >
            <PlusIcon className='size-4' />
            New
          </Button>
          <Button
            variant='outline'
            type='button'
            onClick={() => setModal('import')}
            disabled={loading || syncing}
            className='h-11'
          >
            <UploadIcon className='size-4' />
            Import
          </Button>
          <Button
            variant='outline'
            type='button'
            onClick={() => load(true)}
            disabled={loading || syncing}
            className='h-11'
          >
            {syncing ? (
              <Loader2Icon className='size-4 animate-spin' />
            ) : (
              <RefreshCwIcon className='size-4' />
            )}
            Sync
          </Button>
        </div>
      </div>
      {error ? (
        <p className='mt-4 rounded-xl border border-red-400/40 bg-red-400/15 px-4 py-3.5 break-words'>
          {error}. Export your music.apple.com cookies (Netscape format) to{' '}
          <code>config/cookies.txt</code> and reload.
        </p>
      ) : loading ? (
        <div
          className='flex min-h-[30vh] flex-col items-center justify-center gap-3 py-6 text-[0.95rem] text-paper/75'
          role='status'
          aria-live='polite'
        >
          <Loader2Icon className='size-8 animate-spin text-lemon' />
          <span>Loading…</span>
        </div>
      ) : lib ? (
        <>
          <div className='relative mb-4 mt-2'>
            <label className='sr-only' htmlFor='playlist-search'>
              Search playlists
            </label>
            <SearchIcon className='pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-paper/50' />
            <Input
              id='playlist-search'
              type='search'
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder='Search playlists'
              className='pr-10 pl-10'
            />
            {query ? (
              <button
                type='button'
                onClick={() => setQuery('')}
                aria-label='Clear search'
                title='Clear'
                className='absolute top-1/2 right-3 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-paper/50 transition hover:bg-paper/10 hover:text-paper'
              >
                <XIcon className='size-4' />
              </button>
            ) : null}
          </div>
          <h2 className='mb-2.5 mt-4 font-display text-lg font-bold text-lemon'>
            Playlists ({filtered.length}
            {debouncedQuery ? ` of ${lib.playlists.length}` : ''})
          </h2>
          <PlaylistsView playlists={filtered} />
        </>
      ) : null}

      <Dialog
        open={modal === 'new'}
        onOpenChange={open => {
          if (!open) setModal(null);
        }}
      >
        <DialogContent className='gap-4 rounded-2xl border-paper/15 bg-ink p-5 text-paper shadow-[0_30px_70px_rgba(5,8,60,0.6)]'>
          <DialogHeader>
            <DialogTitle className='font-display text-lg font-bold'>
              New playlist
            </DialogTitle>
            <DialogDescription className='text-paper/80'>
              Create an empty playlist in your Apple Music library.
            </DialogDescription>
          </DialogHeader>
          <CreatePlaylistForm
            disabled={loading}
            onCancel={() => setModal(null)}
            onDone={() => setModal(null)}
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={modal === 'import'}
        onOpenChange={open => {
          if (!open) setModal(null);
        }}
      >
        <DialogContent className='gap-4 rounded-2xl border-paper/15 bg-ink p-5 text-paper shadow-[0_30px_70px_rgba(5,8,60,0.6)]'>
          <DialogHeader>
            <DialogTitle className='font-display text-lg font-bold'>
              Import from Spotify
            </DialogTitle>
            <DialogDescription className='text-paper/80'>
              Paste a public Spotify playlist link or ID and pick a target
              playlist.
            </DialogDescription>
          </DialogHeader>
          <ImportSpotifyForm
            playlists={lib?.playlists || []}
            disabled={loading || syncing}
            onCancel={() => setModal(null)}
            onDone={() => setModal(null)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
};

export default PlaylistsPage;
