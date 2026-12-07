import { expect, type Page } from '@playwright/test';
import type { SupportedLocale } from '../../src/lib/i18n';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const projectId = 'project-cde';
export const projectName = 'Dự án Metro · Gói kết cấu';
const isoPreset = JSON.parse(readFileSync('../docs/presets/iso-19650-cde-v2.0.0.json', 'utf8')).preset;
const modules = ['documents', 'drawings', 'models', 'transmittals', 'rfis', 'logs'].map((key) => ({
  key,
  enabled: true,
}));
const permissions = Object.fromEntries(
  [
    'view',
    'upload',
    'create_folder',
    'download_file',
    'edit_file',
    'share_file',
    'delete_file',
    'manage_members',
    'view_audit_log',
    'comment',
    'create_issue',
    'manage_tasks',
  ].map((key) => ['can_' + key, true]),
);
const root = {
  id: 'root-project',
  workspaceId: projectId,
  parentId: null,
  name: 'root',
  path: '/root',
};
const discipline = {
  id: 'structure',
  workspaceId: projectId,
  parentId: root.id,
  name: 'Kết cấu',
  path: '/root/Kết cấu',
};
const detail = {
  id: 'foundations',
  workspaceId: projectId,
  parentId: discipline.id,
  name: 'Móng',
  path: '/root/Kết cấu/Móng',
};
const personalRoot = {
  id: 'root-personal',
  workspaceId: 'personal',
  parentId: null,
  name: 'root',
  path: '/root',
};
const workspaces = [
  {
    id: 'personal',
    name: 'Personal',
    type: 'personal',
    permissions,
    storageUsedBytes: '0',
    storageQuotaBytes: '10737418240',
  },
  {
    id: projectId,
    name: projectName,
    type: 'project',
    solutionProfileKey: 'construction_cde',
    currentUserRole: 'owner',
    createdBy: 'actor',
    permissions,
    storageUsedBytes: '0',
    storageQuotaBytes: '10737418240',
    color: '#0f6cbd',
    preset: { key: 'iso_19650_cde', name: 'ISO 19650 CDE', uiModules: modules },
  },
];
const keys = [
  'files',
  'sharing',
  'search',
  'metadata',
  'workflow',
  'approval',
  'review',
  'transmittal',
  'tasks',
  'issues',
  'handover',
];

