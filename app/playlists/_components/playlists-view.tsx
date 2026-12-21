'use client';

import Link from 'next/link';
import type { LibraryPlaylist } from '@/types/music';

export default function PlaylistsView({
  playlists,
}: {
  playlists: LibraryPlaylist[];
}) {
  if (playlists.length === 0) {
    return <p className='text-paper/60'>No playlists.</p>;
  }

  return (
    <ul className='grid list-none grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-5 p-0'>
      {playlists.map(p => (
        <li key={p.id}>
          <Link
            href={`/playlists/${encodeURIComponent(p.id)}`}
            className='group block rounded-2xl bg-ink/50 p-4 text-paper no-underline transition hover:bg-ink'
          >
            <div className='relative mb-4 overflow-hidden rounded-xl bg-gradient-to-br from-blue-deep to-ink shadow-lg shadow-black/40'>
              {p.artwork ? (
                <img
                  src={p.artwork}
                  alt=''
                  loading='lazy'
                  className='block aspect-square w-full object-cover transition duration-300 group-hover:scale-[1.04]'
                />
              ) : (
                <div className='aspect-square w-full' aria-hidden='true' />
              )}
            </div>
            <strong className='block truncate text-base font-semibold'>
              {p.title}
            </strong>
            <small className='block truncate text-[0.82rem] text-paper/55'>
              {p.trackCount != null ? `${p.trackCount} tracks` : 'Playlist'}
              {p.owner ? ` · by ${p.owner}` : ''}
              {p.sharedWith?.length
                ? ` · shared with ${p.sharedWith.join(', ')}`
                : ''}
            </small>
          </Link>
        </li>
      ))}
    </ul>
  );
}
