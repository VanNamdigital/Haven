import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const baseUrl = process.env.DMS_PLAYWRIGHT_URL ?? 'http://localhost:5180/';
const email = process.env.DMS_E2E_EMAIL ?? 'smoke@example.test';
const password = process.env.DMS_E2E_PASSWORD ?? 'admin';
const outputPath = process.env.DMS_PLAYWRIGHT_STORAGE_STATE ?? path.resolve('output/playwright/auth-state.json');

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();

try {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /^sign in$|đăng nhập/i }).click();
  await page.getByRole('textbox', { name: /username|email/i }).fill(email);
  await page.getByRole('textbox', { name: /^password$/i }).fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.getByRole('button', { name: 'User menu' }).waitFor({ state: 'visible', timeout: 30000 });
  await mkdir(path.dirname(outputPath), { recursive: true });
  await page.context().storageState({ path: outputPath });
  console.log(JSON.stringify({ ok: true, baseUrl, email, outputPath }));
} finally {
  await browser.close();
}
