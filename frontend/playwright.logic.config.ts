import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: [
    'notification-state.spec.ts',
    'capability-action-registry.spec.ts',
    'plugin-catalog.spec.ts',
    'navigation-logic.spec.ts',
    'preset-catalog-i18n.spec.ts',
  ],
  workers: 1,
  reporter: 'line',
  outputDir: '../output/playwright/logic-results',
});
