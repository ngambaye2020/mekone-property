import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  workers: 1,
  timeout: 120_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]] : 'list',
  outputDir: '../test-results',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    // Set PW_CHROMIUM to use a browser that is already on this computer.
    ...(process.env.PW_CHROMIUM ? { launchOptions: { executablePath: process.env.PW_CHROMIUM } } : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node apps/api/src/local/server.ts',
      cwd: '..',
      url: 'http://localhost:4000/graphql?query=%7B__typename%7D',
      timeout: 60_000,
    },
    { command: 'npm run dev -w @mekone/web', cwd: '..', url: 'http://localhost:5173', timeout: 60_000 },
  ],
});
