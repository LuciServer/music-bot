import { expect, test } from '@playwright/test';
import { E2E_ADMIN, E2E_USER } from '../playwright.config';
import { PLAYLISTS, loginAs, logout, stubAppleEndpoints } from './fixtures';

test.describe('admin sharing and management', () => {
  test('admin sees all playlists and can grant/revoke member access', async ({
    page,
  }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await stubAppleEndpoints(page, [
      PLAYLISTS.adminPrivate,
      PLAYLISTS.memberOwned,
      PLAYLISTS.shared,
    ]);
    await page.goto('/playlists');
    await expect(page.getByText('Admin Private')).toBeVisible();
    await expect(page.getByText('Member Owned')).toBeVisible();

    // Grant member access to Admin Private through the share dialog (real API).
    await page.goto('/playlists/p-admin');
    await page.getByRole('button', { name: 'Share playlist' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const memberRow = dialog.locator('li', { hasText: E2E_USER.username });
    await memberRow.getByRole('button', { name: 'Grant access' }).click();
    await expect(memberRow.getByText('Has access')).toBeVisible();

    const access = await page.request.get('/api/playlists/p-admin/access');
    expect((await access.json()).sharedWith.length).toBe(1);
    await page.keyboard.press('Escape');

    // Member can now reach the playlist page.
    await logout(page);
    await loginAs(page, E2E_USER.username, E2E_USER.password);
    const memberGet = await page.request.get('/api/playlists/p-admin');
    expect(memberGet.status()).not.toBe(403);

    // Revoke again as admin.
    await logout(page);
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await page.goto('/playlists/p-admin');
    await page.getByRole('button', { name: 'Share playlist' }).click();
    const row2 = page
      .getByRole('dialog')
      .locator('li', { hasText: E2E_USER.username });
    await row2.getByRole('button', { name: 'Revoke' }).click();
    await expect(row2.getByText('No access')).toBeVisible();
    await page.keyboard.press('Escape');
    const after = await page.request.get('/api/playlists/p-admin/access');
    expect((await after.json()).sharedWith.length).toBe(0);
  });

  test('admin sees playlist owner and shared users', async ({ page }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    // Stub library with ownership info as the admin API returns it.
    await page.route('**/api/library**', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          playlists: [
            {
              ...PLAYLISTS.adminPrivate,
              owner: E2E_ADMIN.username,
              sharedWith: [E2E_USER.username],
            },
            {
              ...PLAYLISTS.memberOwned,
              owner: E2E_USER.username,
              sharedWith: [],
            },
          ],
          songs: [],
          albums: [],
        }),
      })
    );
    await page.goto('/playlists');
    const card = page.locator('li', { hasText: 'Admin Private' });
    await expect(card).toContainText('by e2e-admin');
    await expect(card).toContainText('shared with e2e-member');
    const own = page.locator('li', { hasText: 'Member Owned' });
    await expect(own).toContainText('by e2e-member');

    // Playlist header shows owner + shared users for admin (stubbed detail).
    await page.route('**/api/playlists/p-admin', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          playlist: {
            id: 'p-admin',
            title: 'Admin Private',
            description: '',
            artwork: '',
            tracks: [],
            owner: E2E_ADMIN.username,
            sharedWith: [E2E_USER.username],
          },
          addResults: [],
          canManage: true,
        }),
      })
    );
    await page.goto('/playlists/p-admin');
    await expect(
      page.getByText(
        `Owner: ${E2E_ADMIN.username} · Shared with ${E2E_USER.username}`
      )
    ).toBeVisible();
  });

  test('admin can create a user, reset password, disable, and delete', async ({
    page,
  }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await page.goto('/admin/users');
    await expect(
      page.locator('tr', { hasText: E2E_ADMIN.username })
    ).toBeVisible();
    await expect(
      page.locator('tr', { hasText: E2E_USER.username })
    ).toBeVisible();

    await page.getByPlaceholder('Username').fill('e2e-created');
    await page.getByPlaceholder('Password (6+ chars)').fill('created-pass');
    await page.getByRole('button', { name: 'Create user' }).click();
    const row = page.locator('tr', { hasText: 'e2e-created' });
    await expect(row).toBeVisible();

    await row.getByRole('button', { name: 'Reset password' }).click();
    await page.getByPlaceholder('New password (6+ chars)').fill('reset-pass');
    await page.getByRole('button', { name: 'Reset password' }).click();
    await expect(
      page.getByText('Password reset for "e2e-created"')
    ).toBeVisible();

    await row.getByRole('button', { name: 'Disable' }).click();
    await expect(row.getByText('disabled')).toBeVisible();

    await row.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Delete user' }).click();
    await expect(page.locator('tr', { hasText: 'e2e-created' })).toHaveCount(0);
  });

  test('admin account cannot be disabled or deleted from platform', async ({
    page,
  }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    await page.goto('/admin/users');
    const adminRow = page.locator('tr', { hasText: E2E_ADMIN.username });
    await expect(adminRow.getByText('Admin', { exact: true })).toBeVisible();
    await expect(adminRow.getByRole('button', { name: 'Delete' })).toHaveCount(
      0
    );
    await expect(adminRow.getByRole('button', { name: 'Disable' })).toHaveCount(
      0
    );
    const users = (await (await page.request.get('/api/admin/users')).json())
      .users as {
      username: string;
      id: string;
    }[];
    const admin = users.find(u => u.username === E2E_ADMIN.username)!;
    expect(
      (
        await page.request.patch(`/api/admin/users/${admin.id}`, {
          data: { disabled: true },
        })
      ).status()
    ).toBe(400);
    expect(
      (await page.request.delete(`/api/admin/users/${admin.id}`)).status()
    ).toBe(400);
  });
});
