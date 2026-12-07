import { expect, test } from '@playwright/test';

const storageState = process.env.DMS_PLAYWRIGHT_STORAGE_STATE;

test.use(storageState ? { storageState } : {});
test.skip(
  !storageState,
  'Set DMS_PLAYWRIGHT_STORAGE_STATE to a Keycloak-authenticated storage state file.',
);

test('profile preferences and admin governance panels are reachable', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'networkidle' });

  if (
    await page
      .getByRole('button', { name: /^sign in$/i })
      .isVisible()
      .catch(() => false)
  ) {
    throw new Error(
      'Authenticated Playwright state is missing or expired. Run `npm run test:auth-state` with DMS_PLAYWRIGHT_URL, DMS_E2E_EMAIL, and DMS_E2E_PASSWORD if needed.',
    );
  }

  await page.getByRole('button', { name: 'User menu' }).click();
  await page
    .getByRole('banner')
    .getByRole('button', { name: /Settings|Cài đặt/ })
    .click();
  await expect(
    page.getByRole('heading', { name: /Profile preferences|Tùy chọn hồ sơ/ }),
  ).toBeVisible();
  await expect(page.getByLabel(/Language|Ngôn ngữ/)).toBeVisible();
  await expect(page.getByLabel(/Timezone|Múi giờ/)).toBeVisible();
  await expect(page.getByLabel(/Default file view|Kiểu xem mặc định/)).toBeVisible();
  await expect(page.getByLabel('Security in-app notifications')).toBeVisible();

  const settingsOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(settingsOverflow).toBe(false);

  await page.getByRole('button', { name: 'Admin Center' }).click();
  await expect(page.getByText('Special Access')).toBeVisible();
  await expect(page.getByText('DR & Backup')).toBeVisible();

  await page.getByRole('button', { name: 'Special Access' }).click();
  await expect(page.getByRole('heading', { name: 'Special access requests' })).toBeVisible();

  await page.getByRole('button', { name: 'DR & Backup' }).click();
  await expect(page.getByRole('heading', { name: 'DR drill reports' })).toBeVisible();

  const adminOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(adminOverflow).toBe(false);
});

test('work management panels expose production controls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'networkidle' });

  if (
    await page
      .getByRole('button', { name: /^sign in$/i })
      .isVisible()
      .catch(() => false)
  ) {
    throw new Error(
      'Authenticated Playwright state is missing or expired. Run `npm run test:auth-state` with DMS_PLAYWRIGHT_URL, DMS_E2E_EMAIL, and DMS_E2E_PASSWORD if needed.',
    );
  }

  await page.getByRole('button', { name: 'My Tasks' }).click();
  await expect(page.getByRole('heading', { name: 'My Tasks' }).last()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create task' })).toBeVisible();
  await expect(page.getByLabel('Task search')).toBeVisible();
  await expect(page.getByLabel('Task scope')).toBeVisible();
  await expect(page.getByLabel('Task status filter')).toBeVisible();
  await expect(page.getByLabel('Task priority filter')).toBeVisible();

  await page.getByRole('button', { name: 'Kanban' }).click();
  await expect(page.getByRole('heading', { name: 'Kanban Board' }).last()).toBeVisible();
  await expect(page.getByLabel('Kanban board')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Board' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'To do', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Approval Inbox' }).click();
  await expect(page.getByRole('heading', { name: 'Approval Inbox' }).last()).toBeVisible();
  await expect(page.getByLabel('Approval filter')).toBeVisible();

  await page.getByRole('button', { name: 'Workflows' }).click();
  await expect(page.getByRole('heading', { name: 'Workflow Dashboard' }).last()).toBeVisible();
  await expect(page.getByLabel('Workflow status filter')).toBeVisible();
  await page.getByRole('button', { name: 'Create template' }).click();
  await expect(page.getByRole('heading', { name: 'Workflow template builder' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add step' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('button', { name: 'Reports' }).click();
  await expect(page.getByRole('heading', { name: 'Reports' }).last()).toBeVisible();
  await expect(page.getByLabel('Report export dataset')).toBeVisible();
  await expect(page.getByRole('button', { name: 'CSV' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'XLSX' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'PDF' })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});

test('personal workspace opens a searchable project hub', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'networkidle' });

  if (
    await page
      .getByRole('button', { name: /^sign in$/i })
      .isVisible()
      .catch(() => false)
  ) {
    throw new Error(
      'Authenticated Playwright state is missing or expired. Run `npm run test:auth-state` with DMS_PLAYWRIGHT_URL, DMS_E2E_EMAIL, and DMS_E2E_PASSWORD if needed.',
    );
  }

  await expect(page.getByRole('button', { name: /Tệp của tôi|My Files/ })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: /Không gian làm việc|Workspaces/ })).toBeVisible();
  await page.getByRole('button', { name: /Không gian làm việc|Workspaces/ }).click();
  await expect(page.getByRole('heading', { name: 'Không gian làm việc' })).toBeVisible();
  await expect(page.getByLabel('Tìm dự án')).toBeVisible();
  await expect(page.getByLabel('Lọc dự án')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo Workspace mới' })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
