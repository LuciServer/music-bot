import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AlbumShelf from '../album-shelf';
import type { MediaItem } from '@/types/music';

function album(id: string, catalogId: string | null, title: string): MediaItem {
  return {
    id,
    catalogId,
    title,
    artist: 'Artist',
    artwork: '',
    url: 'https://music.apple.com/us/album/x/1',
  };
}

describe('AlbumShelf', () => {
  it('renders album links, filters excluded/uncatalogued items and limits to 10', () => {
    const albums = Array.from({ length: 12 }, (_, index) =>
      album(`id-${index}`, `cat-${index}`, `Album ${index}`)
    );
    albums.push(album('no-catalog', null, 'No Catalog'));
    render(
      <AlbumShelf albums={albums} excludeId='cat-0' title='More from Artist' />
    );

    expect(screen.getByText('More from Artist')).toBeTruthy();
    expect(screen.getByText('10 albums')).toBeTruthy();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(10);
    expect(screen.queryByText('Album 0')).toBeNull();
    expect(screen.queryByText('No Catalog')).toBeNull();
    expect(links[0].getAttribute('href')).toBe('/albums/cat-1');
    expect(screen.getByText('Album 1')).toBeTruthy();
  });

  it('renders nothing when there are no matching albums', () => {
    const { container } = render(
      <AlbumShelf albums={[album('only', null, 'Hidden')]} title='More' />
    );
    expect(container.firstChild).toBeNull();
  });
});
