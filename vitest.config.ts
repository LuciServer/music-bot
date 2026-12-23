import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^next\/link$/,
        replacement: path.join(root, 'vitest.next-link.tsx'),
      },
      { find: '@/', replacement: `${root}/` },
    ],
  },
  test: {
    include: ['**/__tests__/**/*.browser.tsx'],
    setupFiles: ['./vitest.setup.tsx'],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
    },
  },
});
