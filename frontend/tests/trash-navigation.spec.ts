import { expect, test, type Page } from '@playwright/test';

async function setup(page: Page, canEdit = true) {
  const calls: string[] = [];
  await page.addInitScript(() => localStorage.setItem('dms_locale', 'en'));
  await page.route('**/src/lib/auth.tsx*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
    const profile = { id: 'test-user', name: 'Test User', email: 'test@example.test', roles: [], preferences: {language:'en'} };
    const state = {ready:true, authenticated:true, authError:false, profile, token:null, login:async()=>{}, logout:async()=>{}, updatePreferences:async()=>{}};
    export const useAuth = () => state;
    export const AuthProvider = ({children}) => children;
  `,
    }),
  );
  await page.route('http://localhost:3000/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    calls.push(`${req.method()} ${path}`);
    const permissions = {
      can_view: true,
      can_upload: canEdit,
      can_edit_file: canEdit,
      can_manage_members: canEdit,
      can_download_file: true,
    };
    const workspaces = [
      { id: 'personal-one', name: 'Personal', type: 'personal', permissions },
      { id: 'project-one', name: 'Project Alpha', type: 'project', permissions },
    ];
    let data: unknown = [];
    if (path === '/workspaces/mine' || path === '/workspaces') data = workspaces;
    else if (path.endsWith('/preset'))
      data = {
        uiModules: [{ key: 'documents', enabled: true }],
        metadataSchema: [],
        lifecycleStates: [],
        lifecycleTransitions: [],
        approvalWorkflows: [],
        validationRules: [],
        source: 'DEFAULT_EMPTY',
      };
    else if (path.endsWith('/capabilities'))
      data = { capabilities: {}, rollout: { enabled: false, scope: 'disabled' } };
    else if (path.endsWith('/folders'))
      data = [
        {
          id: `${path.split('/')[2]}-root`,
          workspaceId: path.split('/')[2],
          name: 'Root',
          parentId: null,
        },
      ];
    else if (path.endsWith('/folders/trash')) data = { items: [] };
    else if (path.endsWith('/trash'))
      data = {
        items: [
          {
            id: 'trashed-file',
            workspaceId: path.split('/')[3],
            name: `${path.includes('project-one') ? 'project' : 'personal'}-deleted.txt`,
            mimeType: 'text/plain',
            extension: 'txt',
            sizeBytes: '12',
            updatedAt: '2026-10-03T00:00:00Z',
            deletedAt: '2026-10-03T00:00:00Z',
            antivirusScanStatus: 'clean',
          },
        ],
      };
    else if (path.includes('/files/workspace/')) data = { items: [], total: 0 };
    else if (path === '/storage-pools/mine') data = { usedBytes: '0', quotaBytes: '1073741824' };
    else if (path.startsWith('/workspaces/'))
      data = workspaces.find((ws) => path === `/workspaces/${ws.id}`) ?? [];
    await route.fulfill({
      json: { data },
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': '*',
      },
    });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Trash', exact: true })).toBeVisible();
  return calls;
}

test('personal trash requests the personal workspace', async ({ page }) => {
  const calls = await setup(page);
  await page.getByRole('button', { name: 'Trash', exact: true }).click();
  await expect(page.getByText('personal-deleted.txt', { exact: true }).first()).toBeVisible();
  expect(calls).toContain('GET /files/workspace/personal-one/trash');
  expect(calls).toContain('GET /workspaces/personal-one/folders/trash');
});

test('workspace trash remains in the selected workspace', async ({ page }) => {
  const calls = await setup(page);
  await page.getByRole('button', { name: 'Workspaces', exact: true }).click();
  await page.getByRole('button', { name: /Mở dự án/i }).click();
  await page.getByRole('button', { name: 'Trash', exact: true }).click();
  await expect(page.getByText('project-deleted.txt', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('personal-deleted.txt', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Trash', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(calls).toContain('GET /files/workspace/project-one/trash');
  expect(calls).toContain('GET /workspaces/project-one/folders/trash');
  expect(calls).not.toContain('GET /files/workspace/personal-one/trash');
});

test('workspace viewer sees trash with sidebar collapsed', async ({ page }) => {
  const calls = await setup(page, false);
  await page.getByRole('button', { name: 'Workspaces', exact: true }).click();
  await page.getByRole('button', { name: /Mở dự án/i }).click();
  await page.getByRole('button', { name: 'Collapse', exact: true }).click();
  await page.getByRole('button', { name: 'Trash', exact: true }).click();
  await expect(page.getByText('project-deleted.txt', { exact: true }).first()).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Permanently delete eligible files', exact: true }),
  ).toHaveCount(0);
  expect(calls).not.toContain('GET /files/workspace/personal-one/trash');
});
