import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { SupportedLocale } from '../src/lib/i18n/types';
import { EN } from '../src/lib/i18n/locales/en';
import { VI_VN } from '../src/lib/i18n/locales/vi-VN';
import { RU } from '../src/lib/i18n/locales/ru';
import { ZH_CN } from '../src/lib/i18n/locales/zh-CN';
const TRANSLATIONS = { en: EN, 'vi-VN': VI_VN, ru: RU, 'zh-CN': ZH_CN };

for (const locale of ['vi-VN', 'en', 'ru', 'zh-CN'] as const) {
  test(`CDE responsibilities, flow guide and organization forms use ${locale}`, async ({ page }) => {
    const writes = await setup(page, { locale });
    const text = TRANSLATIONS[locale];
    await expect(page.getByTestId('cde-workflow-guide')).toContainText(text['cdeFlow.sharedHint']);
    await page.getByRole('button', { name: text['cdeFlow.addOrganization'], exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(text['cdeFlow.informationRole']).selectOption('APPOINTING_PARTY');
    await dialog.getByLabel(text['cdeFlow.organizationCodeLettersDigitsHyphens']).fill('CLIENT');
    await dialog.getByLabel(text['cdeFlow.organizationName'], { exact: true }).fill('Customer supplied name');
    await dialog.getByLabel(text['cdeFlow.projectRoleClientConsultantContractor']).fill('Customer supplied role');
    await dialog.getByRole('button', { name: text['common.save'], exact: true }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0].body).toMatchObject({ informationRole: 'APPOINTING_PARTY', name: 'Customer supplied name', code: 'CLIENT' });
    await page.getByRole('tab', { name: new RegExp(text['cdeFlow.informationRequirements']) }).click();
    await expect(page.getByText('Structural information')).toBeVisible();
  });
}

async function setup(
  page: Page,
  options: {
    enabled?: boolean;
    approve?: boolean;
    failDecision?: boolean;
    readOnly?: boolean;
    handover?: boolean;
    locale?: SupportedLocale;
  } = {},
) {
  await page.addInitScript(locale => localStorage.setItem('dms_locale', locale), options.locale ?? 'vi-VN');
  const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
  const requirement = {
    id: 'requirement',
    code: 'EIR-01',
    kind: 'EIR',
    title: 'Structural information',
    criteria: [{ key: 'dimensions', description: 'Kiểm tra kích thước', required: true }],
  };
  const deliverable = {
    id: 'delivery',
    code: 'D-01',
    title: 'Bản vẽ móng',
    taskTeam: 'STRUCTURE',
    contractPackage: 'PKG01',
    milestone: 'M01',
    plannedAt: '2026-10-05T00:00:00Z',
    baselineAt: '2026-10-01T00:00:00Z',
    status: 'SUBMITTED',
    responsibleUserId: 'author',
    requirementId: 'requirement',
    lockVersion: 2,
    history: [],
  };
  await page.route('http://localhost:3000/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': '*',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (request.method() === 'POST') {
      writes.push({ path, body: request.postDataJSON() });
      if (options.failDecision) {
        await route.fulfill({
          status: 400,
          headers,
          json: { message: 'Acceptance criteria are incomplete.' },
        });
        return;
      }
      deliverable.status = 'ACCEPTED';
      deliverable.lockVersion++;
      await route.fulfill({ json: deliverable, headers });
      return;
    }
    let data: unknown = {};
    if (path.endsWith('/capabilities'))
      data = {
        workspaceId: 'workspace',
        rollout: { enabled: true },
        capabilities: [
          {
            key: 'workflow',
            enabled: true,
            mode: options.readOnly ? 'READ_ONLY' : 'ACTIVE',
            configuration: {},
          },
        ],
      };
    if (path.endsWith('/preset'))
      data = {
        informationManagement: { enabled: options.enabled !== false, deliveryPlanning: true },
      };
    if (path.endsWith('/members')) data = [{ id: 'member', userId: 'author', name: 'Người tạo' }];
    if (path.endsWith('/directory')) data = { organizations: [], teams: [], canManage: true };
    if (path.endsWith('/information-management'))
      data = {
        actorId: 'reviewer',
        permissions: {
          plan: true,
          requirements: true,
          approve: options.approve !== false,
          share: true,
          edit: true,
        },
        requirements: [requirement],
        deliverables: [deliverable],
        releases: [],
        packages: options.handover
          ? [
              {
                id: 'handover',
                code: 'H-01',
                title: 'Gói kết cấu',
                manifestHash: 'manifest-hash',
                recipientIds: ['reviewer'],
                receipts: [],
              },
            ]
          : [],
        dashboard: {
          total: 1,
          accepted: deliverable.status === 'ACCEPTED' ? 1 : 0,
          submitted: 1,
          overdue: 0,
          taskTeams: [{ taskTeam: 'STRUCTURE', total: 1, accepted: 0, overdue: 0 }],
        },
      };
    await route.fulfill({ json: data, headers });
  });
  await page.goto('/tests/fixtures/information-management-harness.html');
  return writes;
}

