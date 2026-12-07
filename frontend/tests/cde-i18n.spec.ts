import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { SupportedLocale, TranslationKey } from '../src/lib/i18n/types';
import { EN } from '../src/lib/i18n/locales/en';
import { VI_VN } from '../src/lib/i18n/locales/vi-VN';
import { RU } from '../src/lib/i18n/locales/ru';
import { ZH_CN } from '../src/lib/i18n/locales/zh-CN';
import { projectId, setupCdeSession } from './support/cde-session';

const locales: SupportedLocale[] = ['vi-VN', 'en', 'ru', 'zh-CN'];
const fileName = 'Bản vẽ móng.pdf';
const catalogs = { 'vi-VN': VI_VN, en: EN, ru: RU, 'zh-CN': ZH_CN };
function t(locale: SupportedLocale, key: TranslationKey, ...args: Array<string | number>) {
  return catalogs[locale][key].replace(/\{(\d+)\}/g, (_, index) => String(args[Number(index)]));
}
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': '*',
};

async function mockDocument(page: Page) {
  await page.route('http://localhost:3000/files/document/versions**', (route) =>
    route.fulfill({
      headers,
      json: [
        {
          id: 'current-version',
          fileId: 'document',
          versionNumber: 2,
          sizeBytes: '1024',
          mimeType: 'application/pdf',
          comment: 'Customer version note',
          status: 'draft',
          isCurrent: true,
          createdBy: 'actor',
          createdAt: '2026-10-05T00:00:00Z',
          availability: 'available',
          comparisonEligible: true,
          storageState: 'final',
        },
      ],
    }),
  );
  await page.route('http://localhost:3000/files/workspace/**', (route) =>
    route.fulfill({
      headers,
      json: {
        items: [
          {
            id: 'document',
            workspaceId: projectId,
            folderId: 'root-project',
            name: fileName,
            extension: 'pdf',
            mimeType: 'application/pdf',
            sizeBytes: '1024',
            currentVersionId: 'current-version',
            stateKey: 'wip',
            antivirusScanStatus: 'clean',
            updatedAt: '2026-10-05T00:00:00Z',
          },
        ],
        total: 1,
      },
    }),
  );
}

