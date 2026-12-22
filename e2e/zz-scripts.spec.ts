import { execFileSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { expect, test } from '@playwright/test';
import { E2E_DB } from '../playwright.config';
import { loginAs, logout } from './fixtures';

// Load local Mongo config so the script test works outside CI as well.
try {
  process.loadEnvFile('.env');
} catch {
  // .env optional when vars are exported.
}

const repoRoot = process.cwd();

function runSeedAdmin(username: string, password: string): string {
  return execFileSync(
    process.execPath,
    [path.join(repoRoot, 'scripts/seed-admin.ts')],
    {
      cwd: repoRoot,
      env: {
        ...process.env,
        MONGODB_DB: E2E_DB,
        ADMIN_USERNAME: username,
        ADMIN_PASSWORD: password,
      },
      encoding: 'utf8',
    }
  );
}

test.describe('maintenance scripts', () => {
  test('seed-admin creates and idempotently updates an admin account', async ({
    browser,
  }) => {
    const username = `seed-admin-${Date.now()}`;
    const firstPassword = 'seed-pass-one';
    const secondPassword = 'seed-pass-two';

    const created = runSeedAdmin(username, firstPassword);
    expect(created).toContain(`Created admin user "${username}".`);

    const context = await browser.newContext();
    const page = await context.newPage();
    await loginAs(page, username, firstPassword);
    await expect(page.getByRole('link', { name: 'Users' })).toBeVisible();
    await logout(page);

    const updated = runSeedAdmin(username, secondPassword);
    expect(updated).toContain(`Updated admin user "${username}".`);

    await page.goto('/login');
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Password', { exact: true }).fill(firstPassword);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Invalid username or password')).toBeVisible();
    await loginAs(page, username, secondPassword);
    await expect(page.getByRole('link', { name: 'Users' })).toBeVisible();
    await context.close();
  });
});
