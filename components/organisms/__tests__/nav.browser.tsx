import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const navState = vi.hoisted(() => ({
  pathname: '/',
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => navState.pathname,
  useRouter: () => ({
    push: navState.push,
    replace: navState.replace,
    refresh: navState.refresh,
  }),
}));

import Nav from '../nav';
import { ToastContext, type ToastFn } from '@/providers/toast-provider';

type TestUser = { username: string; role: 'admin' | 'user' };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockFetch(
  user: TestUser,
  overrides?: (url: string) => Response | null
) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const overridden = overrides?.(url);
      if (overridden) return overridden;
      if (url === '/api/auth/me') return jsonResponse({ user });
      if (url === '/api/auth/logout') return jsonResponse({ ok: true });
      if (url === '/api/auth/password') {
        const body = JSON.parse(String(init?.body)) as {
          currentPassword: string;
          newPassword: string;
        };
        if (body.currentPassword === 'wrong') {
          return jsonResponse({ error: 'Current password is incorrect' }, 400);
        }
        return jsonResponse({ ok: true });
      }
      return jsonResponse({}, 404);
    }
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderNav(
  toasts: [string, string | undefined][] = []
): [string, string | undefined][] {
  const toast: ToastFn = (text, kind) => {
    toasts.push([text, kind]);
  };
  render(
    <ToastContext.Provider value={toast}>
      <Nav />
    </ToastContext.Provider>
  );
  return toasts;
}

describe('Nav', () => {
  beforeEach(() => {
    navState.pathname = '/';
    navState.push.mockClear();
    navState.replace.mockClear();
    navState.refresh.mockClear();
  });

  it('renders nothing on the login page', () => {
    navState.pathname = '/login';
    const fetchMock = mockFetch({ username: 'admin', role: 'admin' });
    const { container } = render(
      <ToastContext.Provider value={() => {}}>
        <Nav />
      </ToastContext.Provider>
    );
    expect(container.firstChild).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows admin navigation and marks the active route', async () => {
    mockFetch({ username: 'admin', role: 'admin' });
    renderNav();
    const aside = screen.getByRole('complementary');
    await waitFor(() =>
      expect(within(aside).getByRole('link', { name: 'Users' })).toBeTruthy()
    );
    expect(within(aside).getByRole('link', { name: 'Home' })).toBeTruthy();
    expect(within(aside).getByRole('link', { name: 'Playlists' })).toBeTruthy();
    expect(within(aside).getByRole('link', { name: 'Downloads' })).toBeTruthy();
    expect(
      within(aside)
        .getByRole('link', { name: 'Home' })
        .getAttribute('aria-current')
    ).toBe('page');
  });

  it('hides admin-only navigation for members', async () => {
    mockFetch({ username: 'member', role: 'user' });
    renderNav();
    const aside = screen.getByRole('complementary');
    await waitFor(() =>
      expect(within(aside).getByRole('button', { name: 'member' })).toBeTruthy()
    );
    expect(within(aside).queryByRole('link', { name: 'Users' })).toBeNull();
  });

  it('collapses and expands the sidebar and persists the choice', async () => {
    mockFetch({ username: 'admin', role: 'admin' });
    renderNav();
    const aside = screen.getByRole('complementary');
    await waitFor(() =>
      expect(within(aside).getByRole('link', { name: 'Home' })).toBeTruthy()
    );

    fireEvent.click(
      within(aside).getByRole('button', { name: 'Close sidebar' })
    );
    expect(localStorage.getItem('sidebar-collapsed')).toBe('1');
    expect(aside.className).toContain('w-20');
    expect(within(aside).queryByText('Home')).toBeNull();
    const expand = within(aside).getByRole('button', {
      name: 'Expand sidebar',
    });
    fireEvent.click(expand);
    expect(localStorage.getItem('sidebar-collapsed')).toBe('0');
    expect(within(aside).getByText('Home')).toBeTruthy();
  });

  it('logs out via the logout endpoint', async () => {
    const fetchMock = mockFetch({ username: 'admin', role: 'admin' });
    renderNav();
    const aside = screen.getByRole('complementary');
    await waitFor(() =>
      expect(
        within(aside).getByRole('button', { name: 'Log out' })
      ).toBeTruthy()
    );
    fireEvent.click(within(aside).getByRole('button', { name: 'Log out' }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', {
        method: 'POST',
      })
    );
    expect(navState.push).toHaveBeenCalledWith('/login');
    expect(navState.refresh).toHaveBeenCalled();
  });

  it('changes password through the dialog and surfaces errors', async () => {
    const fetchMock = mockFetch({ username: 'admin', role: 'admin' });
    const toasts = renderNav();
    const aside = screen.getByRole('complementary');
    await waitFor(() =>
      expect(within(aside).getByRole('button', { name: 'admin' })).toBeTruthy()
    );

    fireEvent.click(within(aside).getByRole('button', { name: 'admin' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByPlaceholderText('Current password'), {
      target: { value: 'wrong' },
    });
    fireEvent.change(
      within(dialog).getByPlaceholderText('New password (6+ chars)'),
      { target: { value: 'new-pass' } }
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Change password' })
    );
    await waitFor(() =>
      expect(toasts).toContainEqual(['Current password is incorrect', 'error'])
    );

    fireEvent.change(within(dialog).getByPlaceholderText('Current password'), {
      target: { value: 'right' },
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Change password' })
    );
    await waitFor(() =>
      expect(toasts).toContainEqual(['Password changed', 'success'])
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/password',
      expect.objectContaining({ method: 'POST' })
    );
  });
});
