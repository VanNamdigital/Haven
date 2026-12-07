import { expect, test, type Page } from '@playwright/test';

async function setup(
  page: Page,
  options: {
    canManage?: boolean;
    failPublish?: boolean;
    failBind?: boolean;
    global?: boolean;
  } = {},
) {
  let status = 'DRAFT';
  let bound = false;
  const writes: Array<{ path: string; body: unknown }> = [];
  const preset = () => ({
    id: 'preset-one',
    key: 'secure_pdf',
    name: 'Secure PDF',
    semver: '1.0.1',
    status,
    isSystem: false,
    schema: {
      uiModules: [{ key: 'watermark', enabled: true }],
      lifecycleStates: { states: [], transitions: [] },
      metadataSchema: [],
      validationRules: [],
      approvalWorkflows: [],
    },
  });
  await page.route('http://localhost:3000/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    let data: unknown = [];
    if (request.method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': '*',
          'Access-Control-Allow-Methods': '*',
        },
      });
      return;
    }
    if (request.method() === 'PATCH' || request.method() === 'POST') {
      writes.push({ path, body: request.postDataJSON() });
      if (
        (path === '/presets/preset-one' && options.failPublish) ||
        (path.endsWith('/preset-binding') && options.failBind)
      ) {
        await route.fulfill({
          status: 403,
          json: { message: 'Permission denied' },
          headers: { 'Access-Control-Allow-Origin': '*' },
        });
        return;
      }
      if (path === '/presets/preset-one') {
        status = 'PUBLISHED';
        data = preset();
      }
      if (path.endsWith('/preset-binding')) {
        bound = true;
        data = { id: 'binding-new' };
      }
    } else if (path === '/presets')
      data = { items: url.searchParams.has('status') && status !== 'PUBLISHED' ? [] : [preset()] };
    else if (path === '/workspaces' || path === '/admin/workspaces')
      data = [
        {
          id: 'workspace-one',
          name: 'Existing workspace',
          type: 'project',
          permissions: { can_manage_members: options.canManage !== false },
          availableActions: ['open', 'workspace_settings'],
        },
      ];
    else if (path === '/admin/workspaces/workspace-one')
      data = { id: 'workspace-one', name: 'Existing workspace', type: 'project' };
    else if (path.endsWith('/preset'))
      data = {
        bindingId: bound ? 'binding-new' : 'binding-old',
        presetKey: 'secure_pdf',
        presetSemver: bound ? '1.0.1' : '1.0.0',
        presetId: 'preset-old',
        uiModules: [],
        source: 'BOUND',
      };
    else if (path.endsWith('/storage')) data = { by_file_type: {}, largest_files: [] };
    else if (path.endsWith('/permissions'))
      data = { permissions: { can_manage_members: options.canManage !== false } };
    await route.fulfill({ json: { data }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.goto(`/tests/fixtures/preset-admin-harness.html${options.global ? '?global' : ''}`);
  return writes;
}

test('publish then reapply a newer snapshot through workspace settings', async ({ page }) => {
  const writes = await setup(page);
  await page.getByTestId('publish-preset-preset-one').click();
  await expect(page.getByText('Đã phát hành', { exact: true })).toBeVisible();
  await expect(page.getByTestId('publish-preset-preset-one')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByText('secure_pdf · v1.0.0', { exact: true })).toBeVisible();
  await page.getByTestId('workspace-apply-preset').click();
  await expect(page.getByRole('dialog')).toContainText('Existing workspace');
  await page.getByTestId('preset-card-secure_pdf').click();
  await expect(page.getByTestId('preset-apply')).toBeDisabled();
  await page.getByRole('dialog').getByRole('checkbox').check();
  await page.getByTestId('preset-apply').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('secure_pdf · v1.0.1', { exact: true })).toBeVisible();
  expect(writes).toEqual([
    { path: '/presets/preset-one', body: { status: 'PUBLISHED' } },
    { path: '/workspaces/workspace-one/preset-binding', body: { presetId: 'preset-one' } },
  ]);
});

test('workspace viewer cannot open the apply flow', async ({ page }) => {
  const writes = await setup(page, { canManage: false });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByTestId('workspace-apply-preset')).toBeDisabled();
  await expect(page.getByText('Cần quyền quản trị workspace để áp dụng preset.')).toBeVisible();
  expect(writes).toEqual([]);
});

test('publish failure leaves draft available for retry', async ({ page }) => {
  await setup(page, { failPublish: true });
  await page.getByTestId('publish-preset-preset-one').click();
  await expect(page.getByText('Bản nháp', { exact: true })).toBeVisible();
  await expect(page.getByTestId('publish-preset-preset-one')).toBeEnabled();
  await expect(page.getByText(/Permission denied|403/)).toBeVisible();
});

test('binding failure keeps dialog and previous snapshot', async ({ page }) => {
  await setup(page, { failBind: true });
  await page.getByTestId('publish-preset-preset-one').click();
  await expect(page.getByText('Đã phát hành', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByTestId('workspace-apply-preset').click();
  await page.getByTestId('preset-card-secure_pdf').click();
  await page.getByRole('dialog').getByRole('checkbox').check();
  await page.getByTestId('preset-apply').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByTestId('preset-apply')).toBeEnabled();
  await page.getByRole('button', { name: /Hủy|Cancel/ }).click();
  await expect(page.getByText('secure_pdf · v1.0.0', { exact: true })).toBeVisible();
});

test('preset picker keeps its footer visible on a short phone and Escape restores focus', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await setup(page);
  await page.getByTestId('publish-preset-preset-one').click();
  await expect(page.getByText('Đã phát hành', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const trigger = page.getByTestId('workspace-apply-preset');
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('preset-apply')).toBeInViewport();
  const bounds = await dialog.boundingBox();
  expect(bounds!.height).toBeLessThanOrEqual(448);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('admin center checks workspace rights before allowing apply', async ({ page }) => {
  await setup(page, { global: true, canManage: false });
  await page.getByRole('button', { name: /Existing workspace/ }).click();
  await expect(page.getByTestId('workspace-apply-preset')).toBeDisabled();
  await expect(page.getByText('Cần quyền quản trị workspace để áp dụng preset.')).toBeVisible();
});

test('admin center permits a workspace administrator to reapply', async ({ page }) => {
  await setup(page, { global: true });
  await page.getByTestId('publish-preset-preset-one').click();
  await expect(page.getByText('Đã phát hành', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Existing workspace/ }).click();
  await expect(page.getByTestId('workspace-apply-preset')).toBeEnabled();
  await page.getByTestId('workspace-apply-preset').click();
  await page.getByTestId('preset-card-secure_pdf').click();
  await page.getByRole('dialog').getByRole('checkbox').check();
  await page.getByTestId('preset-apply').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('secure_pdf · v1.0.1', { exact: true })).toBeVisible();
});
