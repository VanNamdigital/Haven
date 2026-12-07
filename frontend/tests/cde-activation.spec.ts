import { expect, test } from '@playwright/test';
import { projectId, setupCdeSession } from './support/cde-session';

test('the disabled CDE guidance opens functional profile settings and activates the sidebar immediately', async ({
  page,
}) => {
  const state = await setupCdeSession(page, { businessEnabled: false });
  await page.goto('/?workspace=' + projectId + '&view=information-management');
  await page.getByRole('button', { name: 'Cấu hình chức năng workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Bộ chức năng workspace' })).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Bộ chức năng', exact: true })
    .selectOption('construction_cde');
  await page.getByRole('button', { name: 'Áp dụng bộ chức năng' }).click();
  await expect(page.getByRole('combobox', { name: 'Bộ chức năng', exact: true })).toHaveValue(
    'construction_cde',
  );
  expect(state.writes).toEqual([
    {
      path: `/workspaces/${projectId}/solution-profile`,
      body: { solutionProfile: 'construction_cde' },
    },
  ]);
  await page.getByRole('button', { name: 'Quản lý thông tin', exact: true }).click();
  await expect(page.getByTestId('information-management-panel')).toBeVisible();
  await expect(page.getByText('Chưa có hồ sơ trong kế hoạch')).toBeVisible();
});

test('applying ISO 2.0.0 to an existing drive activates CDE in the same binding request', async ({
  page,
}) => {
  const state = await setupCdeSession(page, { businessEnabled: false });
  await page.goto('/?workspace=' + projectId + '&view=workspace-settings');
  await page.getByTestId('workspace-apply-preset').click();
  await page.getByTestId('preset-card-iso_19650_cde').click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('checkbox', { name: 'Bật bộ chức năng Construction / CDE cùng preset' }),
  ).toBeChecked();
  await dialog
    .getByRole('checkbox', { name: 'Tôi đồng ý thay cấu hình preset của workspace này.' })
    .check();
  await dialog.getByTestId('preset-apply').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Bộ chức năng', exact: true })).toHaveValue(
    'construction_cde',
  );
  expect(state.writes).toEqual([
    {
      path: `/workspaces/${projectId}/preset-binding`,
      body: { presetId: 'iso-preset', solutionProfile: 'construction_cde' },
    },
  ]);
  await page.getByRole('button', { name: 'Quản lý thông tin', exact: true }).click();
  await expect(page.getByTestId('information-management-panel')).toBeVisible();
});

test('an administrator can keep the current function profile when applying a preset', async ({
  page,
}) => {
  const state = await setupCdeSession(page, { businessEnabled: false });
  await page.goto('/?workspace=' + projectId + '&view=workspace-settings');
  await page.getByTestId('workspace-apply-preset').click();
  await page.getByTestId('preset-card-iso_19650_cde').click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('checkbox', { name: 'Bật bộ chức năng Construction / CDE cùng preset' })
    .uncheck();
  await dialog
    .getByRole('checkbox', { name: 'Tôi đồng ý thay cấu hình preset của workspace này.' })
    .check();
  await dialog.getByTestId('preset-apply').click();
  await expect(dialog).toHaveCount(0);
  expect(state.solutionProfile).toBe('simple_drive');
  expect(state.writes).toEqual([
    { path: `/workspaces/${projectId}/preset-binding`, body: { presetId: 'iso-preset' } },
  ]);
});

for (const readOnly of [false, true]) {
  test(`ISO approval assignments are accessible from the sidebar${readOnly ? ' in read-only mode' : ''}`, async ({
    page,
  }) => {
    await setupCdeSession(page);
    const decisions: unknown[] = [];
    let decided = false;
    await page.route('http://localhost:3000/approvals/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() === 'OPTIONS')
        return route.fulfill({
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': '*',
            'Access-Control-Allow-Methods': '*',
          },
        });
      if (request.method() === 'POST') {
        decisions.push(request.postDataJSON());
        decided = true;
      } else expect(url.searchParams.get('workspaceId')).toBe(projectId);
      return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: {
          data: {
            items: decided
              ? []
              : [
                  {
                    id: 'step',
                    workflowInstanceId: 'instance',
                    stepKey: 'Technical review',
                    status: 'IN_PROGRESS',
                    approverUserId: 'actor',
                    decisionComment: null,
                    eSignEnvelopeId: null,
                    workflow: {
                      id: 'instance',
                      workspaceId: projectId,
                      workflowKey: 'share_information',
                      resourceType: 'FILE',
                      resourceId: 'document',
                      status: 'IN_PROGRESS',
                      resourceSnapshot: {
                        fileName: 'Bản vẽ móng.pdf',
                        metadata: { revision: 'P02' },
                      },
                    },
                  },
                ],
          },
        },
      });
    });
    if (readOnly)
      await page.route('http://localhost:3000/workspaces/**/capabilities', (route) =>
        route.fulfill({
          json: {
            workspaceId: projectId,
            rollout: { enabled: true, scope: 'global' },
            capabilities: ['approval', 'workflow', 'tasks', 'files'].map((key) => ({
              key,
              mode: key === 'workflow' ? 'READ_ONLY' : 'ACTIVE',
              enabled: true,
            })),
          },
          headers: { 'Access-Control-Allow-Origin': '*' },
        }),
      );
    await page.goto('/?workspace=' + projectId + '&view=approval-inbox');
    const inbox = page.getByTestId('approval-inbox');
    await expect(inbox.getByTestId('approval-step-card')).toContainText('Bản vẽ móng.pdf');
    if (readOnly) {
      await expect(inbox.getByTestId('approval-approve')).toHaveCount(0);
      await expect(inbox.getByText('Chỉ được xem các bước duyệt.')).toBeVisible();
      expect(decisions).toEqual([]);
    } else {
      await inbox.getByRole('textbox').fill('Đã kiểm tra bản vẽ P02');
      await inbox.getByTestId('approval-approve').click();
      await expect(inbox.getByText('Không có bước duyệt nào đang chờ bạn.')).toBeVisible();
      expect(decisions).toEqual([{ decision: 'APPROVED', comment: 'Đã kiểm tra bản vẽ P02' }]);
    }
  });
}

test('the workflow page displays actual preset stages and a document can start ISO approval without legacy templates', async ({
  page,
}) => {
  const state = await setupCdeSession(page);
  await page.route('http://localhost:3000/files/workspace/**', (route) =>
    route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        items: [
          {
            id: 'document',
            workspaceId: projectId,
            folderId: 'root-project',
            name: 'Bản vẽ móng.pdf',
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
  await page.goto('/?workspace=' + projectId + '&view=workflows');
  const summary = page.getByRole('region', { name: 'Quy trình theo cấu hình mẫu' });
  await expect(summary.getByText('Kiểm tra và chấp thuận chia sẻ', { exact: true })).toBeVisible();
  await expect(
    summary.getByText('Cho phép phát hành và chấp nhận thông tin', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Tài liệu', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Chọn Bản vẽ móng.pdf' }).check();
  await page.getByRole('button', { name: 'Gửi theo quy trình', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Gửi phiên bản để duyệt' });
  await expect(dialog.getByRole('combobox', { name: 'Quy trình', exact: true })).toHaveValue(
    'preset:iso_share_approval',
  );
  await expect(dialog.getByRole('combobox').locator('option')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Gửi duyệt', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.writes).toEqual([
    {
      path: '/files/document/approvals/iso_share_approval/start',
      body: { expectedFileVersionId: 'current-version' },
    },
  ]);
});
