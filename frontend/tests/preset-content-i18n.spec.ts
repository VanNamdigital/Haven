import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import type { PresetDto } from '../src/features/presets/presetTypes';
import type { SupportedLocale } from '../src/lib/i18n/types';
import { EN } from '../src/lib/i18n/locales/en';
import { VI_VN } from '../src/lib/i18n/locales/vi-VN';
import { RU } from '../src/lib/i18n/locales/ru';
import { ZH_CN } from '../src/lib/i18n/locales/zh-CN';
import { setupCdeSession } from './support/cde-session';

const preset = JSON.parse(readFileSync('../docs/presets/iso-19650-cde-v2.0.0.json', 'utf8')).preset as PresetDto;
const catalogs = { en: EN, 'vi-VN': VI_VN, ru: RU, 'zh-CN': ZH_CN };
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
const text = (locale: SupportedLocale, path: string) => preset.schema.i18n!.entries[path].translations[locale];

async function setup(page: Page, locale: SupportedLocale, custom = false) {
  await setupCdeSession(page, { locale });
  const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
  const current = { ...preset, id: 'iso-preset', status: 'DRAFT' };
  let values: Record<string, unknown> = Object.fromEntries(preset.schema.metadataSchema.filter(field => field.required).map(field => [field.key, 'fixture']));
  values = { ...values, project_code: 'TEST', suitability: 'S0', security_classification: 'internal', revision: 'P01.01' };
  await page.route('http://localhost:3000/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    let data: unknown;
    if (path === '/presets') data = { items: [current] };
    else if (path === '/workspaces/project-cde/preset') data = {
      source: 'BOUND', presetKey: preset.key, presetSemver: '2.0.0', i18n: preset.schema.i18n,
      uiModules: preset.schema.uiModules, lifecycleStates: preset.schema.lifecycleStates.states,
      lifecycleTransitions: preset.schema.lifecycleStates.transitions, metadataSchema: preset.schema.metadataSchema,
      validationRules: preset.schema.validationRules, approvalWorkflows: preset.schema.approvalWorkflows,
    };
    else if (path === '/workspaces/project-cde/metadata-schema') data = { fields: preset.schema.metadataSchema.map((field, displayOrder) => ({
      id: field.key, fieldKey: field.key, fieldLabel: custom && field.key === 'project_code' ? 'Customer project label' : field.label,
      fieldType: field.type, required: field.required, config: field.config ?? {}, aiHint: field.aiHint ?? null, displayOrder, source: 'PRESET',
    })) };
    else if (path === '/files/document/metadata') {
      if (request.method() === 'PUT') {
        const body = request.postDataJSON();
        writes.push({ path, body });
        values = body.values;
      }
      data = { values: Object.entries(values).map(([fieldKey, value]) => ({ fieldKey, value })), completeness: { requiredFilled: 14, requiredTotal: 14 } };
    } else if (path === '/presets/iso-preset' && request.method() === 'PATCH') {
      writes.push({ path, body: request.postDataJSON() });
      data = current;
    } else if (path.endsWith('/next-sequence')) data = { nextSequence: '0002' };
    else return route.fallback();
    return route.fulfill({ headers, json: { data } });
  });
  await page.goto('/tests/fixtures/preset-content-harness.html');
  await expect(page.locator('#metadata-project_code')).toHaveValue('TEST');
  return writes;
}

