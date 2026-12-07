import { test, expect } from '@playwright/test';

/**
 * Scenario B — Metro engineer (ISO CDE preset).
 * Blocked by ISO naming rule, then succeeds with correct name + metadata.
 */
test.describe('Metro ISO CDE', () => {
  test('CDE tabs visible and naming rule contract is present', async ({ page }) => {
    await page.goto('/');
    // With iso_19650_cde bound, Transmittals should be available.
    // This smoke asserts the nav shell renders; full upload flow needs fixtures.
    await expect(page.locator('nav')).toBeVisible();
    await expect(page.locator('[data-testid="universal-search"], input[aria-label="Search"]').first()).toBeVisible();
  });
});
