import { createHash, randomBytes } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from '@playwright/test';

test.skip(
  process.env.DMS_CDE_E2E !== '1',
  'Run npm run test:cde against a disposable stack with an administrator test account.',
);

async function payload(response: APIResponse): Promise<any> {
  const data = await response.json();
  expect(
    response.ok(),
    `${response.url()} returned ${response.status()}: ${data.errorCode ?? ''} ${data.detail ?? ''}`,
  ).toBe(true);
  return data.data ?? data;
}

test('construction project: participants, permissions, independent review, controlled release and accepted handover', async ({
  browser,
  playwright,
}) => {
  const apiURL = process.env.DMS_API_URL ?? 'http://localhost:3000';
  const webURL = process.env.DMS_PLAYWRIGHT_URL ?? 'http://localhost:5180';
  const clients: APIRequestContext[] = [];
  const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
  async function login(
    email: string,
    password: string,
  ): Promise<{ api: APIRequestContext; page: Page; id: string }> {
    const context = await browser.newContext();
    contexts.push(context);
    await context.addInitScript(() => {
      if (!localStorage.getItem('dms_locale')) localStorage.setItem('dms_locale', 'en');
    });
    const page = await context.newPage();
    await page.goto(webURL);
    await page.getByRole('button', { name: /^sign in$|đăng nhập/i }).click();
    await page.locator('input[name="username"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    const request = page.waitForRequest(
      (r) => r.url().startsWith(apiURL) && r.url().includes('/auth/me'),
    );
    await page.getByRole('button', { name: /^sign in$|đăng nhập/i }).click();
    const token = (await request).headers().authorization;
    await expect(page.getByRole('button', { name: 'User menu' })).toBeVisible({ timeout: 30_000 });
    const api = await playwright.request.newContext({
      baseURL: apiURL,
      extraHTTPHeaders: { Authorization: token },
    });
    clients.push(api);
    const profile = await payload(await api.get('/auth/me'));
    return { api, page, id: profile.id };
  }
  try {
    const owner = await login(
      process.env.DMS_E2E_EMAIL ?? 'smoke@example.test',
      process.env.DMS_E2E_PASSWORD ?? 'admin',
    );
    const suffix = `${Date.now()}-${randomBytes(3).toString('hex')}`;
    const password = randomBytes(20).toString('hex');
    const actors: Record<string, Awaited<ReturnType<typeof login>>> = { owner };
    for (const role of ['editor', 'manager', 'viewer']) {
      const email = `cde-${role}-${suffix}@example.test`;
      await payload(
        await owner.api.post('/users/admin', {
          data: { email, name: `CDE ${role}`, password, temporaryPassword: false },
        }),
      );
      actors[role] = await login(email, password);
    }
    const personalId = new URL(owner.page.url()).searchParams.get('workspace');
    expect(personalId).toBeTruthy();
    const catalog = await payload(await owner.api.get('/presets', { params: { status: 'PUBLISHED' } }));
    for (const locale of ['vi-VN', 'en', 'ru', 'zh-CN']) {
      await owner.page.evaluate((value) => localStorage.setItem('dms_locale', value), locale);
      await owner.page.goto(`${webURL}/?workspace=${personalId}&view=workspaces`);
      await owner.page.getByRole('button', { name: 'Tạo Workspace mới' }).first().click();
      for (const key of ['iso_19650_cde', 'vn_construction_qd258']) {
        const definition = catalog.items.find((row: { key: string; semver: string }) => row.key === key && row.semver === '2.1.0');
        expect(definition?.schema.i18n?.entries?.name?.translations[locale]).toBeTruthy();
        const card = owner.page.getByTestId(`preset-card-${key}`);
        await expect(card).toContainText(definition.schema.i18n.entries.name.translations[locale]);
        await expect(card).toContainText(definition.schema.i18n.entries.description.translations[locale]);
      }
      await owner.page.getByRole('dialog').locator('header button').click();
    }
    await owner.page.evaluate(() => localStorage.setItem('dms_locale', 'en'));
    await owner.page.goto(`${webURL}/?workspace=${personalId}&view=workspaces`);
    await owner.page.getByRole('button', { name: 'Tạo Workspace mới' }).first().click();
    const wizard = owner.page.getByRole('dialog');
    await wizard.getByLabel('Workspace name', { exact: true }).fill(`CDE acceptance ${suffix}`);
    const quotaInput = wizard.getByLabel('Workspace quota (GB)', { exact: true });
    await expect(quotaInput).toBeEnabled();
    await quotaInput.fill('0.01');
    const preset = wizard.getByTestId('preset-card-vn_construction_qd258');
    await expect(preset).toContainText('v2.1.0');
    await preset.click();
    const created = owner.page.waitForResponse(
      (r) => r.url() === `${apiURL}/workspaces` && r.request().method() === 'POST',
    );
    const bound = owner.page.waitForResponse(
      (r) => r.url().endsWith('/preset-binding') && r.request().method() === 'POST',
    );
    await wizard.getByTestId('preset-apply').click();
    const workspaceResponse = await created;
    expect(workspaceResponse.ok()).toBe(true);
    const workspaceBody = await workspaceResponse.json();
    expect(Number((workspaceBody.data ?? workspaceBody).quotaLimitBytes)).toBe(
      Math.round(0.01 * 1024 ** 3),
    );
    const id = (workspaceBody.data ?? workspaceBody).id;
    expect((await bound).ok()).toBe(true);
    await expect(wizard).toHaveCount(0);
    for (const role of ['editor', 'manager', 'viewer']) {
      await payload(
        await owner.api.post(`/workspaces/${id}/members`, {
          data: { email: `cde-${role}-${suffix}@example.test`, role },
        }),
      );
    }
    const base = `/workspaces/${id}/information-management`;
    expect(
      (
        await actors.viewer.api.post(`${base}/directory/organizations`, {
          data: { code: 'NO', name: 'Forbidden', projectRole: 'Other' },
        })
      ).status(),
    ).toBe(403);
    await owner.page.evaluate(() => localStorage.setItem('dms_locale', 'vi-VN'));
    await owner.page.goto(`${webURL}/?workspace=${id}&view=information-management`);
    const directory = owner.page.getByTestId('project-directory');
    await expect(directory).toBeVisible();
    await directory.getByRole('button', { name: 'Thêm tổ chức', exact: true }).click();
    let form = owner.page.getByRole('dialog');
    await form.getByLabel('Trách nhiệm quản lý thông tin').selectOption('LEAD_APPOINTED_PARTY');
    await form.getByLabel('Mã tổ chức (chữ, số, gạch nối)').fill('tvtk');
    await form.getByLabel('Tên tổ chức', { exact: true }).fill('Tư vấn thiết kế dự án');
    await form
      .getByLabel('Vai trò trong dự án (chủ đầu tư, tư vấn, nhà thầu...)')
      .fill('Tư vấn thiết kế');
    const organizationCreated = owner.page.waitForResponse(
      (r) => r.url().endsWith('/directory/organizations') && r.request().method() === 'POST',
    );
    await form.getByRole('button', { name: 'Lưu', exact: true }).click();
    const organizationResponse = await organizationCreated;
    expect(organizationResponse.ok()).toBe(true);
    const organizationBody = await organizationResponse.json();
    const organizationId = (organizationBody.data ?? organizationBody).id;
    expect(
      (
        await owner.api.patch(`${base}/directory/organizations/${organizationId}`, {
          data: { name: null },
        })
      ).status(),
    ).toBe(400);
    await expect(
      directory.getByText('TVTK · Tư vấn thiết kế dự án', { exact: true }),
    ).toBeVisible();
    await directory.getByRole('button', { name: 'Thêm nhóm bộ môn', exact: true }).click();
    form = owner.page.getByRole('dialog');
    await form.getByLabel('Mã nhóm (dùng trong task_team và kế hoạch giao nộp)').fill('ARC');
    await form.getByLabel('Tên nhóm', { exact: true }).fill('Nhóm kiến trúc');
    await form.getByLabel('Bộ môn', { exact: true }).fill('Kiến trúc');
    const teamCreated = owner.page.waitForResponse(
      (r) => r.url().endsWith('/directory/teams') && r.request().method() === 'POST',
    );
    await form.getByRole('button', { name: 'Lưu', exact: true }).click();
    expect((await teamCreated).ok()).toBe(true);
    await directory.getByRole('button', { name: 'Phân công thành viên ARC', exact: true }).click();
    await directory.getByLabel('CDE editor · editor', { exact: true }).check();
    await directory.getByLabel('CDE manager · manager', { exact: true }).check();
    const rosterSaved = owner.page.waitForResponse(
      (r) =>
        r.url().includes('/directory/teams/') &&
        r.url().endsWith('/members') &&
        r.request().method() === 'PUT',
    );
    await directory.getByRole('button', { name: 'Lưu phân công', exact: true }).click();
    expect((await rosterSaved).ok()).toBe(true);
    await expect(directory.getByText('CDE editor · editor', { exact: true })).toBeVisible();
    const clientOrg = await payload(await owner.api.post(`${base}/directory/organizations`, { data: {
      code: 'CDT', name: 'Chủ đầu tư dự án', projectRole: 'Client', informationRole: 'APPOINTING_PARTY',
    } }));
    const clientTeam = await payload(await owner.api.post(`${base}/directory/teams`, { data: {
      organizationId: clientOrg.id, code: 'CDT', name: 'Nhóm chủ đầu tư', discipline: 'Client',
    } }));
    await payload(await owner.api.put(`${base}/directory/teams/${clientTeam.id}/members`, { data: { userIds: [owner.id] } }));
    const requirement = await payload(
      await owner.api.post(`${base}/requirements`, {
        data: {
          code: 'EIR-01',
          title: 'Hồ sơ thiết kế kiến trúc',
          kind: 'EIR',
          criteria: [
            {
              key: 'checked',
              description: 'Hồ sơ đã kiểm tra độc lập và đúng phiên bản',
              required: true,
            },
          ],
        },
      }),
    );
    let deliverable = await payload(
      await owner.api.post(`${base}/deliverables`, {
        data: {
          code: 'ARC-001',
          title: 'Bản vẽ kiến trúc',
          taskTeam: 'ARC',
          contractPackage: 'PKG-01',
          requirementId: requirement.id,
          responsibleUserId: actors.editor.id,
          milestone: 'Thiết kế',
          plannedAt: '2027-06-01T00:00:00Z',
          dependencyIds: [],
        },
      }),
    );

    const folders = await payload(await owner.api.get(`/workspaces/${id}/folders`));
    const root = folders.find((folder: { parentId: string | null }) => !folder.parentId);
    const document = await PDFDocument.create();
    document.addPage().drawText('Haven CE CDE acceptance - Architectural drawing');
    const bytes = Buffer.from(await document.save());
    const body = {
      workspaceId: id,
      folderId: root.id,
      fileName: 'DEMO-ARC-ZZ-00-DR-A-0001.pdf',
      mimeType: 'application/pdf',
      sizeBytes: bytes.length,
    };
    expect((await actors.viewer.api.post('/files/upload/url', { data: body })).status()).toBe(403);
    const grant = await payload(await actors.editor.api.post('/files/upload/url', { data: body }));
    const uploader = await playwright.request.newContext();
    clients.push(uploader);
    expect(
      (
        await uploader.put(grant.uploadUrl, {
          headers: { ...grant.uploadHeaders, 'Content-Type': body.mimeType },
          data: bytes,
        })
      ).ok(),
    ).toBe(true);
    const upload = await payload(
      await actors.editor.api.post('/files/upload/complete', {
        data: {
          ...body,
          objectKey: grant.objectKey,
          checksum: createHash('sha256').update(bytes).digest('hex'),
        },
      }),
    );
    const fileId = upload.fileId;
    await expect
      .poll(
        async () => {
          const listing = await payload(
            await owner.api.get(`/files/workspace/${id}/folder/${root.id}`),
          );
          return listing.items.find((file: { id: string }) => file.id === fileId)
            ?.antivirusScanStatus;
        },
        { timeout: 90_000, intervals: [1000, 2000] },
      )
      .toBe('clean');
    const metadata = {
      project_code: 'DEMO',
      originator: 'ARC',
      volume_system: 'ZZ',
      level_location: '00',
      document_type: 'DR',
      discipline: 'A',
      sequence_number: '0001',
      suitability: 'S1',
      revision: 'P01',
      classification: 'ARC',
      classification_system: 'Quy ước dự án',
      title: 'Bản vẽ kiến trúc',
      task_team: 'MISSING',
      contract_package: 'PKG-01',
      hang_muc: 'Nhà điều hành',
      giai_doan: 'Thiết kế',
    };
    await payload(
      await actors.editor.api.put(`/files/${fileId}/metadata`, { data: { values: metadata } }),
    );
    const missingTeam = await actors.editor.api.post(`/files/${fileId}/lifecycle/transition`, {
      data: { fromState: 'wip', toState: 'shared' },
    });
    expect(missingTeam.status()).toBe(400);
    expect((await missingTeam.json()).errorCode).toBe('PROJECT_TEAM_REQUIRED');
    metadata.task_team = 'ARC';
    await payload(
      await actors.editor.api.put(`/files/${fileId}/metadata`, { data: { values: metadata } }),
    );
    await payload(
      await actors.manager.api.post(`/files/${fileId}/comments`, {
        data: { message: 'Kiểm tra chi tiết giao diện kiến trúc trước khi chia sẻ.' },
      }),
    );
    await payload(
      await actors.editor.api.post(`/files/${fileId}/comments`, {
        data: { message: 'Đã đối chiếu yêu cầu thông tin và cập nhật hồ sơ.' },
      }),
    );
    expect((await actors.viewer.api.get(`/files/${fileId}/comments`)).status()).toBe(403);
    expect((await actors.viewer.api.get(`/files/${fileId}/download-url`, { params: { workspaceId: id } })).status()).toBe(403);
    const publicWip = await owner.api.post('/shares/public', { data: { workspaceId: id, resourceType: 'file', resourceId: fileId } });
    expect(publicWip.status()).toBe(403);
    expect((await publicWip.json()).errorCode).toBe('CDE_WIP_RESTRICTED');
    const hidden = await payload(await actors.viewer.api.get(`/files/workspace/${id}/folder/${root.id}`));
    expect(hidden.items.some((item: { id: string }) => item.id === fileId)).toBe(false);
    const comments = await payload(await actors.manager.api.get(`/files/${fileId}/comments`));
    expect(JSON.stringify(comments)).toContain('Đã đối chiếu yêu cầu thông tin');

    const start = await payload(
      await actors.editor.api.post(`/files/${fileId}/approvals/iso_share_approval/start`, {
        data: { expectedFileVersionId: upload.versionId },
      }),
    );
    const approve = async (actor: typeof owner, workflowKey: string) => {
      const inbox = await payload(
        await actor.api.get('/approvals/inbox', { params: { workspaceId: id } }),
      );
      const step = inbox.items.find(
        (row: any) =>
          row.workflow?.resourceId === upload.versionId && row.workflow.workflowKey === workflowKey,
      );
      expect(step?.id, `No ${workflowKey} assignment for actor`).toBeTruthy();
      return payload(
        await actor.api.post(`/approvals/${step.workflowInstanceId}/steps/${step.id}/decide`, {
          data: { decision: 'APPROVED', comment: 'Đã kiểm tra đúng yêu cầu thông tin.' },
        }),
      );
    };
    const inbox = await payload(
      await actors.manager.api.get('/approvals/inbox', { params: { workspaceId: id } }),
    );
    const shareStep = inbox.items.find((row: any) => row.workflow?.id === start.id);
    expect(shareStep?.id).toBeTruthy();
    expect(
      (
        await actors.viewer.api.post(
          `/approvals/${shareStep.workflowInstanceId}/steps/${shareStep.id}/decide`,
          { data: { decision: 'APPROVED' } },
        )
      ).status(),
    ).toBe(403);
    await approve(actors.manager, 'iso_share_approval');
    // An approval of the previous metadata snapshot must not release edited information.
    metadata.title = 'Bản vẽ kiến trúc — hiệu chỉnh sau kiểm tra';
    await payload(
      await actors.editor.api.put(`/files/${fileId}/metadata`, { data: { values: metadata } }),
    );
    const stale = await payload(
      await actors.editor.api.post(`/files/${fileId}/lifecycle/transition`, {
        data: { fromState: 'wip', toState: 'shared' },
      }),
    );
    expect(stale.allowed).toBe(false);
    expect(stale.violations.some((v: { code: string }) => v.code === 'APPROVAL_INCOMPLETE')).toBe(
      true,
    );
    await approve(actors.manager, 'iso_share_approval');
    expect(
      (
        await payload(
          await actors.editor.api.post(`/files/${fileId}/lifecycle/transition`, {
            data: { fromState: 'wip', toState: 'shared' },
          }),
        )
      ).allowed,
    ).toBe(true);

    metadata.suitability = 'A1';
    metadata.revision = 'C01';
    await payload(
      await actors.editor.api.put(`/files/${fileId}/metadata`, { data: { values: metadata } }),
    );
    await payload(
      await actors.editor.api.post(`/files/${fileId}/approvals/iso_publish_approval/start`, {
        data: { expectedFileVersionId: upload.versionId },
      }),
    );
    await approve(actors.manager, 'iso_publish_approval');
    await approve(owner, 'iso_publish_approval');
    expect(
      (
        await payload(
          await owner.api.post(`/files/${fileId}/lifecycle/transition`, {
            data: { fromState: 'shared', toState: 'published' },
          }),
        )
      ).allowed,
    ).toBe(true);
    const deniedEdit = await actors.editor.api.put(`/files/${fileId}/metadata`, {
      data: { values: { ...metadata, title: 'Must be blocked after publication' } },
    });
    expect([400, 403, 409]).toContain(deniedEdit.status());
    const history = await payload(await owner.api.get(`/files/${fileId}/lifecycle/history`));
    const release = history.items.find((row: { toState: string }) => row.toState === 'published');
    expect(release?.fileVersionId).toBe(upload.versionId);
    deliverable = await payload(
      await actors.editor.api.post(`${base}/deliverables/${deliverable.id}/submit`, {
        data: { expectedVersion: deliverable.lockVersion, releaseId: release.id },
      }),
    );
    expect(
      (
        await actors.editor.api.post(`${base}/deliverables/${deliverable.id}/decide`, {
          data: {
            expectedVersion: deliverable.lockVersion,
            decision: 'ACCEPTED',
            comment: 'Self acceptance must be blocked',
            checks: { checked: { passed: true, evidence: 'self' } },
          },
        })
      ).status(),
    ).toBe(403);
    deliverable = await payload(
      await actors.manager.api.post(`${base}/deliverables/${deliverable.id}/decide`, {
        data: {
          expectedVersion: deliverable.lockVersion,
          decision: 'ACCEPTED',
          comment: 'Hồ sơ đạt yêu cầu bàn giao.',
          checks: { checked: { passed: true, evidence: `Published release ${release.id}` } },
        },
      }),
    );
    expect(deliverable.status).toBe('ACCEPTED');
    const handover = await payload(
      await owner.api.post(`${base}/handovers`, {
        data: {
          code: 'BG-001',
          title: 'Bàn giao thiết kế kiến trúc',
          deliverableIds: [deliverable.id],
          recipientIds: [actors.viewer.id],
        },
      }),
    );
    await payload(
      await actors.viewer.api.post(`${base}/handovers/${handover.id}/receipt`, {
        data: {
          manifestHash: handover.manifestHash,
          decision: 'ACCEPTED',
          comment: 'Đã nhận đúng gói hồ sơ.',
        },
      }),
    );
    const archive = await actors.viewer.api.get(`${base}/handovers/${handover.id}/archive`);
    expect(archive.ok()).toBe(true);
    const tar = await archive.body();
    const entries = new Map<string, Buffer>();
    for (let offset = 0; offset + 512 <= tar.length && tar[offset] !== 0;) {
      const name = tar
        .subarray(offset, offset + 100)
        .toString()
        .replace(/\0.*$/, '');
      const size = parseInt(
        tar
          .subarray(offset + 124, offset + 136)
          .toString()
          .replace(/\0.*$/, '')
          .trim(),
        8,
      );
      expect(Number.isFinite(size) && size >= 0 && offset + 512 + size <= tar.length).toBe(true);
      entries.set(name, tar.subarray(offset + 512, offset + 512 + size));
      offset += 512 + Math.ceil(size / 512) * 512;
    }
    expect([...entries.values()].some((value) => value.equals(bytes))).toBe(true);
    await owner.page.goto(`${webURL}/?workspace=${id}&view=information-management`);
    await expect(owner.page.getByTestId('project-directory')).toBeVisible({ timeout: 30_000 });
    await expect(
      owner.page.getByText('TVTK · Tư vấn thiết kế dự án', { exact: true }),
    ).toBeVisible();
    await owner.page.reload();
    await expect(owner.page.getByText('ARC · Nhóm kiến trúc', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await owner.page.screenshot({ path: '../output/cde/project-flow.png', fullPage: true });
  } finally {
    for (const client of clients) await client.dispose();
    for (const context of contexts) await context.close();
  }
});
