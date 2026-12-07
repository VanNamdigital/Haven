import { defineConfig, devices } from '@playwright/test';
if (process.env.HAVEN_ENVIRONMENT !== 'staging' || !process.env.HAVEN_BROWSER_URL || !process.env.HAVEN_BROWSER_MANIFEST) throw new Error('Explicit staging URL and browser scenario manifest are required.');
export default defineConfig({
  testDir: './tests/production', timeout: 180_000, workers: 1, fullyParallel: false,
  reporter: [['list'], ['json', { outputFile: '../output/acceptance/browser-results.json' }]],
  outputDir: '../output/acceptance/browser-artifacts',
  use: { baseURL: process.env.HAVEN_BROWSER_URL, trace: 'retain-on-failure', screenshot: 'only-on-failure', acceptDownloads: true },
  projects: ['vi-VN', 'en', 'ru', 'zh-CN'].flatMap(locale => [
    { name: `desktop-${locale}`, use: { ...devices['Desktop Chrome'], locale } },
    { name: `mobile-${locale}`, use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' as const, locale } },
  ]),
});
