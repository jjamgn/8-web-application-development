import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: '**/*.live.spec.ts', workers: 1,
  reporter: [['list']], outputDir: './test-results/live',
  use: { baseURL: process.env.LIVE_BASE_URL || 'http://localhost:5174', channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', trace: 'retain-on-failure' },
});