for (const locale of locales) {
  test(`${locale}: workflow builder and file actions use one locale and preserve API values`, async ({
    page,
  }) => {
    const state = await setupCdeSession(page, { locale });
    await mockDocument(page);
    await page.route('http://localhost:3000/transmittals', async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (route.request().method() !== 'POST') return route.fallback();
      state.writes.push({ path: '/transmittals', body: route.request().postDataJSON() });
      return route.fulfill({ headers, json: { id: 'draft-transmittal' } });
    });
    await page.goto(`/?workspace=${projectId}&view=workflows`);
    const summary = page.getByRole('region', { name: t(locale, 'cde.presetWorkflows') });
    await expect(summary).toContainText(t(locale, 'cde.leadAppointedPartyAuthorization'));
    await expect(summary).toContainText(t(locale, 'cde.appointingPartyAcceptance'));
    if (locale !== 'en') {
      await expect(summary).not.toContainText('Lead appointed party authorization');
      await expect(summary).not.toContainText('Start workflow');
    }
    await mkdir('../output/ui-iso19650', { recursive: true });
    await page.screenshot({ path: `../output/ui-iso19650/i18n-workflow-${locale}.png` });
    await page.getByRole('button', { name: t(locale, 'cde.createTemplate'), exact: true }).click();
    await expect(
      page.getByRole('heading', { name: t(locale, 'cde.workflowTemplateBuilder') }),
    ).toBeVisible();
    await expect(
      page.getByRole('textbox', { name: t(locale, 'cde.stepName'), exact: true }),
    ).toHaveValue(t(locale, 'cde.approval'));
    await page.getByRole('button', { name: t(locale, 'transmittal.cancel'), exact: true }).click();

    await page
      .getByRole('button', { name: t(locale, 'nav.workspaceDocuments'), exact: true })
      .click();
    await page.getByRole('checkbox', { name: t(locale, 'cde.select0', fileName) }).check();
    await page.getByRole('button', { name: t(locale, 'cde.createIssue'), exact: true }).click();
    let dialog = page.getByRole('dialog', { name: t(locale, 'cde.createIssue') });
    await dialog
      .getByRole('textbox', { name: t(locale, 'cde.title'), exact: true })
      .fill('Customer issue title');
    await dialog
      .getByRole('textbox', { name: t(locale, 'transmittal.description'), exact: true })
      .fill('Customer issue description');
    await dialog.getByRole('button', { name: t(locale, 'cde.create'), exact: true }).click();
    await expect(dialog).toHaveCount(0);

    await page.getByRole('button', { name: t(locale, 'transmittal.create'), exact: true }).click();
    dialog = page.getByRole('dialog', { name: t(locale, 'transmittal.create') });
    await dialog
      .getByRole('textbox', { name: t(locale, 'cde.title'), exact: true })
      .fill('Customer transmittal title');
    await expect(
      dialog.getByRole('combobox', { name: t(locale, 'transmittal.type'), exact: true }),
    ).toHaveValue('document_transmittal');
    await dialog.getByRole('button', { name: t(locale, 'cde.createDraft'), exact: true }).click();
    await expect(dialog).toHaveCount(0);

    await page.getByRole('button', { name: t(locale, 'cde.startWorkflow'), exact: true }).click();
    dialog = page.getByRole('dialog', { name: t(locale, 'cde.submitVersionForApproval') });
    await expect(
      dialog.getByRole('combobox', { name: t(locale, 'transmittal.workflow'), exact: true }),
    ).toHaveValue('preset:iso_share_approval');
    await dialog
      .getByRole('button', { name: t(locale, 'cde.submitForApproval'), exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(t(locale, 'cde.currentVersion'), { exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: t(locale, 'cde.submitForApproval'), exact: true }),
    ).toBeEnabled();
    expect(state.writes).toEqual([
      {
        path: '/issues',
        body: {
          workspaceId: projectId,
          targetType: 'file',
          targetId: 'document',
          title: 'Customer issue title',
          description: 'Customer issue description',
        },
      },
      {
        path: '/transmittals',
        body: {
          workspaceId: projectId,
          title: 'Customer transmittal title',
          type: 'document_transmittal',
          purpose: 'for_review',
        },
      },
      {
        path: '/transmittals/draft-transmittal/documents',
        body: { fileId: 'document', fileVersionId: 'current-version' },
      },
      {
        path: '/files/document/approvals/iso_share_approval/start',
        body: { expectedFileVersionId: 'current-version' },
      },
    ]);
  });

  test(`${locale}: review and approval inboxes translate statuses and keep decision codes`, async ({
    page,
  }) => {
    await setupCdeSession(page, { locale });
    const writes: Array<{ path: string; body: unknown }> = [];
    let reviewed = false;
    let approved = false;
    await page.route('http://localhost:3000/transmittals/reviews/**', async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (request.method() === 'POST') {
        writes.push({ path: new URL(request.url()).pathname, body: request.postDataJSON() });
        reviewed = true;
      }
      return route.fulfill({
        headers,
        json: [
          {
            id: 'review',
            documentName: fileName,
            reviewerId: 'actor',
            reviewerName: 'Customer reviewer',
            status: reviewed ? 'completed' : 'in_progress',
            result: reviewed ? 'approved_with_comments' : null,
            dueDate: null,
            comment: null,
          },
        ],
      });
    });
    await page.route('http://localhost:3000/transmittals/approvals/**', async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (request.method() === 'POST') {
        writes.push({ path: new URL(request.url()).pathname, body: request.postData() });
        approved = true;
      }
      return route.fulfill({
        headers,
        json: approved
          ? []
          : [
              {
                id: 'transmittal-approval',
                approverId: 'actor',
                approverName: 'Customer approver',
                stepName: null,
                stepOrder: 2,
                status: 'pending',
              },
            ],
      });
    });
    await page.route('http://localhost:3000/approvals/**', async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (request.method() === 'POST')
        writes.push({ path: new URL(request.url()).pathname, body: request.postDataJSON() });
      return route.fulfill({
        headers,
        json: {
          items: [
            {
              id: 'iso-step',
              workflowInstanceId: 'iso-instance',
              stepKey: 'step_review',
              status: 'IN_PROGRESS',
              approverUserId: 'actor',
              decisionComment: null,
              eSignEnvelopeId: null,
              workflow: {
                id: 'iso-instance',
                workflowKey: 'iso_publish_approval',
                resourceType: 'FILE',
                resourceId: 'document',
                status: 'IN_PROGRESS',
                resourceSnapshot: { fileName, metadata: { revision: 'P02' } },
              },
            },
          ],
        },
      });
    });
    await page.goto(`/?workspace=${projectId}&view=transmittals`);
    await page.getByRole('tab', { name: t(locale, 'transmittal.myReviews'), exact: true }).click();
    await expect(page.getByPlaceholder(t(locale, 'cde.searchReviews'))).toBeVisible();
    await page.getByRole('button', { name: new RegExp(fileName.replace('.', '\\.')) }).click();
    await page
      .getByRole('combobox', { name: t(locale, 'transmittal.reviewResult') })
      .selectOption('approved_with_comments');
    await page.getByPlaceholder(t(locale, 'cde.enterReviewComments')).fill('Customer comment');
    await page
      .getByRole('button', { name: t(locale, 'transmittal.submitReview'), exact: true })
      .click();
    await expect(
      page.getByText(t(locale, 'transmittal.reviewApprovedWithComments'), { exact: true }),
    ).toBeVisible();

    await page
      .getByRole('tab', { name: t(locale, 'transmittal.myApprovals'), exact: true })
      .click();
    await page.getByRole('button', { name: new RegExp(t(locale, 'cde.step0', 2)) }).click();
    await page.getByRole('button', { name: t(locale, 'transmittal.approve'), exact: true }).click();
    await expect(
      page.getByText(t(locale, 'transmittal.noApprovalTasks'), { exact: true }),
    ).toBeVisible();

    await page.getByRole('button', { name: t(locale, 'nav.approvalInbox'), exact: true }).click();
    const inbox = page.getByTestId('approval-inbox');
    await expect(
      inbox.getByText(t(locale, 'cde.leadAppointedPartyAuthorization'), { exact: true }),
    ).toBeVisible();
    await expect(inbox).not.toContainText('IN_PROGRESS');
    await inbox.getByRole('textbox').fill('Customer approval');
    await inbox.getByTestId('approval-approve').click();
    await expect.poll(() => writes.length).toBe(3);
    expect(writes).toEqual([
      {
        path: '/transmittals/reviews/review/submit',
        body: { result: 'approved_with_comments', comment: 'Customer comment' },
      },
      { path: '/transmittals/approvals/transmittal-approval/approve', body: null },
      {
        path: '/approvals/iso-instance/steps/iso-step/decide',
        body: { decision: 'APPROVED', comment: 'Customer approval' },
      },
    ]);
  });
}

test('switching Vietnamese to English updates an open CDE screen and preserves custom names', async ({
  page,
}) => {
  await setupCdeSession(page);
  await page.route('http://localhost:3000/workflow-templates**', (route) =>
    route.fulfill({
      headers,
      json: [
        {
          id: 'custom',
          name: 'Quy trình của khách hàng',
          description: 'User content',
          isActive: true,
          steps: [],
        },
      ],
    }),
  );
  await page.goto(`/?workspace=${projectId}&view=workflows`);
  await expect(page.getByRole('region', { name: 'Quy trình theo cấu hình mẫu' })).toBeVisible();
  await page.getByRole('button', { name: t('vi-VN', 'topbar.changeLanguage') }).click();
  await page.getByRole('button', { name: '🇬🇧 English' }).click();
  const summary = page.getByRole('region', { name: 'Preset workflows' });
  await expect(summary).toBeVisible();
  await expect(summary).toContainText('Lead appointed party authorization');
  await expect(page.getByText('Quy trình của khách hàng', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Create template', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Step name', exact: true })).toHaveValue(
    'Approval',
  );
  expect(await page.evaluate(() => localStorage.getItem('dms_locale'))).toBe('en');
});
