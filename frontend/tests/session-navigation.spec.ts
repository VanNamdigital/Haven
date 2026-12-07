import { expect, test } from '@playwright/test';
import { projectId, projectName, setupCdeSession } from './support/cde-session';
import { mkdir } from 'node:fs/promises';

test('valid SSO restores the project screen after F5 without showing Sign In', async ({ page }) => {
  const state = await setupCdeSession(page);
  await page.goto('/?workspace=' + projectId + '&view=information-management');
  await expect(page.getByTestId('information-management-panel')).toBeVisible();
  await expect(page.getByRole('button', { name: /^sign in$/i })).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('information-management-panel')).toBeVisible();
  await expect(page).toHaveURL(/workspace=project-cde.*view=information-management/);
  expect(state.ssoChecks).toBe(2);
  expect(state.tokenExchanges).toBe(2);
  await expect(page.getByRole('button', { name: /^sign in$/i })).toHaveCount(0);
});

test('reload restores deep folder ancestry and workspace root navigation uses real IDs', async ({
  page,
}) => {
  await setupCdeSession(page);
  await page.goto('/?workspace=' + projectId + '&view=workspace-documents&folder=foundations');
  const breadcrumb = page.getByRole('navigation', { name: 'Đường dẫn', exact: true });
  await expect(breadcrumb).toContainText('Trang chủ');
  await expect(breadcrumb).toContainText(projectName);
  await expect(breadcrumb).toContainText('Kết cấu');
  await expect(breadcrumb).toContainText('Móng');
  await expect(breadcrumb.getByText('root', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(breadcrumb.getByRole('button', { name: 'Móng', exact: true })).toBeVisible();
  await breadcrumb.getByRole('button', { name: projectName, exact: true }).click();
  await expect(page).toHaveURL(/folder=root-project/);
  await expect(breadcrumb.getByRole('button', { name: 'Móng', exact: true })).toHaveCount(0);
});

test('blocked third-party cookies use check-sso redirect fallback and retain the screen', async ({
  page,
}) => {
  await setupCdeSession(page, { thirdPartyCookies: false });
  await page.goto('/?workspace=' + projectId + '&view=information-management');
  await expect(page.getByTestId('information-management-panel')).toBeVisible();
  await expect(page).toHaveURL(/view=information-management/);
  await expect(page.getByRole('button', { name: /^sign in$/i })).toHaveCount(0);
});

test('an unavailable profile API offers retry instead of claiming the session is signed out', async ({
  page,
}) => {
  const state = await setupCdeSession(page, { profileStatus: 503 });
  await page.goto('/?workspace=' + projectId + '&view=information-management');
  await expect(page.getByRole('alert')).toContainText('Chưa thể xác minh phiên đăng nhập');
  await expect(page.getByRole('button', { name: /^sign in$/i })).toHaveCount(0);
  state.profileStatus = 200;
  await page.getByRole('button', { name: 'Thử kết nối lại' }).click();
  await expect(page.getByTestId('information-management-panel')).toBeVisible();
  expect(state.ssoChecks).toBe(1);
});

test('a missing SSO session shows Sign In', async ({ page }) => {
  await setupCdeSession(page, { session: false });
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^sign in$/i })).toBeVisible();
});

test('an explicitly rejected API session shows Sign In', async ({ page }) => {
  await setupCdeSession(page, { profileStatus: 401 });
  await page.goto('/?workspace=' + projectId + '&view=information-management');
  await expect(page.getByRole('button', { name: /^sign in$/i })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a disabled business capability exposes setup guidance without fetching restricted CDE data', async ({
  page,
}) => {
  await setupCdeSession(page, { businessEnabled: false });
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await page.goto('/?workspace=' + projectId + '&view=information-management');
  await expect(page.getByRole('button', { name: 'Quản lý thông tin', exact: true })).toBeVisible();
  await expect(page.getByText('Chức năng chưa được bật cho workspace')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cấu hình chức năng workspace' })).toBeVisible();
  expect(requests.some((path) => path.endsWith('/information-management'))).toBe(false);
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`authenticated ISO workspace shell fits ${width}px and exposes the CDE navigation`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await setupCdeSession(page);
    await page.goto('/?workspace=' + projectId + '&view=information-management');
    await expect(page.getByText('Chưa có hồ sơ trong kế hoạch')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await mkdir('../output/ui-iso19650', { recursive: true });
    await page.screenshot({ path: `../output/ui-iso19650/workspace-${width}.png` });
    if (width < 1024) await page.getByRole('button', { name: 'Mở thanh điều hướng' }).click();
    await expect(
      page.getByRole('button', { name: 'Quản lý thông tin', exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/ISO 19650 CDE.*v2.0.0/).filter({ visible: true })).toBeVisible();
    await page.getByRole('button', { name: 'Quản lý thông tin', exact: true }).click();
    await page.getByRole('button', { name: 'Menu người dùng' }).click();
    await expect(page.getByRole('button', { name: /Đăng xuất/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /Đăng xuất/ })).toHaveCount(0);
  });
}
