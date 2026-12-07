import { expect, test } from '@playwright/test';

test('public share page unlocks with password and downloads through the protected POST flow', async ({ page }) => {
  const accessRequests: Array<{ method: string; password?: string }> = [];
  await page.route('http://localhost:3000/public/share-token', async (route) => {
    const request = route.request();
    const payload = request.postDataJSON() as { password?: string };
    accessRequests.push({ method: request.method(), password: payload.password });
    if (payload.password !== 'open-sesame') {
      await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Password is required for this public link.' }) });
      return;
    }
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
      fileId: 'file-1',
      fileName: 'shared.txt',
      mimeType: 'text/plain',
      sizeBytes: '5',
      downloadUrl: '/public/share-token/download',
    }) });
  });
  await page.route('http://localhost:3000/public/share-token/download', async (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({ password: 'open-sesame' });
    await route.fulfill({
      status: 200,
      headers: { 'content-disposition': 'attachment; filename="shared.txt"' },
      contentType: 'text/plain',
      body: 'hello',
    });
  });

  await page.goto('/public/share-token');
  await expect(page.getByLabel('Password')).toBeVisible();
  await page.getByLabel('Password').fill('open-sesame');
  await page.getByRole('button', { name: 'Unlock share' }).click();
  await expect(page.getByText('shared.txt')).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download file' }).click();
  expect((await download).suggestedFilename()).toBe('shared.txt');
  expect(accessRequests.map((request) => request.method)).toEqual(['POST', 'POST']);
});

test('PDF watermark preparation can be retried without exposing original bytes', async ({ page }) => {
  let requests = 0;
  await page.route('http://localhost:3000/public/watermark-token', (route) => route.fulfill({
    status: 201, contentType: 'application/json', body: JSON.stringify({ fileId: 'pdf', fileName: 'protected.pdf', mimeType: 'application/pdf', sizeBytes: '100', downloadUrl: '/public/watermark-token/download' }),
  }));
  await page.route('http://localhost:3000/public/watermark-token/download', (route) => {
    requests += 1;
    if (requests === 1) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'PDF watermark is being prepared.', errorCode: 'WATERMARK_PENDING' }) });
    return route.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-watermarked-fixture', headers: { 'content-disposition': 'attachment; filename="protected.pdf"' } });
  });
  await page.goto('/public/watermark-token');
  await page.getByRole('button', { name: 'Download file' }).click();
  await expect(page.getByRole('alert')).toHaveText('PDF watermark is being prepared.');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download file' }).click();
  expect((await download).suggestedFilename()).toBe('protected.pdf');
  expect(requests).toBe(2);
});
