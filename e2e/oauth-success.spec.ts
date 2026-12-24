import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

function renderSuccessPage(teamName: string): string {
  const root = process.cwd();
  const css = fs.readFileSync(path.join(root, 'templates/shared.css'), 'utf8');
  return fs
    .readFileSync(path.join(root, 'templates/oauth_success.html'), 'utf8')
    .replace('{{shared_css}}', css)
    .replaceAll('{{team_name}}', teamName);
}

async function blockFonts(page: import('@playwright/test').Page) {
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.route('https://fonts.gstatic.com/**', route => route.abort());
}

test.describe('OAuth success page', () => {
  test('renders, applies CSS and runs the typed demo without errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));
    await blockFonts(page);

    await page.setContent(renderSuccessPage('Test Team'), {
      waitUntil: 'load',
    });
    await expect(page.locator('h1')).toContainText('MusicBot is live');
    await expect(page.locator('.team')).toHaveText('Test Team');
    await expect(page.locator('body')).toHaveCSS('margin', '0px');
    expect(await page.locator('.eq span').count()).toBeGreaterThan(0);
    await expect
      .poll(() => page.locator('#ghost span').count())
      .toBeGreaterThan(1);
    await expect(page.locator('#demo-body .track')).toHaveCount(2, {
      timeout: 15_000,
    });
    expect(await page.getByRole('button', { name: 'Copy' }).count()).toBe(2);
    expect(errors).toEqual([]);
  });

  test('reduced-motion mode renders the demo immediately', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));
    await blockFonts(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setContent(renderSuccessPage('Reduced Team'), {
      waitUntil: 'load',
    });
    await expect(page.locator('#demo-body .track')).toHaveCount(2);
    await expect(page.locator('h1')).toContainText('Reduced Team');
    expect(errors).toEqual([]);
  });
});
