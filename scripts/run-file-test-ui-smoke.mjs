import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.env.DMS_ROOT ?? process.cwd();
const baseUrl = process.env.DMS_PLAYWRIGHT_URL ?? 'http://localhost:5180/';
const apiBase = process.env.DMS_API_BASE_URL ?? 'http://localhost:3000';
const keycloakBase = process.env.DMS_KEYCLOAK_BASE_URL ?? 'http://localhost:8080';
const email = process.env.DMS_E2E_EMAIL ?? 'smoke@example.test';
const password = process.env.DMS_E2E_PASSWORD ?? 'admin';
const smokeFiles = {
  image: process.env.DMS_SMOKE_IMAGE ?? 'sample-image.png',
  video: process.env.DMS_SMOKE_VIDEO ?? 'sample-video.mp4',
  pdf: process.env.DMS_SMOKE_PDF ?? 'sample-document.pdf',
  office: process.env.DMS_SMOKE_OFFICE ?? 'sample-document.docx',
  model: process.env.DMS_SMOKE_MODEL ?? 'sample-model.ifc',
  unsupported: process.env.DMS_SMOKE_UNSUPPORTED ?? 'sample-file.dwg',
  spreadsheet: process.env.DMS_SMOKE_SPREADSHEET ?? 'sample-spreadsheet.xlsx',
};
const clientSecret = process.env.KEYCLOAK_CLIENT_SECRET;
if (!clientSecret) throw new Error('KEYCLOAK_CLIENT_SECRET is required for confidential-client test login.');
const storageState = process.env.DMS_PLAYWRIGHT_STORAGE_STATE ?? path.resolve(root, 'output/playwright/auth-state.json');
const reportPath = process.env.DMS_FILE_TEST_REPORT ?? path.resolve(root, 'output/reports/TEST_FILE_TEST_PREVIEW_RESULT.md');
const screenshotPath = path.resolve(root, 'output/playwright/file-test-ui-smoke.png');
const resultPath = path.resolve(root, 'output/playwright/file-test-ui-smoke.json');

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractWorkspaceId(report) {
  const match = /WorkspaceId:\s+([0-9a-f-]+)/i.exec(report);
  assert(match, `WorkspaceId not found in ${reportPath}`);
  return match[1];
}

async function getToken() {
  const body = new URLSearchParams({
    grant_type: 'password',
    client_id: 'dms-api',
    client_secret: clientSecret,
    username: email,
    password,
  });
  const response = await fetch(`${keycloakBase}/realms/dms/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  assert(response.ok, `Token request failed with HTTP ${response.status}`);
  return (await response.json()).access_token;
}

function uploadHeaders(payload, contentType) {
  return { ...(payload.uploadHeaders ?? {}), 'Content-Type': contentType };
}

async function apiGet(token, pathName) {
  const response = await fetch(`${apiBase}${pathName}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  assert(response.ok, `GET ${pathName} failed with HTTP ${response.status}`);
  const payload = await response.json();
  return payload.data ?? payload;
}

async function selectWorkspace(page, workspaceName) {
  const switcher = page.locator('button[aria-haspopup="listbox"]').first();
  await switcher.click();
  const workspaceOption = page
    .getByRole('listbox')
    .getByRole('button', { name: new RegExp(`^${escapeRegExp(workspaceName)}\\b`) })
    .first();
  await workspaceOption.click();
  await switcher.filter({ hasText: workspaceName }).waitFor({ state: 'visible', timeout: 30000 });
}

async function openFixtureFolder(page, videoName) {
  if (await page.getByText(/Too Many Requests/i).count()) {
    await page.waitForTimeout(65000);
    await page.getByRole('button', { name: /Refresh/i }).click();
  }
  const fixtureRow = page.getByRole('row').filter({ hasText: 'Uploaded fixtures' }).first();
  await fixtureRow.waitFor({ state: 'visible', timeout: 30000 });
  await fixtureRow.click();
  await page.getByText(videoName, { exact: true }).waitFor({ state: 'visible', timeout: 30000 });
}

async function closePreview(page) {
  await page.getByRole('button', { name: 'Close preview' }).click();
  await page.getByRole('button', { name: 'Close preview' }).waitFor({ state: 'detached', timeout: 15000 }).catch(() => undefined);
}

async function previewFile(page, fileName, kind) {
  const row = page.getByRole('row').filter({ hasText: fileName }).first();
  await row.waitFor({ state: 'visible', timeout: 30000 });
  await row.getByRole('button', { name: 'Preview' }).click();
  await page.getByText(fileName, { exact: true }).first().waitFor({ state: 'visible', timeout: 30000 });

  if (kind === 'image') {
    await page.locator(`img[alt="${fileName.replace(/"/g, '\\"')}"]`).waitFor({ state: 'visible', timeout: 30000 });
  } else if (kind === 'video') {
    await page.locator('video').waitFor({ state: 'visible', timeout: 30000 });
  } else if (kind === 'pdf' || kind === 'office') {
    await page.locator(`iframe[title="${fileName.replace(/"/g, '\\"')}"]`).waitFor({ state: 'visible', timeout: 30000 });
  } else if (kind === 'model') {
    await page.locator('canvas[id^="dms-model-canvas-"]').waitFor({ state: 'visible', timeout: 30000 });
    await page.getByText(/Converted model failed|Model preview failed/i).waitFor({ state: 'visible', timeout: 2000 }).then(() => {
      throw new Error(`${fileName} model preview displayed an error`);
    }).catch((error) => {
      if (!String(error).includes('Timeout')) {
        throw error;
      }
    });
  } else if (kind === 'unsupported') {
    await page.getByText(/not supported|chÆ°a há»— trá»£|chÃ†Â°a hÃ¡Â»â€” trÃ¡Â»Â£/i).first().waitFor({ state: 'visible', timeout: 30000 });
  }

  if (kind !== 'unsupported' && kind !== 'model') {
    const openLink = page.getByRole('link', { name: 'Open', exact: true }).first();
    await openLink.waitFor({ state: 'visible', timeout: 15000 });
    const href = await openLink.getAttribute('href');
    assert(href && /^https?:\/\//i.test(href), `${fileName} Open link did not expose an absolute URL`);
    const popupPromise = page.waitForEvent('popup', { timeout: 5000 }).catch(() => null);
    const currentUrl = page.url();
    await openLink.click();
    const popup = await popupPromise;
    if (popup) {
      await popup.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => undefined);
      await popup.close();
    } else if (page.url() !== currentUrl) {
      await page.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => undefined);
    }
  }

  await closePreview(page);
}

