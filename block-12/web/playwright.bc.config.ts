import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: '**/*.bc.spec.ts', workers: 1, timeout: 30_000,
  outputDir: './test-results/bc', reporter: [['list'], ['json', { outputFile: './test-results/bc-results.json' }]],
  use: { baseURL: 'http://localhost:15174', channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', trace: 'retain-on-failure' },
  webServer: [
    { command: 'node --import tsx tests/bc-server.ts', cwd: '../api', url: 'http://127.0.0.1:13002/api/health', reuseExistingServer: false },
    { command: 'npm run dev -- --port 15174', env: { BLOCK12_TEST_API_TARGET: 'http://127.0.0.1:13002' }, url: 'http://localhost:15174', reuseExistingServer: false },
    { command: 'node --import tsx tests/bc-server.ts --production', cwd: '../api', url: 'http://127.0.0.1:13003/api/health', reuseExistingServer: false },
  ],
});
