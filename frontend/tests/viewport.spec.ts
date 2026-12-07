import { expect, test } from '@playwright/test';

const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'laptop', width: 1024, height: 768 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'phone', width: 375, height: 812 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'small-mobile', width: 320, height: 740 },
];

for (const viewport of viewports) {
  test(`shell has no horizontal overflow on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });

    await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 20000 });

    const root = page.locator('#root');
    const signIn = page.getByRole('button', { name: /sign in|đăng nhập/i });
    // Layout checks also cover the actionable recovery view when infrastructure
    // is absent (e.g. the unit-test CI job). Real login is checked by test:mvp.
    const recovery = page.getByRole('alert').filter({
      has: page.getByRole('button', { name: /retry|thử.*lại/i }),
    });

    await expect(root).toBeVisible();
    await expect(signIn.or(page.getByRole('button', { name: 'User menu' })).or(recovery)).toBeVisible({ timeout: 25000 });
    const signInVisible = await signIn.isVisible().catch(() => false);

    if (signInVisible) {
      await expect(page.getByRole('heading', { name: 'HAVEN' })).toBeVisible();
      await expect(page.getByText('Enterprise Document Management')).toBeVisible();
      await expect(page.getByText('Secure file storage & versioning')).toBeVisible();
      await expect(page.getByText('Role-based access control')).toBeVisible();
      await expect(page.getByText('Real-time collaboration')).toBeVisible();
      await expect(page.getByText('CAD, BIM & office previews')).toBeVisible();
      await expect(page.getByText('Secured with OpenID Connect · TLS 1.3')).toBeVisible();
      await expect(page.getByRole('button', { name: /keycloak/i })).toHaveCount(0);
    }

    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ).catch(() => true);
    expect(overflowX).toBe(false);

    await page.screenshot({
      path: `../output/playwright/${viewport.name}-${viewport.width}x${viewport.height}.png`,
      fullPage: true,
    });
  });
}
