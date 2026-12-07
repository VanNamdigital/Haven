import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setupCdeSession } from './support/cde-session';

test('sign in uses the SDK-generated OIDC redirect', async ({ page }) => {
  await setupCdeSession(page, { session: false });
  await page.goto('/');

  const signIn = page.getByRole('button', { name: /sign in/i });
  await expect(signIn).toBeVisible();
  const authorizeRequest = page.waitForRequest((request) =>
    request.url().includes('/realms/dms/protocol/openid-connect/auth'),
  );
  await signIn.click();
  const authorizeUrl = new URL((await authorizeRequest).url());
  expect(authorizeUrl.searchParams.get('client_id')).toBe('dms-web');
  expect(authorizeUrl.searchParams.get('state')).toBeTruthy();
  expect(authorizeUrl.searchParams.get('code_challenge_method')).toBe('S256');
  expect(authorizeUrl.searchParams.get('code_challenge')).toBeTruthy();
});

test('production nginx config prevents stale shell and missing-asset fallback', async () => {
  const nginxConfig = await readFile(resolve(process.cwd(), '../infrastructure/nginx/default.conf'), 'utf8');
  expect(nginxConfig).toContain('Cache-Control "no-store, no-cache, must-revalidate"');
  expect(nginxConfig).toContain('location ^~ /assets/');
  expect(nginxConfig).toContain('try_files $uri =404;');
  expect(nginxConfig).toContain('Cache-Control "public, max-age=31536000, immutable"');
});

test('rejected silent SSO returns a retry screen instead of restoring forever', async ({ page }) => {
  await setupCdeSession(page, { session: false });
  await page.clock.install();
  const authUrl = 'http://localhost:8080/**/auth?*';
  const rejectRedirect = async (route: import('@playwright/test').Route) => route.fulfill({
    status: 400, contentType: 'text/html', body: 'Invalid redirect URI',
  });
  await page.route(authUrl, rejectRedirect);
  await page.goto('/');
  await expect(page.frameLocator('iframe[title="keycloak-silent-check-sso"]').locator('body'))
    .toContainText('Invalid redirect URI');
  await page.clock.fastForward(15001);
  await expect(page.getByRole('alert')).toContainText('Chưa thể xác minh phiên đăng nhập');
  await expect(page.locator('iframe[title="keycloak-silent-check-sso"]')).toHaveCount(0);
  await page.unroute(authUrl, rejectRedirect);
  await page.getByRole('button', { name: 'Thử kết nối lại' }).click();
  await expect(page.getByRole('button', { name: /^sign in$/i })).toBeVisible();
});
