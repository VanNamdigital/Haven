import { defineConfig } from '@playwright/test';

const baseURL = process.env.DMS_PLAYWRIGHT_URL ?? 'http://localhost:5180/';
const shouldStartLocalFrontend = !process.env.DMS_PLAYWRIGHT_URL && process.env.DMS_PLAYWRIGHT_SKIP_WEBSERVER !== '1';

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: 'line',
  outputDir: '../output/playwright/results',
  webServer: shouldStartLocalFrontend
    ? {
        command: 'npm run dev -- --host 127.0.0.1 --port 5180',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120_000,
      }
    : undefined,
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
