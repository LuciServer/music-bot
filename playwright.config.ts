import { defineConfig, devices } from '@playwright/test';

export const E2E_PORT = 3011;
export const E2E_DB = 'music_bot_e2e';
export const E2E_ADMIN = { username: 'e2e-admin', password: 'e2e-admin-pass' };
export const E2E_USER = { username: 'e2e-member', password: 'e2e-member-pass' };

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${E2E_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: 'chromium' },
    },
  ],
  webServer: {
    command: `E2E_DB=${E2E_DB} node scripts/seed-e2e.ts && npm run build && E2E_DB=${E2E_DB} MUSIC_DIR=/tmp/e2e-music npx next start -p ${E2E_PORT}`,
    url: `http://127.0.0.1:${E2E_PORT}/login`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      ...(process.env.MONGODB_URI
        ? { MONGODB_URI: process.env.MONGODB_URI }
        : {}),
      MONGODB_DB: E2E_DB,
      E2E_DB,
      ADMIN_USERNAME: E2E_ADMIN.username,
      ADMIN_PASSWORD: E2E_ADMIN.password,
      E2E_USER_USERNAME: E2E_USER.username,
      E2E_USER_PASSWORD: E2E_USER.password,
      MUSIC_DIR: '/tmp/e2e-music',
      NEXT_TELEMETRY_DISABLED: '1',
    },
  },
});
