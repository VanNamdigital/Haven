import { describe, expect, it } from '@jest/globals';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { DataSource } from 'typeorm';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';
import { Permission, REQUIRED_PERMISSIONS_KEY } from '@common/decorators/permissions.decorator';
import { REQUIRED_CAPABILITIES_KEY } from '@common/decorators/capability.decorator';
import { AuditService } from '@modules/audit/audit.service';
import { CapabilitiesService } from '@modules/capabilities/capabilities.service';
import { CapabilityRolloutService } from '@modules/capabilities/capability-rollout.service';
import { CapabilityWorkspaceResolver } from '@modules/capabilities/capability-workspace-resolver.service';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { CapabilityGuard } from './capability.guard';
import { PermissionsGuard } from './permissions.guard';

type CapabilityMode = 'ACTIVE' | 'READ_ONLY' | 'DISABLED';

function contextFor(method: 'GET' | 'POST'): ExecutionContext {
  const request = {
    method,
    originalUrl: '/workspaces/workspace-1/workflow?access_token=secret-value',
    url: '/workspaces/workspace-1/workflow?access_token=secret-value',
    path: '/workspaces/workspace-1/workflow',
    params: { workspaceId: 'workspace-1' },
    body: {},
    query: {},
    ip: '127.0.0.1',
    headers: { 'user-agent': 'matrix-test' },
    user: { id: 'user-1' },
  };
  return {
    getHandler() {
      return undefined;
    },
    getClass() {
      return undefined;
    },
    switchToHttp() {
      return { getRequest: () => request };
    },
  } as unknown as ExecutionContext;
}

function permissionReflector(): Reflector {
  return {
    getAllAndOverride(key: string) {
      if (key === IS_PUBLIC_KEY) return false;
      if (key === REQUIRED_PERMISSIONS_KEY) return [Permission.VIEW];
      return undefined;
    },
  } as unknown as Reflector;
}

function capabilityReflector(): Reflector {
  return {
    getAllAndOverride(key: string) {
      if (key === IS_PUBLIC_KEY) return false;
      if (key === REQUIRED_CAPABILITIES_KEY) return ['workflow'];
      return undefined;
    },
  } as unknown as Reflector;
}

function guardsFor(
  permissionAllowed: boolean,
  capabilityMode: CapabilityMode,
  rolloutEnabled = true,
): { permissions: PermissionsGuard; capability: CapabilityGuard; auditEntries: Array<Record<string, unknown>> } {
  const auditEntries: Array<Record<string, unknown>> = [];
  const audit = {
    async log(entry: Record<string, unknown>) {
      auditEntries.push(entry);
    },
  } as unknown as AuditService;
  const permissions = new PermissionsGuard(
    permissionReflector(),
    {
      async hasEffectivePermissions() {
        return permissionAllowed;
      },
    } as unknown as WorkspaceAccessService,
    audit,
    {} as DataSource,
  );
  const capability = new CapabilityGuard(
    capabilityReflector(),
    {
      async resolve() {
        return 'workspace-1';
      },
    } as unknown as CapabilityWorkspaceResolver,
    {
      async getEffectiveCapabilityMode() {
        return capabilityMode;
      },
    } as unknown as CapabilitiesService,
    {
      isEnabledForWorkspace() {
        return rolloutEnabled;
      },
    } as unknown as CapabilityRolloutService,
    audit,
  );
  return { permissions, capability, auditEntries };
}

const ACCESS_MATRIX: ReadonlyArray<[
  method: 'GET' | 'POST',
  mode: CapabilityMode,
  permissionAllowed: boolean,
  allowed: boolean,
]> = [
  ['GET', 'ACTIVE', true, true],
  ['GET', 'ACTIVE', false, false],
  ['GET', 'READ_ONLY', true, true],
  ['GET', 'READ_ONLY', false, false],
  ['GET', 'DISABLED', true, false],
  ['GET', 'DISABLED', false, false],
  ['POST', 'ACTIVE', true, true],
  ['POST', 'ACTIVE', false, false],
  ['POST', 'READ_ONLY', true, false],
  ['POST', 'READ_ONLY', false, false],
  ['POST', 'DISABLED', true, false],
  ['POST', 'DISABLED', false, false],
];

describe('Capability and Permission authorization matrix', () => {
  it.each(ACCESS_MATRIX)(
    '%s requires Permission and respects %s capability when permission is %s',
    async (method, mode, permissionAllowed, allowed) => {
      const { permissions, capability, auditEntries } = guardsFor(permissionAllowed, mode);
      const context = contextFor(method);

      if (!permissionAllowed) {
        await expect(permissions.canActivate(context)).rejects.toMatchObject({
          response: expect.objectContaining({ errorCode: 'PERMISSION_DENIED' }),
        });
        expect(JSON.stringify(auditEntries)).not.toContain('secret-value');
        return;
      }

      await expect(permissions.canActivate(context)).resolves.toBe(true);
      if (allowed) {
        await expect(capability.canActivate(context)).resolves.toBe(true);
        return;
      }

      await expect(capability.canActivate(context)).rejects.toMatchObject({
        response: expect.objectContaining({
          errorCode: mode === 'READ_ONLY' ? 'CAPABILITY_READ_ONLY' : 'CAPABILITY_DISABLED',
        }),
      });
    },
  );

  it('keeps legacy authorization intact outside the explicit rollout', async () => {
    const { permissions, capability } = guardsFor(true, 'DISABLED', false);
    const context = contextFor('POST');

    await expect(permissions.canActivate(context)).resolves.toBe(true);
    await expect(capability.canActivate(context)).resolves.toBe(true);
  });
});