export async function setupCdeSession(
  page: Page,
  options: {
    locale?: SupportedLocale;
    session?: boolean;
    thirdPartyCookies?: boolean;
    profileStatus?: number;
    businessEnabled?: boolean;
  } = {},
) {
  const state = {
    ssoChecks: 0, profileStatus: options.profileStatus ?? 200, tokenExchanges: 0,
    solutionProfile: options.businessEnabled === false ? 'simple_drive' : 'construction_cde',
    businessEnabled: options.businessEnabled !== false,
    writes: [] as Array<{ path: string; body: Record<string, unknown> }>,
  };
  const workspaceRows = workspaces.map((workspace) => workspace.id === projectId ? { ...workspace, solutionProfileKey: state.solutionProfile } : { ...workspace });
  const codes = new Map<string, { nonce: string | null; challenge: string | null }>();
  await page.addInitScript((locale) => {
    window.localStorage.setItem('dms_locale', locale);
  }, options.locale ?? 'vi-VN');
  await page.route('http://localhost:8080/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = {
      'Access-Control-Allow-Origin': request.headers().origin ?? 'http://localhost:5180',
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': '*',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (url.pathname.includes('/3p-cookies/'))
      return route.fulfill({
        contentType: 'text/html',
        body: `<script>parent.postMessage('${options.thirdPartyCookies === false ? 'unsupported' : 'supported'}', '*')</script>`,
      });
    if (url.pathname.endsWith('/auth')) {
      state.ssoChecks++;
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      const destination = new URL(url.searchParams.get('redirect_uri')!);
      const callback = new URLSearchParams({ state: url.searchParams.get('state')! });
      if (options.session === false) callback.set('error', 'login_required');
      else {
        const code = 'code-' + state.ssoChecks;
        codes.set(code, {
          nonce: url.searchParams.get('nonce'),
          challenge: url.searchParams.get('code_challenge'),
        });
        callback.set('code', code);
      }
      destination.hash = callback.toString();
      return route.fulfill({ status: 302, headers: { location: destination.href } });
    }
    if (url.pathname.endsWith('/token')) {
      const params = new URLSearchParams(request.postData() ?? '');
      const code = codes.get(params.get('code') ?? '');
      expect(code).toBeTruthy();
      expect(
        createHash('sha256')
          .update(params.get('code_verifier') ?? '')
          .digest('base64url'),
      ).toBe(code!.challenge);
      state.tokenExchanges++;
      const now = Math.floor(Date.now() / 1000);
      const claims = {
        sub: 'actor',
        iss: 'http://localhost:8080/realms/dms',
        aud: 'dms-web',
        nonce: code!.nonce,
        iat: now,
        exp: now + 3600,
        session_state: 'session',
      };
      const jwt = [
        Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url'),
        Buffer.from(JSON.stringify(claims)).toString('base64url'),
        'fixture',
      ].join('.');
      return route.fulfill({
        headers,
        json: {
          access_token: jwt,
          id_token: jwt,
          refresh_token: jwt,
          token_type: 'Bearer',
          expires_in: 3600,
        },
      });
    }
    return route.fulfill({ status: 404, headers });
  });
  await page.route('http://localhost:3000/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': '*',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path === '/auth/me') {
      expect(request.headers().authorization).toContain('Bearer ');
      if (state.profileStatus !== 200)
        return route.fulfill({
          status: state.profileStatus,
          headers,
          json: { message: 'Session profile unavailable.' },
        });
      return route.fulfill({
        headers,
        json: {
          id: 'actor',
          name: 'Nguyễn Văn Nam',
          email: 'owner@example.test',
          roles: [],
          preferences: { locale: options.locale ?? 'vi-VN' },
        },
      });
    }
    let data: unknown = [];
    if (request.method() === 'PATCH' || request.method() === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown>;
      state.writes.push({ path, body });
      if (path.endsWith('/solution-profile') || (path.endsWith('/preset-binding') && body.solutionProfile)) {
        state.solutionProfile = String(body.solutionProfile);
        state.businessEnabled = state.solutionProfile === 'construction_cde';
        const workspace = workspaceRows.find((row) => row.id === projectId)!;
        workspace.solutionProfileKey = state.solutionProfile;
      }
      if (path.endsWith('/preset-binding')) data = { id: 'binding-applied' };
    }
    else if (path === '/workspaces/mine') data = workspaceRows;
    else if (path.endsWith('/capabilities'))
      data = {
        workspaceId: path.split('/')[2],
        solutionProfile: state.solutionProfile,
        rollout: { enabled: true, scope: 'global' },
        capabilities: keys.map((key) => ({
          key,
          name: key,
          enabled: true,
          mode:
            !state.businessEnabled && !['files', 'sharing', 'search'].includes(key)
              ? 'DISABLED'
              : 'ACTIVE',
          source: 'PROFILE',
          configuration: {},
        })),
      };
    else if (path.endsWith('/preset'))
      data = {
        bindingId: 'binding',
        presetKey: 'iso_19650_cde',
        presetSemver: '2.0.0',
        i18n: isoPreset.schema.i18n,
        informationManagement: {
          enabled: true,
          revision: 2,
          deliveryPlanning: true,
          handover: true,
        },
        uiModules: modules,
        lifecycleStates: isoPreset.schema.lifecycleStates.states,
        lifecycleTransitions: isoPreset.schema.lifecycleStates.transitions,
        metadataSchema: [],
        validationRules: [],
        approvalWorkflows: isoPreset.schema.approvalWorkflows,
        source: 'BOUND',
      };
    else if (path.endsWith('/path')) data = [root, discipline, detail];
    else if (path.endsWith('/folders'))
      data = path.includes('/personal/')
        ? [personalRoot]
        : url.searchParams.get('parentId') === root.id
          ? [discipline]
          : url.searchParams.get('parentId') === discipline.id
            ? [detail]
            : url.searchParams.get('parentId')
              ? []
              : [root];
    else if (path.includes('/files/workspace/')) data = { items: [], total: 0 };
    else if (path.endsWith('/members'))
      data = [{ id: 'member', userId: 'actor', name: 'Nguyễn Văn Nam', role: 'owner' }];
    else if (path.endsWith('/information-management'))
      data = {
        actorId: 'actor',
        permissions: { plan: true, requirements: true, approve: true, share: true, edit: true },
        requirements: [],
        deliverables: [],
        packages: [],
        releases: [],
        dashboard: { total: 0, accepted: 0, submitted: 0, overdue: 0, taskTeams: [] },
      };
    else if (path === '/storage-pools/mine') data = { usedBytes: '0', quotaBytes: '10737418240' };
    else if (path.includes('/notifications')) data = [];
    else if (path === '/presets') {
      data = { items: [{ ...isoPreset, id: 'iso-preset', status: 'PUBLISHED', isSystem: true }] };
    }
    else if (path === '/solution-profiles') data = [
      { key: 'simple_drive', name: 'Simple Drive' },
      { key: 'construction_cde', name: 'Construction / CDE' },
    ];
    else if (path.startsWith('/workspaces/') && path.split('/').length === 3)
      data = workspaceRows.find((workspace) => workspace.id === path.split('/')[2]);
    return route.fulfill({ headers, json: data });
  });
  return state;
}
