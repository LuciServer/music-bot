import { defineConfig, devices } from '@playwright/test';
import process from 'node:process';

// E2E credentials live in .env.test (gitignored; see .env.test.example).
try {
  process.loadEnvFile('.env.test');
} catch {
  // .env.test optional; CI supplies the same vars via the job env.
}

export const E2E_PORT = 3011;
export const E2E_DB = 'music_bot_e2e';
export const FAKE_PORT = 3098;
export const FAKE_BASE = `http://127.0.0.1:${FAKE_PORT}`;
export const E2E_ADMIN = {
  username: process.env.ADMIN_USERNAME || 'e2e-admin',
  password: process.env.ADMIN_PASSWORD || 'e2e-admin-pass',
};
export const E2E_USER = {
  username: process.env.E2E_USER_USERNAME || 'e2e-member',
  password: process.env.E2E_USER_PASSWORD || 'e2e-member-pass',
};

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
  webServer: [
    {
      command: `FAKE_PORT=${FAKE_PORT} node scripts/fake-services.ts`,
      url: `${FAKE_BASE}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        FAKE_PORT: String(FAKE_PORT),
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
    {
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
        DOWNLOADER_URL: FAKE_BASE,
        APPLE_WEB_ORIGIN: FAKE_BASE,
        APPLE_AMP_ORIGIN: FAKE_BASE,
        APPLE_COOKIES_PATH: '/tmp/e2e-apple/cookies.txt',
        APPLE_AUTH_PATH: '/tmp/e2e-apple/apple-auth.json',
        APPLE_STOREFRONT: 'us',
        SPOTIFY_EMBED_URL: FAKE_BASE,
        SPOTIFY_CLIENT_ID: '',
        SPOTIFY_CLIENT_SECRET: '',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  ],
});
