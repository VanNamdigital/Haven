import { expect, test } from '@playwright/test';

const storageState = process.env.DMS_PLAYWRIGHT_STORAGE_STATE;

test.use(storageState ? { storageState } : {});
test.skip(!storageState, 'Set DMS_PLAYWRIGHT_STORAGE_STATE to a Keycloak-authenticated storage state file.');

const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'laptop', width: 1024, height: 768 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'phone', width: 375, height: 812 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'small-mobile', width: 320, height: 740 },
];

async function openAdminCenter(page: import('@playwright/test').Page, width: number): Promise<void> {
  if (width < 1024) {
    await page.getByRole('button', { name: 'Open navigation' }).click();
  }
  await page.getByRole('button', { name: 'Admin Center' }).filter({ visible: true }).click();
}

for (const viewport of viewports) {
  test(`authenticated Admin Center and File Manager fit ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/', { waitUntil: 'networkidle' });
    if (await page.getByRole('button', { name: /^sign in$/i }).isVisible().catch(() => false)) {
      throw new Error(
        'Authenticated Playwright state is missing or expired. Run `npm run test:auth-state` with DMS_PLAYWRIGHT_URL, DMS_E2E_EMAIL, and DMS_E2E_PASSWORD if needed.',
      );
    }
    await expect(page.getByRole('button', { name: 'User menu' })).toBeVisible();

    const fileManagerOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(fileManagerOverflow).toBe(false);
    await page.screenshot({
      path: `../output/playwright/auth-file-manager-${viewport.name}-${viewport.width}x${viewport.height}.png`,
      fullPage: true,
    });

    await openAdminCenter(page, viewport.width);
    await page.getByRole('button', { name: 'Policies', exact: true }).click();
    await expect(page.getByText('Sharing policy').first()).toBeVisible();
    const adminOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(adminOverflow).toBe(false);
    await page.screenshot({
      path: `../output/playwright/auth-admin-${viewport.name}-${viewport.width}x${viewport.height}.png`,
      fullPage: true,
    });
  });
}
