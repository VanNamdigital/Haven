import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dms_locale', 'en'));
});

test('file compare opens side-by-side visual previews for selected uploaded files', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/tests/fixtures/file-manager-compare-harness.html', {
    waitUntil: 'networkidle',
  });
  test.skip(
    (await page.title()) !== 'DMS File Compare Harness',
    'File compare harness requires the Vite dev server, not a static preview fallback.',
  );

  await expect(page.getByText('myfile-v1.txt')).toBeVisible();
  await expect(page.getByText('myfile-v2.txt')).toBeVisible();

  await page.getByLabel('Select myfile-v1.txt').check();
  await page.getByLabel('Select myfile-v2.txt').check();
  await page.getByRole('button', { name: 'Compare' }).click();

  await expect(page.getByText('File compare')).toBeVisible();
  await expect(page.getByText('Visual preview')).toBeVisible();
  await expect(page.getByText('Text line diff')).toBeVisible();
  await expect(page.locator('code').filter({ hasText: 'alpha before' })).toHaveCount(1);
  await expect(page.locator('code').filter({ hasText: 'alpha after' })).toHaveCount(1);
  await expect(page.locator('code').filter({ hasText: 'new approval note' })).toHaveCount(1);

  const compareDialogOverflow = await page.evaluate(() => {
    const dialog = document.querySelector('[aria-label="Close compare"]')?.closest('section');
    if (!dialog) return true;
    return dialog.scrollWidth > window.innerWidth;
  });
  expect(compareDialogOverflow).toBe(false);

  await page.screenshot({
    path: '../output/playwright/file-compare-visual-preview.png',
    fullPage: true,
  });
});

test('file manager filters scan state and blocks unsafe bulk actions', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/tests/fixtures/file-manager-compare-harness.html', {
    waitUntil: 'networkidle',
  });
  test.skip(
    (await page.title()) !== 'DMS File Compare Harness',
    'File manager harness requires the Vite dev server, not a static preview fallback.',
  );

  await expect(page.getByText('unsafe-upload.pdf')).toBeVisible();
  await expect(page.getByText('Pending scan', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Scan status filter')).toBeVisible();
  await expect(page.getByLabel('File type filter')).toBeVisible();

  await page.getByLabel('Select unsafe-upload.pdf').check();
  await expect(page.getByText('1 selected')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Download$/ }).first()).toBeDisabled();
  await expect(page.getByRole('button', { name: /^Share$/ }).first()).toBeDisabled();

  await page.getByLabel('Scan status filter').selectOption('available');
  await expect(page.getByText('unsafe-upload.pdf')).toBeHidden();
  await expect(page.getByText('myfile-v1.txt')).toBeVisible();
  await expect(page.getByText('myfile-v2.txt')).toBeVisible();

  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByText('unsafe-upload.pdf')).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});

test('file manager supports no-match state and keyboard compare shortcut', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/tests/fixtures/file-manager-compare-harness.html', {
    waitUntil: 'networkidle',
  });
  test.skip(
    (await page.title()) !== 'DMS File Compare Harness',
    'File manager harness requires the Vite dev server, not a static preview fallback.',
  );

  await page.getByLabel('File type filter').selectOption('images');
  await expect(page.getByText('No matching files found', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Load more files' }).click();
  await expect(page.getByText('site-photo.png')).toBeVisible();
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByText('myfile-v1.txt')).toBeVisible();

  await page.getByLabel('Select myfile-v1.txt').check();
  await page.getByLabel('Select myfile-v2.txt').check();
  await page.keyboard.press('Control+Enter');

  await expect(page.getByText('File compare')).toBeVisible();
  await expect(page.getByText('Visual preview')).toBeVisible();
});
