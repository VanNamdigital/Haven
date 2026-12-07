import { defineConfig } from '@playwright/test';
import mvp from './playwright.mvp.config';

export default defineConfig({
  ...mvp,
  testMatch: 'cde.spec.ts',
  timeout: 300_000,
  outputDir: '../output/cde/browser',
});
