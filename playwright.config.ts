import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:4193',
    headless: true
  },
  webServer: {
    command: 'PORT=4193 OFFLINE_FIXTURES=true node dist/interfaces/http/index.js',
    url: 'http://127.0.0.1:4193/api/health',
    reuseExistingServer: false,
    timeout: 15_000
  }
});
