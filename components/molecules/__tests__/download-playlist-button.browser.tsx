import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DownloadPlaylistButton from '@/components/molecules/download-playlist-button';
import { ToastContext, type ToastFn } from '@/providers/toast-provider';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderButton(toasts: [string, string | undefined][]) {
  const toast: ToastFn = (text, kind) => {
    toasts.push([text, kind]);
  };
  render(
    <ToastContext.Provider value={toast}>
      <DownloadPlaylistButton playlistId='p 1' title='Fallback' />
    </ToastContext.Provider>
  );
}

describe('DownloadPlaylistButton', () => {
  it('preflights metadata and triggers a streamed download anchor', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ filename: 'My List.zip' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
    );
    vi.stubGlobal('fetch', fetchMock);
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      clicked.push(this);
    });

    renderButton([]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Download playlist ZIP' })
    );
    await waitFor(() => expect(clicked).toHaveLength(1));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/playlists/p%201/download?meta=1',
      { cache: 'no-store' }
    );
    expect(clicked[0].getAttribute('href')).toBe(
      '/api/playlists/p%201/download'
    );
    expect(clicked[0].getAttribute('download')).toBe('My List.zip');
  });

  it('shows an error toast and does not navigate when the preflight fails', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error: 'No playlist tracks found on server (download them first)',
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        )
    );
    vi.stubGlobal('fetch', fetchMock);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    const toasts: [string, string | undefined][] = [];

    renderButton(toasts);
    fireEvent.click(
      screen.getByRole('button', { name: 'Download playlist ZIP' })
    );
    await waitFor(() => expect(toasts).toHaveLength(1));

    expect(toasts[0]).toEqual([
      'No playlist tracks found on server (download them first)',
      'error',
    ]);
    expect(clickSpy).not.toHaveBeenCalled();
  });
});
