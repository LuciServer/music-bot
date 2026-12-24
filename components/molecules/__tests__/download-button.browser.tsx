import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DownloadButton from '../download-button';
import { ToastContext, type ToastFn } from '@/providers/toast-provider';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderButton(
  toasts: [string, string | undefined][],
  props: { url: string | null }
) {
  const toast: ToastFn = (text, kind) => {
    toasts.push([text, kind]);
  };
  return render(
    <ToastContext.Provider value={toast}>
      <DownloadButton
        {...props}
        title='Song'
        artist='Artist'
        kind='song'
        showLabel
      />
    </ToastContext.Provider>
  );
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('DownloadButton', () => {
  it('renders nothing without a url', () => {
    const { container } = renderButton([], { url: null });
    expect(container.firstChild).toBeNull();
  });

  it('starts a download, polls the job and reports success', async () => {
    vi.useFakeTimers();
    const toasts: [string, string | undefined][] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/download') return jsonResponse({ id: 'job-1' });
      if (url === '/api/job/job-1') {
        return jsonResponse({
          id: 'job-1',
          url: 'https://music.apple.com/x',
          state: 'Done',
          progress: 100,
          done: true,
          ok: true,
          message: 'Files are in /srv/music',
          out_dir: '/srv/music',
        });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderButton(toasts, {
      url: 'https://music.apple.com/us/album/a/1',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));

    await advance(0);
    expect(toasts).toContainEqual(['Download started', 'info']);
    await advance(800);
    expect(toasts).toContainEqual(['Files are in /srv/music', 'success']);

    const firstCall = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(firstCall[0]).toBe('/api/download');
    expect(firstCall[1].method).toBe('POST');
    expect(JSON.parse(String(firstCall[1].body))).toEqual({
      url: 'https://music.apple.com/us/album/a/1',
      title: 'Song',
      artist: 'Artist',
      kind: 'song',
    });
  });

  it('reports start and polling failures as errors', async () => {
    vi.useFakeTimers();
    const toasts: [string, string | undefined][] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: 'Not allowed' }, 400))
    );
    renderButton(toasts, {
      url: 'https://music.apple.com/x',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    await advance(0);
    expect(toasts).toContainEqual(['Not allowed', 'error']);

    toasts.length = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/download') return jsonResponse({ id: 'job-2' });
      return jsonResponse({ error: 'Lost job' }, 500);
    });
    vi.stubGlobal('fetch', fetchMock);
    renderButton(toasts, {
      url: 'https://music.apple.com/y',
    });
    const buttons = screen.getAllByRole('button', { name: 'Download' });
    fireEvent.click(buttons[buttons.length - 1]);
    await advance(0);
    await advance(800);
    expect(toasts).toContainEqual(['Lost job', 'error']);
  });
});
