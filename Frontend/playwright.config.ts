import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  workers: 1,
  reporter: [['list', { printSteps: true }]],
  timeout: 240_000,
  use: {
    baseURL: 'http://localhost:8080',
    channel: 'chrome',
  },
});
