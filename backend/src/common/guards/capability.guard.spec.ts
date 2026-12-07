import { describe, expect, it } from '@jest/globals';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';
import { REQUIRED_CAPABILITIES_KEY } from '@common/decorators/capability.decorator';
import { AuditService } from '@modules/audit/audit.service';
import { CapabilitiesService } from '@modules/capabilities/capabilities.service';
import { CapabilityWorkspaceResolver } from '@modules/capabilities/capability-workspace-resolver.service';
import { CapabilityRolloutService } from '@modules/capabilities/capability-rollout.service';
import { CapabilityGuard } from './capability.guard';

describe('CapabilityGuard', () => {
  it('audits denial with canonical route context and excludes query values', async () => {
    const auditEntries: Array<Record<string, unknown>> = [];
    const guard = new CapabilityGuard(
      {
        getAllAndOverride(key: string) {
          if (key === IS_PUBLIC_KEY) return false;
          if (key === REQUIRED_CAPABILITIES_KEY) return ['workflow'];
          return undefined;
        },
      } as unknown as Reflector,
      {
        async resolve() {
          return 'workspace-1';
        },
      } as unknown as CapabilityWorkspaceResolver,
      {
        async getEffectiveCapabilityMode() {
          return 'DISABLED';
        },
      } as unknown as CapabilitiesService,
      {
        isEnabledForWorkspace() {
          return true;
        },
      } as unknown as CapabilityRolloutService,
      {
        async log(entry: Record<string, unknown>) {
          auditEntries.push(entry);
        },
      } as unknown as AuditService,
    );
    const context = {
      getHandler() {
        return undefined;
      },
      getClass() {
        return undefined;
      },
      switchToHttp() {
        return {
          getRequest() {
            return {
              method: 'POST',
              originalUrl: '/files/file-1/workflows/start?access_token=secret-value',
              url: '/files/file-1/workflows/start?access_token=secret-value',
              path: '/files/file-1/workflows/start',
              ip: '127.0.0.1',
              headers: { 'user-agent': 'test-agent' },
              user: { id: 'user-1' },
            };
          },
        };
      },
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(context)).rejects.toThrow('workflow capability is disabled');

    expect(auditEntries).toEqual([
      expect.objectContaining({
        workspaceId: 'workspace-1',
        userId: 'user-1',
        action: 'capability.denied',
        resourceId: 'POST /files/file-1/workflows/start',
        details: expect.objectContaining({
          reason: 'CAPABILITY_DISABLED',
          capabilityKey: 'workflow',
          workspaceId: 'workspace-1',
          actorId: 'user-1',
          endpoint: '/files/file-1/workflows/start',
        }),
      }),
    ]);
    expect(JSON.stringify(auditEntries)).not.toContain('secret-value');
  });
});
