import { expect, test } from '@playwright/test';
import process from 'node:process';
import { E2E_ADMIN, E2E_USER } from '../playwright.config';
import { PLAYLISTS, loginAs, logout, stubAppleEndpoints } from './fixtures';

test.describe('member RBAC and visibility', () => {
  test('member sees only member-owned and shared playlists after server filtering', async ({
    page,
  }) => {
    await loginAs(page, E2E_USER.username, E2E_USER.password);
    // Real server filtering: when Apple cookies are present locally, the
    // member's library must never include the admin-private playlist. In CI
    // (no Apple session) the route returns 502 — the UI part below stays
    // deterministic via stubs.
    const res = await page.request.get('/api/library?refresh=1');
    expect([200, 502]).toContain(res.status());
    if (res.status() === 200) {
      const data = await res.json();
      const ids = (data.playlists || []).map((p: { id: string }) => p.id);
      expect(ids).not.toContain('p-admin');
    }
    await stubAppleEndpoints(page, [PLAYLISTS.memberOwned, PLAYLISTS.shared]);
    await page.goto('/playlists');
    await expect(page.getByText('Member Owned')).toBeVisible();
    await expect(page.getByText('Shared With Member')).toBeVisible();
    await expect(page.getByText('Admin Private')).toHaveCount(0);
  });

  test('member has no admin nav and gets 403 on admin API', async ({
    page,
  }) => {
    await loginAs(page, E2E_USER.username, E2E_USER.password);
    await expect(page.getByRole('link', { name: 'Users' })).toHaveCount(0);
    expect((await page.request.get('/api/admin/users')).status()).toBe(403);
    expect((await page.request.get('/api/playlists/p-admin')).status()).toBe(
      403
    );
    expect((await page.request.delete('/api/playlists/p-admin')).status()).toBe(
      403
    );
    const add = await page.request.post('/api/playlists/p-admin/tracks', {
      data: { songId: '1' },
    });
    expect(add.status()).toBe(403);
  });

  test('member sees read-only UI for shared playlist and owner UI for own playlist', async ({
    page,
  }) => {
    await loginAs(page, E2E_USER.username, E2E_USER.password);
    await stubAppleEndpoints(page, [PLAYLISTS.memberOwned, PLAYLISTS.shared]);

    await page.goto('/playlists/p-shared');
    await expect(
      page.getByRole('heading', { name: 'Shared With Member' })
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Delete playlist' })
    ).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Add songs' })).toHaveCount(
      0
    );

    await page.goto('/playlists/p-member');
    await expect(
      page.getByRole('heading', { name: 'Member Owned' })
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Delete playlist' })
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Add songs' })
    ).toBeVisible();
  });

  test('member sees only own downloads; admin sees all', async ({ page }) => {
    await loginAs(page, E2E_USER.username, E2E_USER.password);
    await page.goto('/downloads');
    await expect(page.getByText('Member Song')).toBeVisible();
    await expect(page.getByText('Admin Song')).toHaveCount(0);
    const res = await page.request.get('/api/downloads');
    const list = (await res.json()).downloads.map(
      (d: { title: string }) => d.title
    );
    expect(list).toEqual(['Member Song']);

    await logout(page);
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await page.goto('/downloads');
    await expect(page.getByText('Member Song')).toBeVisible();
    await expect(page.getByText('Admin Song')).toBeVisible();
  });

  test('unauthenticated requests are 401 and pages redirect to login', async ({
    page,
  }) => {
    expect((await page.request.get('/api/library')).status()).toBe(401);
    await page.goto('/playlists');
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/downloads');
    await expect(page).toHaveURL(/\/login/);
  });

  test('change password flow works and old password is rejected', async ({
    page,
  }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    const created = await page.request.post('/api/admin/users', {
      data: {
        username: 'e2e-pwuser',
        password: process.env.E2E_PWUSER_PASSWORD || 'pwuser-pass',
      },
    });
    expect(created.status()).toBe(201);
    await logout(page);

    await loginAs(
      page,
      'e2e-pwuser',
      process.env.E2E_PWUSER_PASSWORD || 'pwuser-pass'
    );
    await page.getByRole('button', { name: 'e2e-pwuser' }).click();
    await page
      .getByPlaceholder('Current password')
      .fill(process.env.E2E_PWUSER_PASSWORD || 'pwuser-pass');
    await page
      .getByPlaceholder('New password (6+ chars)')
      .fill('pwuser-new-pass');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Password changed')).toBeVisible();
    await logout(page);

    await page.getByLabel('Username').fill('e2e-pwuser');
    await page
      .getByLabel('Password', { exact: true })
      .fill(process.env.E2E_PWUSER_PASSWORD || 'pwuser-pass');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Invalid username or password')).toBeVisible();
    await page.getByLabel('Password', { exact: true }).fill('pwuser-new-pass');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).not.toHaveURL(/\/login/);
  });
});
