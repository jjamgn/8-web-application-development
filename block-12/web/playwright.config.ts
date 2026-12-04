import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: '**/*.spec.ts', testIgnore: ['**/*.live.spec.ts', '**/*.bc.spec.ts'],
  fullyParallel: true, workers: 2, timeout: 30_000,
  outputDir: './test-results/mock', reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: './test-results/results.json' }]],
  use: { baseURL: 'http://localhost:5174', browserName: 'chromium', channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    viewport: { width: 1440, height: 1000 }, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  webServer: { command: 'npm run dev', url: 'http://localhost:5174', reuseExistingServer: false, timeout: 30_000 },
});
