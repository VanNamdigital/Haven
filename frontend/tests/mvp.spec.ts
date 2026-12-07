import { createHash } from 'node:crypto';
import { expect, test, type APIResponse } from '@playwright/test';

test.skip(
  process.env.DMS_MVP_E2E !== '1',
  'Run npm run test:mvp against a running disposable development stack.',
);

async function payload(response: APIResponse): Promise<any> {
  const data = await response.json();
  expect(response.ok(), `${response.url()} returned ${response.status()}: ${data.errorCode ?? ''} ${data.detail ?? ''}`).toBeTruthy();
  return data.data ?? data;
}

test('real login, upload, antivirus, persisted listing, download and validation errors', async ({
  page,
  playwright,
}) => {
  await page.addInitScript(() => localStorage.setItem('dms_locale', 'en'));
  const apiURL = process.env.DMS_API_URL ?? 'http://localhost:3000';
  const email = process.env.DMS_E2E_EMAIL ?? 'smoke@example.test';
  const password = process.env.DMS_E2E_PASSWORD ?? 'admin';
  // The account must already be seeded; this test creates its own workspace/folder/file.
  await page.goto('/');
  await page.getByRole('button', { name: /^sign in$|đăng nhập/i }).click();
  await expect(page.getByText('Powered by Apple Vision Pro inspired Spatial UI', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Developed by VanNamDigital', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: /username|email/i }).fill(email);
  await page.locator('input[name="password"]').fill('deliberately-wrong-mvp-password');
  await page.getByRole('button', { name: /sign in|đăng nhập/i }).click();
  await expect(page.locator('#input-error, .alert-error, #kc-error-message').first()).toBeVisible();
  await page.locator('input[name="password"]').fill(password);
  const authenticatedRequest = page.waitForRequest(
    (request) => request.url().startsWith(apiURL) && request.url().includes('/auth/me'),
  );
  await page.getByRole('button', { name: /sign in|đăng nhập/i }).click();
  const token = (await authenticatedRequest).headers().authorization;
  expect(token?.startsWith('Bearer ')).toBeTruthy();
  await expect(page.getByRole('button', { name: 'User menu' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'User menu' }).click();
  await page.getByRole('button', { name: 'About & licenses', exact: true }).click();
  const about = page.getByTestId('about-haven-dialog');
  await expect(about.getByRole('link', { name: 'Source code', exact: true })).toHaveAttribute('href', 'https://github.com/VanNamdigital/Haven');
  await expect(about).toContainText('AGPL-3.0-only');
  await about.getByRole('button', { name: 'Close', exact: true }).click();

  const api = await playwright.request.newContext({
    baseURL: apiURL,
    extraHTTPHeaders: { Authorization: token },
  });
  const anonymous = await playwright.request.newContext({ baseURL: apiURL });
  try {
    expect((await anonymous.get('/workspaces/mine')).status()).toBe(401);
    const invalid = await api.post('/workspaces', { data: { name: 'x', type: 'personal' } });
    expect(invalid.status()).toBe(400);
    expect((await invalid.json()).detail).toContain('name');

    const workspace = await payload(
      await api.post('/workspaces', {
        data: {
          name: `MVP project ${Date.now()}`,
          type: 'project',
          quotaLimitBytes: 1024 * 1024,
        },
      }),
    );
    const workspaces = await payload(await api.get('/workspaces/mine'));
    expect(
      (Array.isArray(workspaces) ? workspaces : workspaces.items).some(
        (item: { id: string }) => item.id === workspace.id,
      ),
    ).toBe(true);
    const folders = await payload(await api.get(`/workspaces/${workspace.id}/folders`));
    const root = folders.find((folder: { parentId: string | null }) => !folder.parentId);
    expect(root?.id).toBeTruthy();
    const folder = await payload(
      await api.post(`/workspaces/${workspace.id}/folders`, {
        data: { name: `MVP smoke ${Date.now()}`, parentId: root.id },
      }),
    );

    const bytes = Buffer.from('Haven MVP: persistent upload and download.\n', 'utf8');
    const body = {
      workspaceId: workspace.id,
      folderId: folder.id,
      fileName: 'mvp-check.txt',
      mimeType: 'text/plain',
      sizeBytes: bytes.length,
    };
    const invalidUpload = await api.post('/files/upload/url', {
      data: { ...body, fileName: '../invalid.txt' },
    });
    expect(invalidUpload.status()).toBe(400);
    const grant = await payload(await api.post('/files/upload/url', { data: body }));
    const transfer = await anonymous.put(grant.uploadUrl, {
      headers: { ...grant.uploadHeaders, 'Content-Type': body.mimeType },
      data: bytes,
    });
    expect(transfer.ok()).toBeTruthy();
    const file = await payload(
      await api.post('/files/upload/complete', {
        data: {
          ...body,
          objectKey: grant.objectKey,
          checksum: createHash('sha256').update(bytes).digest('hex'),
        },
      }),
    );
    expect(file.fileId).toBeTruthy();
    const listingPath = `/files/workspace/${workspace.id}/folder/${folder.id}`;
    await expect
      .poll(
        async () => {
          const listing = await payload(await api.get(listingPath));
          return (Array.isArray(listing) ? listing : listing.items).find(
            (item: { id: string }) => item.id === file.fileId,
          )?.antivirusScanStatus;
        },
        { timeout: 90_000, intervals: [1000, 2000, 3000] },
      )
      .toBe('clean');

    await page.goto(`/?workspace=${workspace.id}&view=my-files&folder=${folder.id}`);
    await expect(page.getByText(body.fileName, { exact: true }).first()).toBeVisible({
      timeout: 30_000,
    });
    await page.reload();
    await expect(page.getByText(body.fileName, { exact: true }).first()).toBeVisible({
      timeout: 30_000,
    });
    const download = await payload(
      await api.get(`/files/${file.fileId}/download-url`, {
        params: { workspaceId: workspace.id },
      }),
    );
    // Route grants use HttpOnly cookies, separate from the OIDC bearer header.
    const storageState = await api.storageState();
    const downloader = await playwright.request.newContext({ storageState });
    try {
      const response = await downloader.get(download.downloadUrl);
      expect(response.ok()).toBeTruthy();
      expect(await response.body()).toEqual(bytes);
    } finally {
      await downloader.dispose();
    }
    await page.screenshot({ path: '../output/mvp/core-flow.png', fullPage: true });
  } finally {
    await api.dispose();
    await anonymous.dispose();
  }
});
