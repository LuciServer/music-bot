import { expect, type Page } from '@playwright/test';
import { E2E_PORT } from '../playwright.config';

export const BASE = `http://127.0.0.1:${E2E_PORT}`;

export const PLAYLISTS = {
  adminPrivate: {
    id: 'p-admin',
    title: 'Admin Private',
    trackCount: 1,
    artwork: '',
  },
  memberOwned: {
    id: 'p-member',
    title: 'Member Owned',
    trackCount: 1,
    artwork: '',
  },
  shared: {
    id: 'p-shared',
    title: 'Shared With Member',
    trackCount: 1,
    artwork: '',
  },
};

const TRACKS = {
  id: 'track-1',
  title: 'Test Track',
  artist: 'Test Artist',
  artwork: '',
  url: 'https://music.apple.com/us/album/a/1',
  catalogId: 'c-1',
  albumId: 'al-1',
  durationMs: 180000,
  trackNumber: 1,
  discNumber: 1,
  explicit: false,
};

export async function loginAs(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export async function logout(page: Page) {
  await page.getByRole('button', { name: 'Log out' }).first().click();
  await expect(page).toHaveURL(/\/login/);
}

/**
 * Stub the Apple-backed library endpoints with deterministic data for UI
 * assertions. Authorization (401/403) and ownership live on the real server
 * routes and are asserted through page.request in the specs.
 */
export async function stubAppleEndpoints(
  page: Page,
  playlists: (typeof PLAYLISTS.adminPrivate)[]
) {
  await page.route('**/api/library**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        playlists,
        songs: [
          {
            id: 'lib-1',
            catalogId: 'c-1',
            albumId: 'al-1',
            title: 'Saved Song',
            artist: 'Artist',
            artwork: '',
            url: null,
          },
        ],
        albums: [
          {
            id: 'lib-a1',
            catalogId: 'al-1',
            title: 'Saved Album',
            artist: 'Artist',
            artwork: '',
            url: null,
          },
        ],
      }),
    })
  );
  await page.route('**/api/playlists/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const id = url.pathname.split('/').pop() || '';
    const isMemberOwned = url.pathname.endsWith('/p-member');
    if (req.method() === 'GET' && !url.pathname.endsWith('/access')) {
      const list = [
        PLAYLISTS.adminPrivate,
        PLAYLISTS.memberOwned,
        PLAYLISTS.shared,
      ].find(p => p.id === id);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          playlist: {
            id,
            title: list?.title || 'Playlist',
            description: '',
            artwork: '',
            tracks: [TRACKS],
          },
          addResults: [],
          canManage: isMemberOwned || id === 'p-admin',
        }),
      });
      return;
    }
    await route.continue();
  });
}
