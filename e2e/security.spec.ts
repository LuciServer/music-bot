import { expect, test } from '@playwright/test';
import { E2E_ADMIN } from '../playwright.config';
import { loginAs } from './fixtures';

test.describe('auth hardening', () => {
  test('login rate limits repeated failures with 429 and Retry-After', async ({
    page,
  }) => {
    const username = `ratelimit-${Date.now()}`;
    for (let i = 0; i < 20; i++) {
      const res = await page.request.post('/api/auth/login', {
        data: { username, password: 'wrong-password' },
        headers: { 'x-forwarded-for': `10.0.0.${i}` },
      });
      expect(res.status()).toBe(401);
    }
    const blocked = await page.request.post('/api/auth/login', {
      data: { username, password: 'wrong-password' },
      headers: { 'x-forwarded-for': '10.0.0.99' },
    });
    expect(blocked.status()).toBe(429);
    expect(Number(blocked.headers()['retry-after'])).toBeGreaterThan(0);
  });

  test('admin password reset revokes the user sessions', async ({
    browser,
    page,
  }) => {
    await loginAs(page, E2E_ADMIN.username, E2E_ADMIN.password);
    const username = `reset-${Date.now()}`;
    const created = await page.request.post('/api/admin/users', {
      data: { username, password: 'first-pass-123' },
    });
    expect(created.status()).toBe(201);
    const userId = (await created.json()).user.id as string;

    const userContext = await browser.newContext();
    const userPage = await userContext.newPage();
    await loginAs(userPage, username, 'first-pass-123');
    expect((await userPage.request.get('/api/auth/me')).status()).toBe(200);

    const reset = await page.request.patch(`/api/admin/users/${userId}`, {
      data: { password: 'second-pass-123' },
    });
    expect(reset.status()).toBe(200);

    expect((await userPage.request.get('/api/auth/me')).status()).toBe(401);
    await userContext.close();

    const cleanup = await page.request.delete(`/api/admin/users/${userId}`);
    expect(cleanup.status()).toBe(200);
  });
});
