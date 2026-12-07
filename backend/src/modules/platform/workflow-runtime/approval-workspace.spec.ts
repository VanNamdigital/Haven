import { describe, expect, it } from '@jest/globals';
import type { ExecutionContext } from '@nestjs/common';
import { ApprovalWorkspaceLookup } from './approval-workspace.lookup';
import { CapabilityResourceWorkspaceRegistry } from '@common/resource-workspace/resource-workspace.registry';
import { PermissionsGuard } from '@common/guards/permissions.guard';
import { Permission, REQUIRED_PERMISSIONS_KEY } from '@common/decorators/permissions.decorator';

describe('approval HTTP authorization context', () => {
  it('registers approval resources independently from the legacy workflow engine', async () => {
    const registry = new CapabilityResourceWorkspaceRegistry();
    const lookup = new ApprovalWorkspaceLookup(
      {
        findOne: async ({ where }: { where: { id: string } }) =>
          where.id === 'approval' ? { workspaceId: 'workspace' } : null,
      } as never,
      registry,
    );
    lookup.onModuleInit();
    await expect(registry.resolve('approval-instance', 'approval')).resolves.toBe('workspace');
    await expect(registry.resolve('workflow-instance', 'approval')).resolves.toBeNull();
  });
  it.each([undefined, 'workspace'])(
    'resolves decision workspace with explicit context %p',
    async (workspaceId) => {
      const checks: unknown[] = [];
      const guard = new PermissionsGuard(
        {
          getAllAndOverride: (key: string) =>
            key === REQUIRED_PERMISSIONS_KEY ? [Permission.APPROVE] : false,
        } as never,
        {
          getWorkspaceIdForApprovalInstance: async () => 'workspace',
          hasEffectivePermissions: async (...args: unknown[]) => {
            checks.push(args);
            return true;
          },
        } as never,
        { log: async () => undefined } as never,
        {} as never,
      );
      const request = {
        params: { instanceId: 'approval' },
        query: { workspaceId },
        body: {},
        originalUrl: '/approvals/approval/steps/step/decide',
        user: { id: 'reviewer' },
      };
      const context = {
        getHandler: () => undefined,
        getClass: () => undefined,
        switchToHttp: () => ({ getRequest: () => request }),
      } as unknown as ExecutionContext;
      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(checks).toEqual([['reviewer', 'workspace', [Permission.APPROVE], undefined]]);
    },
  );
  it('rejects a forged workspace on approval decisions', async () => {
    const guard = new PermissionsGuard(
      {
        getAllAndOverride: (key: string) =>
          key === REQUIRED_PERMISSIONS_KEY ? [Permission.APPROVE] : false,
      } as never,
      { getWorkspaceIdForApprovalInstance: async () => 'workspace' } as never,
      {} as never,
      {} as never,
    );
    const request = {
      params: { instanceId: 'approval', workspaceId: 'other' },
      query: {},
      body: {},
      originalUrl: '/approvals/approval/steps/step/decide',
      user: { id: 'reviewer' },
    };
    const context = {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    await expect(guard.canActivate(context)).rejects.toThrow('does not match');
  });
});