test('information acceptance sends evidence and the current optimistic version', async ({
  page,
}) => {
  const writes = await setup(page);
  await expect(page.getByText('Bản vẽ móng')).toBeVisible();
  await expect(page.getByText('2026-10-01')).toBeVisible();
  await page.getByRole('button', { name: 'Nghiệm thu', exact: true }).click();
  await page.getByLabel('Nhận xét').fill('Kiểm tra đạt');
  await page.getByLabel('Bằng chứng đạt: Kiểm tra kích thước').fill('Biên bản R01');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByTestId('delivery-status-delivery')).toHaveText('Đã nghiệm thu');
  expect(writes[0]).toEqual({
    path: '/workspaces/workspace/information-management/deliverables/delivery/decide',
    body: {
      expectedVersion: 2,
      decision: 'ACCEPTED',
      comment: 'Kiểm tra đạt',
      checks: { dimensions: { passed: true, evidence: 'Biên bản R01' } },
    },
  });
});
test('a rejected API operation remains visibly submitted', async ({ page }) => {
  await setup(page, { failDecision: true });
  await page.getByRole('button', { name: 'Trả lại', exact: true }).click();
  await page.getByLabel('Nhận xét').fill('Cần hiệu chỉnh');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Acceptance criteria are incomplete.');
  await expect(page.getByTestId('delivery-status-delivery')).toHaveText('Đã giao nộp');
});
test('approval controls respect server permissions', async ({ page }) => {
  await setup(page, { approve: false });
  await expect(page.getByText('Bản vẽ móng')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nghiệm thu', exact: true })).toHaveCount(0);
});

test('read-only capability permits viewing and export while hiding all mutation controls', async ({
  page,
}) => {
  await setup(page, { readOnly: true, handover: true });
  await expect(page.getByText('Bản vẽ móng')).toBeVisible();
  await expect(page.getByText(/Chế độ chỉ đọc/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nghiệm thu', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Thêm hồ sơ giao nộp' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Xuất kế hoạch' })).toBeEnabled();
  await page.getByRole('tab', { name: /Yêu cầu thông tin/ }).click();
  await expect(page.getByRole('button', { name: 'Thêm yêu cầu' })).toHaveCount(0);
  await page.getByRole('tab', { name: /Gói bàn giao/ }).click();
  await expect(page.getByText('Gói kết cấu')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xác nhận nhận', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tải manifest' })).toBeEnabled();
});
test('the information panel is activated by the preset policy', async ({ page }) => {
  await setup(page, { enabled: false });
  await expect(page.getByTestId('information-management-panel')).toHaveCount(0);
});

test('plan filters, empty state and keyboard tab navigation work together', async ({ page }) => {
  await setup(page);
  await page.getByPlaceholder('Tìm mã, tên hồ sơ hoặc gói thầu').fill('no-match');
  await expect(page.getByRole('cell', { name: 'Bản vẽ móng' })).toHaveCount(0);
  await expect(page.getByText('Không có hồ sơ khớp bộ lọc')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
  await expect(page.getByText('Bản vẽ móng')).toBeVisible();
  await page.getByRole('tab', { name: /Kế hoạch giao nộp/ }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: /Yêu cầu thông tin/ })).toBeFocused();
  await expect(page.getByRole('tabpanel')).toContainText('Structural information');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: /Gói bàn giao/ })).toBeFocused();
  await expect(page.getByRole('tabpanel')).toContainText('Chưa có gói bàn giao');
  await page.keyboard.press('Home');
  await expect(page.getByText('Bản vẽ móng')).toBeVisible();
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`information dashboard and approval form fit ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await setup(page);
    await expect(page.getByText('Bản vẽ móng')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await mkdir('../output/ui-iso19650', { recursive: true });
    await page.screenshot({ path: `../output/ui-iso19650/dashboard-${width}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Nghiệm thu', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const bounds = await dialog.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(813);
    await expect(dialog.getByRole('button', { name: 'Lưu', exact: true })).toBeInViewport();
    await page.screenshot({ path: `../output/ui-iso19650/approval-${width}.png` });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
}
