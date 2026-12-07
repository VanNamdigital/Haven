import { describe, expect, it } from '@jest/globals';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { DataSource } from 'typeorm';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';
import { Permission, REQUIRED_PERMISSIONS_KEY } from '@common/decorators/permissions.decorator';
import { AuditService } from '@modules/audit/audit.service';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { PermissionsGuard } from './permissions.guard';

function contextFor(roles: string[] | undefined): ExecutionContext {
  const request = {
    method: 'GET',
    originalUrl: '/admin/users?access_token=secret-value',
    url: '/admin/users?access_token=secret-value',
    path: '/admin/users',
    params: {},
    body: {},
    query: {},
    ip: '127.0.0.1',
    headers: { 'user-agent': 'permissions-guard-test' },
    user: { id: 'user-1', roles },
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

function reflectorFor(requiredPermissions: Permission[]): Reflector {
  return {
    getAllAndOverride(key: string) {
      if (key === IS_PUBLIC_KEY) return false;
      if (key === REQUIRED_PERMISSIONS_KEY) return requiredPermissions;
      return undefined;
    },
  } as unknown as Reflector;
}

function guardFor(requiredPermissions: Permission[]) {
  const auditEntries: Array<Record<string, unknown>> = [];
  let permissionChecks = 0;
  const guard = new PermissionsGuard(
    reflectorFor(requiredPermissions),
    {
      async hasEffectivePermissions() {
        permissionChecks += 1;
        return true;
      },
    } as unknown as WorkspaceAccessService,
    {
      async log(entry: Record<string, unknown>) {
        auditEntries.push(entry);
      },
    } as unknown as AuditService,
    {} as DataSource,
  );

  return {
    guard,
    auditEntries,
    getPermissionChecks: () => permissionChecks,
  };
}

describe('PermissionsGuard global admin access', () => {
  it('allows a super admin to use global ADMIN_MANAGE endpoints without workspace context', async () => {
    const { guard, auditEntries, getPermissionChecks } = guardFor([Permission.ADMIN_MANAGE]);

    await expect(guard.canActivate(contextFor(['super_admin']))).resolves.toBe(true);

    expect(getPermissionChecks()).toBe(0);
    expect(auditEntries).toEqual([]);
  });

  it('does not let a workspace admin bypass missing workspace context', async () => {
    const { guard, auditEntries } = guardFor([Permission.ADMIN_MANAGE]);

    await expect(guard.canActivate(contextFor(['workspace_admin']))).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'WORKSPACE_CONTEXT_REQUIRED' }),
    });

    expect(JSON.stringify(auditEntries)).not.toContain('secret-value');
  });

  it('does not bypass workspace checks for mixed permission requirements', async () => {
    const { guard } = guardFor([Permission.ADMIN_MANAGE, Permission.VIEW]);

    await expect(guard.canActivate(contextFor(['super_admin']))).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'WORKSPACE_CONTEXT_REQUIRED' }),
    });
  });
});
