import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SaveToDeviceButton from '../save-to-device-button';
import { ToastContext, type ToastFn } from '@/providers/toast-provider';

function renderButton(
  toasts: [string, string | undefined][],
  props: { title: string; artist: string }
) {
  const toast: ToastFn = (text, kind) => {
    toasts.push([text, kind]);
  };
  return render(
    <ToastContext.Provider value={toast}>
      <SaveToDeviceButton {...props} showLabel />
    </ToastContext.Provider>
  );
}

describe('SaveToDeviceButton', () => {
  it('downloads the file, parses the filename and triggers an anchor click', async () => {
    const toasts: [string, string | undefined][] = [];
    const createUrl = vi.fn(() => 'blob:file');
    const revokeUrl = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createUrl,
      revokeObjectURL: revokeUrl,
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response('abc', {
            status: 200,
            headers: {
              'Content-Type': 'audio/mp4',
              'Content-Disposition':
                'attachment; filename="x.m4a"; filename*=UTF-8\'\'Artist%20-%20Song.m4a',
            },
          })
      )
    );

    renderButton(toasts, { title: 'Song', artist: 'Artist' });
    fireEvent.click(
      screen.getByRole('button', { name: 'Save "Song" to device' })
    );
    await waitFor(() => expect(createUrl).toHaveBeenCalledTimes(1));
    expect(revokeUrl).toHaveBeenCalledWith('blob:file');
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    expect(toasts).toEqual([]);
  });

  it('retries with refresh=1 on 404 and shows an error toast if still missing', async () => {
    const toasts: [string, string | undefined][] = [];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'File not found on server (download it first)',
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'File not found on server (download it first)',
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    renderButton(toasts, { title: 'Missing', artist: 'Artist' });
    fireEvent.click(
      screen.getByRole('button', { name: 'Save "Missing" to device' })
    );
    await waitFor(() =>
      expect(toasts).toContainEqual([
        'File not found on server (download it first)',
        'error',
      ])
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain('refresh=1');
  });
});