async function openDetails(page, fileName) {
  const row = page.getByRole('row').filter({ hasText: fileName }).first();
  await row.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('button', { name: 'Details' }).click();
  await page.getByRole('button', { name: 'Close details' }).waitFor({ state: 'visible', timeout: 30000 });
  await page.getByText(fileName, { exact: true }).first().waitFor({ state: 'visible', timeout: 30000 });
  await page.getByRole('button', { name: 'Close details' }).click();
}

function relevantBrowserError(text) {
  return /ERR_BLOCKED_BY_RESPONSE|NotSameOrigin|Cross-Origin-Resource-Policy|Model preview failed|Converted model failed|Failed to open preview/i.test(text);
}

const report = await readFile(reportPath, 'utf8');
const workspaceId = extractWorkspaceId(report);
const token = await getToken();
const workspace = await apiGet(token, `/workspaces/${workspaceId}`);
assert(workspace?.name, `Workspace ${workspaceId} was not found`);

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ storageState, viewport: { width: 1440, height: 960 } });
const page = await context.newPage();
const browserErrors = [];

page.on('console', (message) => {
  const text = message.text();
  if (message.type() === 'error' && relevantBrowserError(text)) {
    browserErrors.push({ type: 'console', text });
  }
});
page.on('pageerror', (error) => {
  if (relevantBrowserError(error.message)) {
    browserErrors.push({ type: 'pageerror', text: error.message });
  }
});
page.on('requestfailed', (request) => {
  const failure = request.failure();
  const text = `${request.url()} ${failure?.errorText ?? ''}`;
  if (relevantBrowserError(text)) {
    browserErrors.push({ type: 'requestfailed', text });
  }
});

try {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'User menu' }).waitFor({ state: 'visible', timeout: 30000 });
  await selectWorkspace(page, workspace.name);
  await page.getByRole('button', { name: 'My Files' }).click();
  await openFixtureFolder(page, smokeFiles.video);

  await previewFile(page, smokeFiles.image, 'image');
  await previewFile(page, smokeFiles.video, 'video');
  await previewFile(page, smokeFiles.pdf, 'pdf');
  await previewFile(page, smokeFiles.office, 'office');
  await previewFile(page, smokeFiles.model, 'model');
  await previewFile(page, smokeFiles.unsupported, 'unsupported');
  await openDetails(page, smokeFiles.spreadsheet);

  assert(browserErrors.length === 0, `Preview-related browser errors: ${browserErrors.map((entry) => entry.text).join(' | ')}`);

  await mkdir(path.dirname(screenshotPath), { recursive: true });
  await page.screenshot({ path: screenshotPath, fullPage: true });
  const result = {
    ok: true,
    baseUrl,
    workspaceId,
    workspaceName: workspace.name,
    checked: ['image', 'video', 'pdf', 'office', 'model', 'unsupported-dwg', 'details'],
    screenshotPath,
  };
  await writeFile(resultPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}


