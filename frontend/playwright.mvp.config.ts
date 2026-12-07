import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: 'mvp.spec.ts',
  timeout: 180_000,
  workers: 1,
  reporter: 'list',
  outputDir: '../output/mvp/browser',
  use: {
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    baseURL: process.env.DMS_PLAYWRIGHT_URL ?? 'http://localhost:5180',
    // Login credentials and bearer tokens must not be stored in public artifacts.
    trace: 'off',
    screenshot: 'only-on-failure',
  },
});
