import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_ADMIN, E2E_USER, FAKE_BASE } from '../playwright.config';
import { loginAs, logout } from './fixtures';

const ADMIN_SONG_URL =
  'https://music.apple.com/us/album/test-album/2001?i=1001';
const ALBUM_URL = 'https://music.apple.com/us/album/test-album/2001';
const SPOTIFY_ID = '37i9dQZF1DXcBWIGoYBM5M';

async function resetFake(page: Page) {
  const res = await page.request.post(`${FAKE_BASE}/__reset`);
  expect(res.ok()).toBeTruthy();
}

async function fakeState(page: Page) {
  const res = await page.request.get(`${FAKE_BASE}/__state`);
  return (await res.json()) as {
    jobs: { id: string; state: string; progress: number; done: boolean }[];
    downloads: { id: string; url: string }[];
    playlists: { id: string; name: string; trackIds: string[] }[];
    notifications: string[];
  };
}

test.describe('API routes and UI flows', () => {
  test('unauthenticated APIs are 401; search and library routes', async ({
    page,
    request,
  }) => {
    expect((await request.get('/api/search?q=test')).status()).toBe(401);
    expect((await request.get('/api/library')).status()).toBe(401);
    expect((await request.get('/api/file?title=x&artist=y')).status()).toBe(
      401
    );

    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await resetFake(page);

    expect((await page.request.get('/api/search')).status()).toBe(400);

    const searchRes = await page.request.get('/api/search?q=Test');
    expect(searchRes.status()).toBe(200);
    const search = await searchRes.json();
    expect(
      search.results.songs.some(
        (s: { title: string }) => s.title === 'Test Track'
      )
    ).toBe(true);
    expect(
      search.results.albums.some(
        (a: { title: string }) => a.title === 'Test Album'
      )
    ).toBe(true);
    expect(search.results.songs[0].artwork).toBe(
      `${FAKE_BASE}/img/300x300.png`
    );
    expect(
      (await page.request.get('/api/search?q=Test&refresh=1')).status()
    ).toBe(200);
    const empty = await (await page.request.get('/api/search?q=zzzzzz')).json();
    expect(empty.results.songs).toEqual([]);
    expect(empty.results.albums).toEqual([]);

    const libRes = await page.request.get('/api/library');
    expect(libRes.status()).toBe(200);
    const lib = await libRes.json();
    const ids = lib.playlists.map((p: { id: string }) => p.id);
    expect(ids).toEqual(['p-admin', 'p-member', 'p-shared']);
    const admin = lib.playlists.find((p: { id: string }) => p.id === 'p-admin');
    expect(admin.owner).toBe(E2E_ADMIN.username);
    const shared = lib.playlists.find(
      (p: { id: string }) => p.id === 'p-shared'
    );
    expect(shared.sharedWith).toContain(E2E_USER.username);
    expect(lib.songs[0].title).toBe('Saved Song');
    expect(lib.songs[0].catalogId).toBe('1001');
    expect(lib.songs[0].albumId).toBe('2001');
    expect(lib.albums[0].title).toBe('Saved Album');

    await page.request.post(`${FAKE_BASE}/__fail-amp`, {
      data: { enabled: true },
    });
    expect((await page.request.get('/api/library?refresh=1')).status()).toBe(
      502
    );
    await page.request.post(`${FAKE_BASE}/__fail-amp`, {
      data: { enabled: false },
    });
  });

  test('member library filtering and playlist access routes', async ({
    page,
  }) => {
    await loginAs(page, E2E_USER.username, E2E_USER.password);
    await resetFake(page);

    const lib = await (await page.request.get('/api/library')).json();
    expect(lib.playlists.map((p: { id: string }) => p.id)).toEqual([
      'p-member',
      'p-shared',
    ]);
    expect(lib.songs).toEqual([]);
    expect(lib.albums).toEqual([]);

    const shared = await page.request.get('/api/playlists/p-shared');
    expect(shared.status()).toBe(200);
    const sharedBody = await shared.json();
    expect(sharedBody.playlist.title).toBe('Shared With Member');
    expect(sharedBody.canManage).toBe(false);
    expect(sharedBody.addResults).toEqual([]);
    expect(sharedBody.playlist.tracks[0].catalogId).toBe('1003');

    const addAsMember = await page.request.get(
      '/api/playlists/p-shared?add=Test'
    );
    expect((await addAsMember.json()).addResults).toEqual([]);

    expect((await page.request.get('/api/playlists/p-admin')).status()).toBe(
      403
    );
    expect((await page.request.delete('/api/playlists/p-admin')).status()).toBe(
      403
    );
    expect(
      (
        await page.request.post('/api/playlists/p-admin/tracks', {
          data: { songId: '1001' },
        })
      ).status()
    ).toBe(403);

    const created = await page.request.post('/api/playlists', {
      data: { name: 'Member Created', description: '' },
    });
    expect(created.status()).toBe(201);
    const memberPlaylistId = (await created.json()).id as string;
    expect(memberPlaylistId).toMatch(/^p-new-/);
    const deleted = await page.request.delete(
      `/api/playlists/${memberPlaylistId}`
    );
    expect(deleted.status()).toBe(200);
    const state = await fakeState(page);
    expect(state.playlists.some(p => p.id === memberPlaylistId)).toBe(false);

    await page.goto('/');
    await expect(
      page.getByText('Search for songs or albums to get started.')
    ).toBeVisible();
  });

  test('playlist create, detail, add-track and delete routes', async ({
    page,
  }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await resetFake(page);

    expect(
      (
        await page.request.post('/api/playlists', {
          data: { name: '', description: '' },
        })
      ).status()
    ).toBe(400);

    const created = await page.request.post('/api/playlists', {
      data: { name: 'API Created', description: 'Made by test' },
    });
    expect(created.status()).toBe(201);
    const id = (await created.json()).id as string;
    expect(id).toMatch(/^p-new-/);

    const detail = await (
      await page.request.get(`/api/playlists/${id}`)
    ).json();
    expect(detail.playlist.title).toBe('API Created');
    expect(detail.playlist.description).toBe('Made by test');
    expect(detail.canManage).toBe(true);
    expect(detail.playlist.owner).toBe(E2E_ADMIN.username);
    expect(detail.playlist.sharedWith).toEqual([]);

    const addSearch = await (
      await page.request.get(`/api/playlists/${id}?add=Test`)
    ).json();
    expect(
      addSearch.addResults.some((s: { id: string }) => s.id === '1001')
    ).toBe(true);

    const added = await page.request.post(`/api/playlists/${id}/tracks`, {
      data: { songId: '1001' },
    });
    expect(added.status()).toBe(201);
    expect(
      (
        await page.request.post(`/api/playlists/${id}/tracks`, {
          data: {},
        })
      ).status()
    ).toBe(400);

    const refreshed = await (
      await page.request.get(`/api/playlists/${id}?refresh=1`)
    ).json();
    expect(refreshed.playlist.tracks).toHaveLength(1);
    expect(refreshed.playlist.tracks[0].title).toBe('Test Track');
    expect(refreshed.playlist.tracks[0].albumId).toBe('2001');
    expect(refreshed.playlist.tracks[0].durationMs).toBe(180000);

    expect((await page.request.delete(`/api/playlists/${id}`)).status()).toBe(
      200
    );
    const state = await fakeState(page);
    expect(state.playlists.some(p => p.id === id)).toBe(false);
    expect((await page.request.get(`/api/playlists/${id}`)).status()).toBe(502);
    expect(
      (await page.request.delete('/api/playlists/p-unknown')).status()
    ).toBe(400);
  });

  test('spotify import route', async ({ page }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await resetFake(page);

    expect(
      (
        await page.request.post('/api/import/spotify', {
          data: { url: 'not-a-playlist' },
        })
      ).status()
    ).toBe(400);
    expect(
      (
        await page.request.post('/api/import/spotify', {
          data: { url: '1111111111111111111111' },
        })
      ).status()
    ).toBe(400);

    const imported = await page.request.post('/api/import/spotify', {
      data: {
        url: `https://open.spotify.com/playlist/${SPOTIFY_ID}`,
        playlistId: '',
      },
    });
    expect(imported.status()).toBe(200);
    const body = await imported.json();
    expect(body.created).toBe(true);
    expect(body.name).toBe('Spoti Mix');
    expect(body.total).toBe(3);
    expect(body.matched).toBe(2);
    expect(body.added).toBe(2);
    expect(body.unmatched).toHaveLength(1);
    expect(body.unmatched[0].title).toBe('Nonexistent Tune');

    const detail = await (
      await page.request.get(`/api/playlists/${body.playlistId}`)
    ).json();
    const titles = detail.playlist.tracks.map(
      (t: { title: string }) => t.title
    );
    expect(titles).toContain('Test Track');
    expect(titles).toContain('Other Song');

    const target = await page.request.post('/api/playlists', {
      data: { name: 'Import Target' },
    });
    const targetId = (await target.json()).id as string;
    const intoExisting = await (
      await page.request.post('/api/import/spotify', {
        data: { url: SPOTIFY_ID, playlistId: targetId },
      })
    ).json();
    expect(intoExisting.created).toBe(false);
    expect(intoExisting.added).toBe(2);
    const targetDetail = await (
      await page.request.get(`/api/playlists/${targetId}`)
    ).json();
    expect(targetDetail.playlist.tracks).toHaveLength(2);

    await logout(page);
    await loginAs(page, E2E_USER.username, E2E_USER.password);
    expect(
      (
        await page.request.post('/api/import/spotify', {
          data: { url: SPOTIFY_ID, playlistId: targetId },
        })
      ).status()
    ).toBe(403);
    await logout(page);
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await page.request.delete(`/api/playlists/${targetId}`);
    await page.request.delete(`/api/playlists/${body.playlistId}`);
  });
});