for (const locale of ['vi-VN', 'en', 'ru', 'zh-CN'] as const) {
  test(`preset content follows ${locale} and saves canonical values`, async ({ page }) => {
    const writes = await setup(page, locale);
    const form = page.getByTestId('metadata-form'), builder = page.getByTestId('builder');
    await expect(builder.getByRole('checkbox', { name: text(locale, 'uiModules.models.label'), exact: true })).toBeChecked();
    for (const field of preset.schema.metadataSchema) await expect(form.locator(`label[for="metadata-${field.key}"]`)).toContainText(text(locale, `metadataSchema.${field.key}.label`));
    await expect(form).toContainText(text(locale, 'metadataSchema.project_code.aiHint'));
    const security = form.locator('#metadata-security_classification');
    await expect(security.locator('option[value="confidential"]')).toHaveText(text(locale, 'metadataSchema.security_classification.options.confidential'));
    await security.selectOption('confidential');
    await form.getByRole('button', { name: catalogs[locale]['common.save'], exact: true }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0].body.values).toMatchObject({ project_code: 'TEST', security_classification: 'confidential', suitability: 'S0', revision: 'P01.01' });
    await builder.getByRole('button', { name: catalogs[locale]['presetUi.metadata'], exact: true }).click();
    await expect(builder.getByTestId('metadata-label-project_code')).toHaveValue(text(locale, 'metadataSchema.project_code.label'));
    await builder.getByRole('button', { name: catalogs[locale]['presetUi.states'], exact: true }).click();
    await expect(builder.locator('select').first()).toHaveValue('wip');
    await expect(builder.locator('select').first().locator('option[value="shared"]')).toHaveText(text(locale, 'lifecycleStates.shared.name'));
    await builder.getByRole('button', { name: catalogs[locale]['presetUi.rules'], exact: true }).click();
    await expect(builder.getByTestId('rule-label-iso_naming')).toHaveValue(text(locale, 'validationRules.iso_naming.label'));
    await expect(builder).toContainText(text(locale, 'validationRules.iso_naming.message'));
    await builder.getByRole('button', { name: catalogs[locale]['presetUi.approvals'], exact: true }).click();
    await expect(builder.getByTestId('workflow-name-iso_publish_approval')).toHaveValue(text(locale, 'approvalWorkflows.iso_publish_approval.name'));
    await expect(builder.getByTestId('step-name-step_review')).toHaveValue(text(locale, 'approvalWorkflows.iso_publish_approval.steps.step_review.name'));
    await builder.getByTestId('preset-builder-save').click();
    await expect.poll(() => writes.length).toBe(2);
    expect(writes[1].body).toEqual({ name: preset.name, description: preset.description, schema: preset.schema });
    if (locale === 'vi-VN') {
      await mkdir('../output/preset-i18n/screenshots', { recursive: true });
      await builder.screenshot({ path: '../output/preset-i18n/screenshots/preset-builder-vi.png' });
      await form.screenshot({ path: '../output/preset-i18n/screenshots/metadata-vi.png' });
    }
    await page.getByTestId('open-picker').click();
    await expect(page.getByTestId('preset-card-iso_19650_cde')).toContainText(text(locale, 'description'));
    await page.getByRole('button', { name: catalogs[locale]['common.close'], exact: true }).click();
    await page.getByTestId('open-naming').click();
    await expect(page.getByRole('dialog')).toContainText(text(locale, 'validationRules.iso_naming.namingFields.project.label'));
    await page.getByRole('button', { name: catalogs[locale]['presetUi.nameAndUpload'], exact: true }).click();
    await expect(page.getByTestId('renamed')).toContainText('TEST-DSE-ZZ-00-DR-Z-');
  });
}

test('switching locale preserves unsaved metadata, naming values and custom labels', async ({ page }) => {
  const writes = await setup(page, 'vi-VN', true);
  await expect(page.getByTestId('metadata-form')).toContainText('Customer project label');
  await page.locator('#metadata-project_code').fill('');
  await page.getByTestId('metadata-form').getByRole('button', { name: VI_VN['common.save'], exact: true }).click();
  await expect(page.getByTestId('metadata-form')).toContainText('Thiếu trường bắt buộc: Customer project label');
  await page.getByTestId('locale').selectOption('en');
  await expect(page.getByTestId('metadata-form')).toContainText(EN['presetUi.metadataMissing'].replace('{0}', 'Customer project label'));
  await page.locator('#metadata-project_code').fill('UNSAVED');
  await page.getByTestId('locale').selectOption('zh-CN');
  await page.getByTestId('locale').selectOption('en');
  await expect(page.getByTestId('metadata-form')).toContainText(text('en', 'metadataSchema.originator.label'));
  await expect(page.locator('#metadata-project_code')).toHaveValue('UNSAVED');
  await expect(page.getByTestId('metadata-form')).toContainText('Customer project label');
  await page.getByTestId('metadata-form').getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].body.values).toMatchObject({ project_code: 'UNSAVED' });
  await page.getByTestId('open-naming').click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input').first().fill('CUSTOM');
  await dialog.locator('input').last().fill('0099');
  await page.getByTestId('locale').evaluate((select: HTMLSelectElement) => { select.value = 'ru'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  await expect(dialog).toContainText(text('ru', 'validationRules.iso_naming.namingFields.project.label'));
  await expect(dialog.locator('input').first()).toHaveValue('CUSTOM');
  await expect(dialog.locator('input').last()).toHaveValue('0099');
  await dialog.getByRole('button', { name: catalogs.ru['presetUi.nameAndUpload'], exact: true }).click();
  await expect(page.getByTestId('renamed')).toHaveText('CUSTOM-DSE-ZZ-00-DR-Z-0099.pdf');
});
