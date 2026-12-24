'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2Icon, Share2Icon, Trash2Icon } from 'lucide-react';
import AddTrackButton from './add-track-button';
import ConfirmDialog from '@/components/molecules/confirm-dialog';
import DownloadButton from '@/components/molecules/download-button';
import DownloadPlaylistButton from '@/components/molecules/download-playlist-button';
import PlaylistSharing from './playlist-sharing';
import SaveToDeviceButton from '@/components/molecules/save-to-device-button';
import SearchForm from '@/components/molecules/search-form';
import { useToast } from '@/hooks/use-toast';
import { useScrollRestoration } from '@/hooks/use-scroll-restoration';
import { formatDuration } from '@/lib/format';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { MediaItem, PlaylistDetail } from '@/types/music';

interface PlaylistViewProps {
  id: string;
  add: string;
  isAdmin: boolean;
  canShare: boolean;
}

export default function PlaylistView({
  id,
  add,
  isAdmin,
  canShare,
}: PlaylistViewProps) {
  const router = useRouter();
  const toast = useToast();
  const [playlist, setPlaylist] = useState<PlaylistDetail | null>(null);
  const [addResults, setAddResults] = useState<MediaItem[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [error, setError] = useState('');
  useScrollRestoration(`/playlists/${id}`, !loading);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = add ? `?add=${encodeURIComponent(add)}` : '';
      const res = await fetch(
        `/api/playlists/${encodeURIComponent(id)}${query}`,
        { cache: 'no-store' }
      );
      const data = (await res.json()) as {
        playlist?: PlaylistDetail;
        addResults?: MediaItem[];
        canManage?: boolean;
        error?: string;
      };
      if (!res.ok || !data.playlist) {
        throw new Error(data.error || 'Could not load playlist');
      }
      setPlaylist(data.playlist);
      setAddResults(data.addResults || []);
      setCanManage(Boolean(data.canManage));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [id, add]);

  useEffect(() => {
    load();
  }, [load]);

  async function removePlaylist() {
    if (deleting || !playlist) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/playlists/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not delete playlist');
      toast(`Playlist "${playlist.title}" deleted`, 'success');
      setConfirmOpen(false);
      router.push('/playlists');
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
      setDeleting(false);
    }
  }

  return (
    <>
      <section className='relative overflow-hidden rounded-3xl border border-paper/10 bg-gradient-to-b from-blue-deep/80 via-ink/80 to-ink p-5 md:p-8'>
        <div className='flex flex-wrap items-end gap-6'>
          <div className='size-36 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-blue-deep to-ink shadow-2xl shadow-black/50 md:size-44'>
            {playlist?.artwork ? (
              <img
                src={playlist.artwork}
                alt=''
                className='size-full object-cover'
              />
            ) : null}
          </div>
          <div className='min-w-0 flex-1 md:min-w-[260px]'>
            <p className='mb-2 text-[0.7rem] font-semibold tracking-[0.2em] text-paper/60 uppercase'>
              Playlist
            </p>
            <h1 className='mb-2 font-display text-[clamp(2rem,5vw,3.4rem)] leading-[0.98] font-extrabold tracking-[-0.03em]'>
              {playlist ? playlist.title : 'Playlist'}
            </h1>
            <p className='mb-3 max-w-[60ch] text-sm text-paper/70'>
              {playlist?.description || 'Your Apple Music playlist.'}
            </p>
            <div className='flex flex-wrap items-center gap-3 text-xs text-paper/60'>
              <Link href='/playlists' className='text-lemon hover:underline'>
                ← Playlists
              </Link>
              {playlist ? <span>{playlist.tracks.length} tracks</span> : null}
              {isAdmin && playlist ? (
                <span title='Owner'>
                  Owner: {playlist.owner || 'Unassigned'}
                  {playlist.sharedWith?.length
                    ? ` · Shared with ${playlist.sharedWith.join(', ')}`
                    : ''}
                </span>
              ) : null}
            </div>
          </div>
          {playlist ? (
            <div className='flex items-center gap-2 self-start'>
              <DownloadPlaylistButton playlistId={id} title={playlist.title} />
              {canManage ? (
                <>
                  {isAdmin ? (
                    <Button
                      variant='outline'
                      size='icon-sm'
                      type='button'
                      onClick={() => setShareOpen(true)}
                      disabled={!canShare}
                      title={
                        canShare ? 'Share playlist' : 'No users to share with'
                      }
                      aria-label='Share playlist'
                    >
                      <Share2Icon className='size-4' />
                    </Button>
                  ) : null}
                  <Button
                    variant='destructive'
                    size='icon-sm'
                    type='button'
                    onClick={() => setConfirmOpen(true)}
                    disabled={deleting || loading}
                    title='Delete playlist'
                    aria-label='Delete playlist'
                  >
                    <Trash2Icon className='size-4' />
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      {error ? (
        <p className='mt-6 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3.5 text-sm break-words'>
          {error}
        </p>
      ) : null}

      {loading ? (
        <div
          className='flex min-h-[30vh] flex-col items-center justify-center gap-3 py-6 text-[0.95rem] text-paper/70'
          role='status'
          aria-live='polite'
        >
          <Loader2Icon className='size-8 animate-spin text-lemon' />
          <span>Loading…</span>
        </div>
      ) : playlist ? (
        <>
          {canManage ? (
            <section className='mt-6 rounded-2xl border border-paper/10 bg-ink/60 p-4'>
              <h2 className='mb-3 font-display text-base font-bold'>
                Add songs
              </h2>
              <SearchForm
                action={`/playlists/${encodeURIComponent(id)}`}
                param='add'
                defaultValue={add}
                placeholder='Search songs to add'
                label='Search songs to add'
                id='add'
                busy={loading}
              />
              {addResults.length > 0 ? (
                <ul className='mt-3 grid list-none gap-1 p-0'>
                  {addResults.map(s => (
                    <li
                      key={s.id}
                      className='flex items-center gap-3.5 rounded-xl px-2 py-2 transition hover:bg-paper/[0.05]'
                    >
                      <Link
                        href={
                          s.albumId
                            ? `/albums/${encodeURIComponent(s.albumId)}?track=${encodeURIComponent(s.id)}&from=${encodeURIComponent(id)}`
                            : `/songs/${encodeURIComponent(s.id)}?from=${encodeURIComponent(id)}`
                        }
                        className='flex min-w-0 flex-1 items-center gap-3.5 hover:underline'
                      >
                        <div className='size-11 shrink-0 overflow-hidden rounded-md bg-gradient-to-br from-blue-deep to-ink'>
                          {s.artwork ? (
                            <img
                              src={s.artwork}
                              alt=''
                              loading='lazy'
                              className='size-full object-cover'
                            />
                          ) : null}
                        </div>
                        <div className='grid min-w-0 flex-1'>
                          <strong className='truncate text-sm font-semibold'>
                            {s.title}
                          </strong>
                          <small className='truncate text-xs text-paper/55'>
                            {s.artist}
                          </small>
                        </div>
                      </Link>
                      <div className='flex min-w-0 shrink-0 items-center gap-1.5'>
                        <SaveToDeviceButton title={s.title} artist={s.artist} />
                        <AddTrackButton
                          playlistId={id}
                          songId={s.id}
                          title={s.title}
                          onAdded={load}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}

          <section className='mt-8'>
            <div className='mb-4 flex items-baseline justify-between gap-4'>
              <h2 className='font-display text-2xl font-extrabold tracking-tight'>
                Tracks
              </h2>
              <span className='text-xs text-paper/50'>
                {playlist.tracks.length} songs
              </span>
            </div>
            {playlist.tracks.length === 0 ? (
              <p className='text-paper/60'>Empty playlist.</p>
            ) : (
              <div className='w-full overflow-hidden rounded-2xl border border-paper/10 bg-ink/60'>
                <Table className='table-fixed'>
                  <TableHeader>
                    <TableRow className='border-paper/10 hover:bg-transparent'>
                      <TableHead className='h-10 w-12 px-4 text-right text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase'>
                        #
                      </TableHead>
                      <TableHead className='h-10 px-2 text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase'>
                        Title
                      </TableHead>
                      <TableHead className='h-10 w-16 px-2 text-right text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase'>
                        Time
                      </TableHead>
                      <TableHead className='h-10 w-28 px-4 text-right text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase'>
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {playlist.tracks.map((t, index) => {
                      const disc = t.discNumber || 1;
                      const showDisc =
                        playlist.tracks.some(
                          track => (track.discNumber || 1) > 1
                        ) &&
                        (index === 0 ||
                          (playlist.tracks[index - 1].discNumber || 1) !==
                            disc);
                      const titleContent = (
                        <>
                          <div className='size-11 shrink-0 overflow-hidden rounded-md bg-gradient-to-br from-blue-deep to-ink'>
                            {t.artwork ? (
                              <img
                                src={t.artwork}
                                alt=''
                                loading='lazy'
                                className='size-full object-cover'
                              />
                            ) : null}
                          </div>
                          <div className='grid min-w-0'>
                            <span className='flex min-w-0 items-center gap-2'>
                              <strong className='truncate text-sm font-semibold'>
                                {t.title}
                              </strong>
                              {t.explicit ? (
                                <span className='shrink-0 rounded bg-lemon/15 px-1 text-[0.6rem] font-bold text-lemon'>
                                  E
                                </span>
                              ) : null}
                            </span>
                            <small className='truncate text-xs text-paper/55'>
                              {t.artist}
                              {t.composer && t.composer !== t.artist
                                ? ` · ${t.composer}`
                                : ''}
                            </small>
                          </div>
                        </>
                      );
                      return (
                        <Fragment key={t.id}>
                          {showDisc ? (
                            <TableRow className='border-paper/[0.06] hover:bg-transparent'>
                              <TableCell
                                colSpan={4}
                                className='px-4 py-2 text-[0.65rem] font-semibold tracking-[0.16em] text-paper/40 uppercase'
                              >
                                Disc {disc}
                              </TableCell>
                            </TableRow>
                          ) : null}
                          <TableRow className='group border-paper/[0.06] hover:bg-paper/[0.05]'>
                            <TableCell className='w-12 px-4 py-2.5 text-right text-sm tabular-nums text-paper/40 transition group-hover:text-lemon'>
                              {index + 1}
                            </TableCell>
                            <TableCell className='px-2 py-2.5'>
                              {t.catalogId ? (
                                <Link
                                  href={
                                    t.albumId
                                      ? `/albums/${encodeURIComponent(t.albumId)}?track=${encodeURIComponent(t.catalogId)}&from=${encodeURIComponent(id)}`
                                      : `/songs/${encodeURIComponent(t.catalogId)}?from=${encodeURIComponent(id)}`
                                  }
                                  className='flex min-w-0 items-center gap-3.5 hover:underline'
                                >
                                  {titleContent}
                                </Link>
                              ) : (
                                <div className='flex min-w-0 items-center gap-3.5'>
                                  {titleContent}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className='w-16 px-2 py-2.5 text-right text-xs tabular-nums text-paper/45'>
                              {formatDuration(t.durationMs || 0)}
                            </TableCell>
                            <TableCell className='w-28 px-4 py-2.5 text-right'>
                              <div className='flex items-center justify-end gap-1.5 opacity-75 transition group-hover:opacity-100'>
                                <SaveToDeviceButton
                                  title={t.title}
                                  artist={t.artist}
                                />
                                <DownloadButton
                                  url={t.url}
                                  title={t.title}
                                  artist={t.artist}
                                  kind='song'
                                />
                              </div>
                            </TableCell>
                          </TableRow>
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>
        </>
      ) : null}

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className='gap-4 rounded-2xl border-paper/10 bg-ink p-5 text-paper shadow-[0_30px_70px_rgba(0,0,0,0.6)]'>
          <DialogHeader>
            <DialogTitle className='font-display text-lg font-bold'>
              Share playlist
            </DialogTitle>
            <DialogDescription className='text-paper/70'>
              Grant or revoke access for users.
            </DialogDescription>
          </DialogHeader>
          <PlaylistSharing playlistId={id} />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        title='Delete playlist'
        message={
          playlist
            ? `Delete "${playlist.title}"? This cannot be undone.`
            : 'Delete this playlist? This cannot be undone.'
        }
        confirmLabel='Delete playlist'
        busyLabel='Deleting'
        danger
        busy={deleting}
        onConfirm={removePlaylist}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