test.describe('downloads, file and UI flows', () => {
  test('download, job and downloads routes', async ({ page }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await resetFake(page);

    expect(
      (
        await page.request.post('/api/download', {
          data: { url: 'https://example.com/not-apple' },
        })
      ).status()
    ).toBe(400);

    const start = await page.request.post('/api/download', {
      data: {
        url: ADMIN_SONG_URL,
        title: 'Test Track',
        artist: 'Test Artist',
        kind: 'song',
      },
    });
    expect(start.status()).toBe(202);
    const jobId = (await start.json()).id as string;
    let state = await fakeState(page);
    expect(state.downloads).toContainEqual({ id: jobId, url: ADMIN_SONG_URL });

    const queued = await page.request.get(`/api/job/${jobId}`);
    expect(queued.status()).toBe(200);
    expect((await queued.json()).done).toBe(false);

    await page.request.post(`${FAKE_BASE}/__jobs/${jobId}`, {
      data: { state: 'Downloading', progress: 55 },
    });
    const progress = await (await page.request.get(`/api/job/${jobId}`)).json();
    expect(progress.progress).toBe(55);
    expect(progress.state).toBe('Downloading');

    await page.request.post(`${FAKE_BASE}/__jobs/${jobId}`, {
      data: {
        state: 'Done',
        progress: 100,
        done: true,
        ok: true,
        message: 'Files are in /srv/music',
        out_dir: '/srv/music',
      },
    });
    const done = await (await page.request.get(`/api/job/${jobId}`)).json();
    expect(done.done).toBe(true);

    const list = await (await page.request.get('/api/downloads')).json();
    const row = list.downloads.find(
      (d: { jobId: string }) => d.jobId === jobId
    );
    expect(row.title).toBe('Test Track');
    expect(row.artist).toBe('Test Artist');
    expect(row.kind).toBe('song');
    expect(row.state).toBe('Done');
    expect(row.ok).toBe(true);
    expect(row.message).toBe('Files are in /srv/music');
    expect(row.outDir).toBe('/srv/music');
    expect(row.ownerUsername).toBe(E2E_ADMIN.username);

    const second = await page.request.post('/api/download', {
      data: { url: ALBUM_URL, kind: 'album' },
    });
    const secondId = (await second.json()).id as string;
    await page.request.post(`${FAKE_BASE}/__jobs/${secondId}`, {
      data: { state: 'Downloading', progress: 42 },
    });
    const refreshed = await (await page.request.get('/api/downloads')).json();
    const secondRow = refreshed.downloads.find(
      (d: { jobId: string }) => d.jobId === secondId
    );
    expect(secondRow.state).toBe('Downloading');
    expect(secondRow.progress).toBe(42);
    expect(secondRow.done).toBe(false);

    expect((await page.request.get('/api/job/unknown-job')).status()).toBe(404);

    await page.request.post(`${FAKE_BASE}/__download-error`, {
      data: { enabled: true },
    });
    expect(
      (
        await page.request.post('/api/download', {
          data: { url: ADMIN_SONG_URL, title: 'Fail Song' },
        })
      ).status()
    ).toBe(400);
    const afterFail = await (await page.request.get('/api/downloads')).json();
    expect(
      afterFail.downloads.some(
        (d: { title?: string }) => d.title === 'Fail Song'
      )
    ).toBe(false);
    await page.request.post(`${FAKE_BASE}/__download-error`, {
      data: { enabled: false },
    });

    await page.request.post(`${FAKE_BASE}/__ignore-job-id`, {
      data: { enabled: true },
    });
    const rekeyed = await page.request.post('/api/download', {
      data: { url: ADMIN_SONG_URL },
    });
    const rekeyedId = (await rekeyed.json()).id as string;
    expect(rekeyedId).toMatch(/^job-/);
    const rekeyedList = await (await page.request.get('/api/downloads')).json();
    expect(
      rekeyedList.downloads.some(
        (d: { jobId: string }) => d.jobId === rekeyedId
      )
    ).toBe(true);
    await page.request.post(`${FAKE_BASE}/__ignore-job-id`, {
      data: { enabled: false },
    });

    await logout(page);
    await loginAs(page, E2E_USER.username, E2E_USER.password);
    expect((await page.request.get(`/api/job/${jobId}`)).status()).toBe(403);
    const memberStart = await page.request.post('/api/download', {
      data: { url: ADMIN_SONG_URL, title: 'Member Song' },
    });
    const memberJobId = (await memberStart.json()).id as string;
    expect((await page.request.get(`/api/job/${memberJobId}`)).status()).toBe(
      200
    );

    await logout(page);
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    expect((await page.request.get(`/api/job/${memberJobId}`)).status()).toBe(
      200
    );
  });

  test('file route streams, 400s and 404s', async ({ page, request }) => {
    expect((await request.get('/api/file?title=x&artist=y')).status()).toBe(
      401
    );
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await resetFake(page);

    expect((await page.request.get('/api/file')).status()).toBe(400);
    expect(
      (
        await page.request.get('/api/file?title=Missing&artist=Test%20Artist')
      ).status()
    ).toBe(404);

    const fileRes = await page.request.get(
      '/api/file?title=Test%20Track&artist=Test%20Artist'
    );
    expect(fileRes.status()).toBe(200);
    expect(fileRes.headers()['content-type']).toBe('audio/mp4');
    expect(fileRes.headers()['content-disposition']).toContain(
      "filename*=UTF-8''Test%20Artist%20-%20Test%20Track.m4a"
    );
    expect(await fileRes.text()).toBe('e2e-audio-bytes');
    expect(
      (
        await page.request.get(
          '/api/file?title=Test%20Track&artist=Test%20Artist&refresh=1'
        )
      ).status()
    ).toBe(200);
  });

  test('search, album, song pages and save/download buttons', async ({
    page,
  }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await resetFake(page);

    await page.goto('/');
    await expect(page.getByText('Saved Song', { exact: true })).toBeVisible();
    await expect(page.getByText('Saved Album', { exact: true })).toBeVisible();

    await page.goto('/?q=Test');
    await expect(page.getByRole('heading', { name: 'Songs' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Albums' })).toBeVisible();

    await page.getByRole('link', { name: /Test Track/ }).click();
    await expect(page).toHaveURL(/\/albums\/2001\?track=1001/);
    await expect(
      page.getByRole('heading', { name: 'Test Album' })
    ).toBeVisible();
    await expect(page.getByText('Viewing')).toBeVisible();

    const trackRow = page.locator('tr', { hasText: 'Test Track' }).first();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      trackRow
        .getByRole('button', { name: 'Save "Test Track" to device' })
        .click(),
    ]);
    expect(download.suggestedFilename()).toBe('Test Artist - Test Track.m4a');
    const downloadedPath = await download.path();
    expect(fs.readFileSync(downloadedPath, 'utf8')).toBe('e2e-audio-bytes');

    await page.request.post(`${FAKE_BASE}/__auto-complete`, {
      data: { enabled: true },
    });
    await trackRow.getByRole('button', { name: 'Download' }).click();
    await expect(page.getByText('Files are in /srv/music').first()).toBeVisible(
      { timeout: 10_000 }
    );
    const afterUi = await fakeState(page);
    expect(afterUi.downloads.some(d => d.url === ADMIN_SONG_URL)).toBe(true);
    await page.request.post(`${FAKE_BASE}/__auto-complete`, {
      data: { enabled: false },
    });

    await page.goto('/songs/1001');
    await expect(
      page.getByRole('heading', { name: 'Test Track' })
    ).toBeVisible();
    await expect(page.getByText('From the album')).toBeVisible();
    await expect(page.getByText('Apple Digital Master')).toBeVisible();
    await expect(page.getByText('US1001')).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'View album →' })
    ).toBeVisible();
  });

  test('create playlist and spotify import dialogs', async ({ page }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await resetFake(page);

    await page.goto('/playlists');
    await page.getByRole('button', { name: 'New' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('Playlist name').fill('UI Playlist');
    await dialog.getByPlaceholder('Description (optional)').fill('from ui');
    await dialog.getByRole('button', { name: 'Create playlist' }).click();
    await expect(page).toHaveURL(/\/playlists\/p-new-/);
    const createdUrl = page.url();
    const createdId = createdUrl.split('/').pop() as string;
    await expect(
      page.getByRole('heading', { name: 'UI Playlist' })
    ).toBeVisible();
    await expect(page.getByText('from ui')).toBeVisible();

    await page.getByRole('button', { name: 'Delete playlist' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Delete playlist' })
      .click();
    await expect(page).toHaveURL(/\/playlists$/);
    const state = await fakeState(page);
    expect(state.playlists.some(p => p.id === createdId)).toBe(false);

    await page.getByRole('button', { name: 'Import' }).click();
    const importDialog = page.getByRole('dialog');
    await importDialog
      .getByPlaceholder('Spotify playlist link or ID')
      .fill(SPOTIFY_ID);
    await importDialog
      .getByRole('button', { name: 'Import from Spotify' })
      .click();
    await expect(
      page.getByText('Imported 2 of 3 tracks (1 not found)')
    ).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/playlists\/p-new-/);
    const importedUrl = page.url();
    await expect(page.getByText('Test Track').first()).toBeVisible();
    await expect(page.getByText('Other Song').first()).toBeVisible();

    await page.goto('/playlists');
    await page.getByRole('button', { name: 'Import' }).click();
    const secondDialog = page.getByRole('dialog');
    await secondDialog
      .getByPlaceholder('Spotify playlist link or ID')
      .fill(SPOTIFY_ID);
    await secondDialog
      .getByRole('combobox', { name: 'Target playlist' })
      .click();
    await page.getByRole('option', { name: 'Admin Private' }).click();
    await secondDialog
      .getByRole('button', { name: 'Import from Spotify' })
      .click();
    await expect(
      page.getByText('Imported 2 of 3 tracks (1 not found)')
    ).toBeVisible({ timeout: 15_000 });
    const afterImport = await fakeState(page);
    const adminPlaylist = afterImport.playlists.find(p => p.id === 'p-admin');
    expect(adminPlaylist?.trackIds.length).toBe(3);

    await resetFake(page);
    await page.request.delete(
      `/api/playlists/${importedUrl.split('/').pop() as string}`
    );
  });
});

test.describe('remaining UI components and pages', () => {
  test('playlist filter, add-track UI, nav collapse and playlist breadcrumb', async ({
    page,
  }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await resetFake(page);
    await page.request.get('/api/playlists/p-admin?refresh=1');

    await page.goto('/playlists');
    await expect(page.getByText('Member Owned')).toBeVisible();
    await page.getByPlaceholder('Search playlists').fill('Admin');
    await expect(page.getByText('Member Owned')).toHaveCount(0);
    await expect(page.getByText('Admin Private')).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(page.getByText('Member Owned')).toBeVisible();

    await page.getByRole('button', { name: 'Close sidebar' }).click();
    await expect(
      page.getByRole('button', { name: 'Expand sidebar' })
    ).toBeVisible();
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    await expect(
      page.getByRole('button', { name: 'Close sidebar' })
    ).toBeVisible();

    await page.getByRole('button', { name: 'New' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('Playlist name').fill('UI Track List');
    await dialog.getByRole('button', { name: 'Create playlist' }).click();
    await expect(page).toHaveURL(/\/playlists\/p-new-/);
    const createdId = page.url().split('/').pop() as string;

    await page.getByLabel('Search songs to add').fill('Test');
    const addRow = page.locator('li', { hasText: 'Test Track' }).first();
    await expect(addRow).toBeVisible({ timeout: 10_000 });
    await addRow.getByRole('button', { name: 'Add' }).click();
    await expect(
      page.getByText('Added "Test Track" to playlist')
    ).toBeVisible();
    await expect(
      page.locator('table tr', { hasText: 'Test Track' })
    ).toBeVisible();

    await page.getByRole('button', { name: 'Delete playlist' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Delete playlist' })
      .click();
    await expect(page).toHaveURL(/\/playlists$/);
    const state = await fakeState(page);
    expect(state.playlists.some(p => p.id === createdId)).toBe(false);

    await page.goto('/playlists/p-admin');
    await page
      .getByRole('link', { name: /Test Track/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/albums\/2001\?track=1001&from=p-admin/);
    await expect(
      page.getByRole('link', { name: 'Admin Private' })
    ).toBeVisible();
  });

  test('album shelf, not-found pages and error toasts', async ({ page }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await resetFake(page);

    await page.goto('/albums/2001');
    await expect(
      page.getByRole('heading', { name: 'Test Album' })
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'More from Test Artist' })
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Second Album' })
    ).toBeVisible();

    await page.goto('/songs/1001');
    await expect(
      page.getByRole('heading', { name: 'Test Track' })
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'More from Test Artist' })
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Second Album' })
    ).toBeVisible();

    await page.goto('/albums/999999');
    await expect(page.getByRole('heading', { name: 'Album' })).toBeVisible();
    await expect(page.getByText(/Album not found/)).toBeVisible();
    await page.goto('/songs/999999');
    await expect(page.getByRole('heading', { name: 'Song' })).toBeVisible();
    await expect(page.getByText(/Song not found/)).toBeVisible();

    await page.goto('/songs/1001');
    await page.request.post(`${FAKE_BASE}/__download-error`, {
      data: { enabled: true },
    });
    await page.getByRole('button', { name: 'Download' }).click();
    await expect(page.getByText('fake downloader failure')).toBeVisible();
    await page.request.post(`${FAKE_BASE}/__download-error`, {
      data: { enabled: false },
    });

    await page.goto('/albums/2001?track=1001');
    const albumTrackRow = page
      .locator('tr', { hasText: 'Album Track' })
      .first();
    await albumTrackRow
      .getByRole('button', { name: 'Save "Album Track" to device' })
      .click();
    await expect(
      page.getByText('File not found on server (download it first)')
    ).toBeVisible();
  });
});

test.describe('playlist zip download', () => {
  test('route streams zip with m3u8, files and missing list; UI button downloads', async ({
    page,
    request,
  }) => {
    expect(
      (await request.get('/api/playlists/p-admin/download')).status()
    ).toBe(401);
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await resetFake(page);
    await page.request.get('/api/playlists/p-admin?refresh=1');

    const res = await page.request.get('/api/playlists/p-admin/download');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toBe('application/zip');
    const disposition = res.headers()['content-disposition'];
    expect(disposition).toContain('filename="Admin Private.zip"');
    expect(disposition).toContain("filename*=UTF-8''Admin%20Private.zip");
    const metaRes = await page.request.get(
      '/api/playlists/p-admin/download?meta=1'
    );
    expect(metaRes.status()).toBe(200);
    expect(await metaRes.json()).toEqual({
      filename: 'Admin Private.zip',
      found: 1,
      missing: [],
    });
    const buffer = Buffer.from(await res.body());
    expect(buffer.subarray(0, 4).toString('hex')).toBe('504b0304');
    expect(buffer.includes(Buffer.from('Admin Private.m3u8'))).toBe(true);
    expect(buffer.includes(Buffer.from('Test Artist - Test Track.m4a'))).toBe(
      true
    );
    expect(buffer.includes(Buffer.from('#EXTM3U'))).toBe(true);
    expect(
      buffer.includes(Buffer.from('#EXTINF:180,Test Artist - Test Track'))
    ).toBe(true);

    const created = await page.request.post('/api/playlists', {
      data: { name: 'Zip Mix' },
    });
    const mixedId = (await created.json()).id as string;
    await page.request.post(`/api/playlists/${mixedId}/tracks`, {
      data: { songId: '1001' },
    });
    await page.request.post(`/api/playlists/${mixedId}/tracks`, {
      data: { songId: '1003' },
    });
    const mixed = await page.request.get(`/api/playlists/${mixedId}/download`);
    expect(mixed.status()).toBe(200);
    const mixedBuffer = Buffer.from(await mixed.body());
    expect(mixedBuffer.includes(Buffer.from('Zip Mix.m3u8'))).toBe(true);
    expect(
      mixedBuffer.includes(Buffer.from('Test Artist - Test Track.m4a'))
    ).toBe(true);
    expect(mixedBuffer.includes(Buffer.from('missing.txt'))).toBe(true);
    expect(mixedBuffer.includes(Buffer.from('Test Artist - Album Track'))).toBe(
      true
    );
    expect(mixedBuffer.includes(Buffer.from('Album Track.m4a'))).toBe(false);
    await page.request.delete(`/api/playlists/${mixedId}`);

    expect(
      (await page.request.get('/api/playlists/p-unknown/download')).status()
    ).toBe(502);

    await logout(page);
    await loginAs(page, E2E_USER.username, E2E_USER.password);
    expect(
      (await page.request.get('/api/playlists/p-admin/download')).status()
    ).toBe(403);
    const noFiles = await page.request.get('/api/playlists/p-shared/download');
    expect(noFiles.status()).toBe(404);
    expect((await noFiles.json()).error).toContain('No playlist tracks found');
    await page.goto('/playlists/p-shared');
    await expect(
      page.getByRole('heading', { name: 'Shared With Member' })
    ).toBeVisible();
    await page.getByRole('button', { name: 'Download playlist ZIP' }).click();
    await expect(
      page.getByText('No playlist tracks found on server (download them first)')
    ).toBeVisible();

    await logout(page);
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await page.request.get('/api/playlists/p-admin?refresh=1');
    await page.goto('/playlists/p-admin');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download playlist ZIP' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('Admin Private.zip');
    const downloadedPath = await download.path();
    const zipBuffer = fs.readFileSync(downloadedPath);
    expect(zipBuffer.subarray(0, 4).toString('hex')).toBe('504b0304');
    expect(zipBuffer.includes(Buffer.from('Admin Private.m3u8'))).toBe(true);
    expect(
      zipBuffer.includes(Buffer.from('Test Artist - Test Track.m4a'))
    ).toBe(true);
  });
});
