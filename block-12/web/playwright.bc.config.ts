import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: '**/*.bc.spec.ts', workers: 1, timeout: 30_000,
  outputDir: './test-results/bc', reporter: [['list'], ['json', { outputFile: './test-results/bc-results.json' }]],
  use: { baseURL: 'http://localhost:5174', channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', trace: 'retain-on-failure' },
  webServer: [
    { command: 'node --import tsx tests/bc-server.ts', cwd: '../api', url: 'http://127.0.0.1:3002/api/health', reuseExistingServer: false },
    { command: 'npm run dev', url: 'http://localhost:5174', reuseExistingServer: false },
    { command: 'node --import tsx tests/bc-server.ts --production', cwd: '../api', url: 'http://127.0.0.1:3003/api/health', reuseExistingServer: false },
  ],
});
