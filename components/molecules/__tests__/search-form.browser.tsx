import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace }),
}));

import SearchForm from '../search-form';

describe('SearchForm', () => {
  beforeEach(() => {
    nav.replace.mockClear();
  });

  it('debounces typing into a router.replace navigation', async () => {
    render(
      <SearchForm action='/' param='q' label='Search Apple Music' delay={5} />
    );
    const input = screen.getByLabelText(
      'Search Apple Music'
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'daft punk' } });
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith('/?q=daft%20punk', {
        scroll: false,
      })
    );
  });

  it('clears the query back to the bare action', async () => {
    render(
      <SearchForm
        action='/playlists/p1'
        param='add'
        defaultValue='hello'
        label='Add songs'
        delay={5}
      />
    );
    const input = screen.getByLabelText('Add songs') as HTMLInputElement;
    expect(input.value).toBe('hello');
    fireEvent.change(input, { target: { value: '' } });
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith('/playlists/p1', {
        scroll: false,
      })
    );
    expect(nav.replace).not.toHaveBeenCalledWith(
      '/playlists/p1?add=',
      expect.anything()
    );
  });

  it('shows a clear button that resets the input', async () => {
    render(<SearchForm action='/' label='Search' delay={5} />);
    const input = screen.getByLabelText('Search') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'abc' } });
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith('/?q=abc', {
        scroll: false,
      })
    );
    const clear = screen.getByRole('button', { name: 'Clear search' });
    fireEvent.click(clear);
    expect(input.value).toBe('');
    await waitFor(() =>
      expect(nav.replace).toHaveBeenLastCalledWith('/', { scroll: false })
    );
  });
});
