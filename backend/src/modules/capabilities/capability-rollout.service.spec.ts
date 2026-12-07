import { describe, expect, it } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import {
  CapabilityRolloutService,
  parseWorkspaceAllowlist,
  resolveCapabilityRollout,
} from './capability-rollout.service';

describe('CapabilityRolloutService', () => {
  it('parses a stable, deduplicated internal workspace allowlist', () => {
    expect(parseWorkspaceAllowlist(' workspace-a,workspace-b, workspace-a, ,workspace-c ')).toEqual([
      'workspace-a',
      'workspace-b',
      'workspace-c',
    ]);
  });

  it('requires an explicit rollout flag before any workspace is enforced', () => {
    expect(resolveCapabilityRollout(false, ['workspace-a'], 'workspace-a')).toEqual({
      enabled: false,
      scope: 'disabled',
    });
  });

  it('limits rollout to internal workspace IDs before global activation', () => {
    expect(resolveCapabilityRollout(true, ['workspace-a'], 'workspace-a')).toEqual({
      enabled: true,
      scope: 'workspace_allowlist',
    });
    expect(resolveCapabilityRollout(true, ['workspace-a'], 'workspace-b')).toEqual({
      enabled: false,
      scope: 'workspace_allowlist',
    });
    expect(resolveCapabilityRollout(true, [], 'workspace-b')).toEqual({
      enabled: true,
      scope: 'global',
    });
  });

  it('reads rollout state from validated app configuration', () => {
    const values: Record<string, unknown> = {
      'app.capabilityRolloutEnabled': true,
      'app.capabilityRolloutWorkspaceIds': 'workspace-a',
    };
    const service = new CapabilityRolloutService({
      get(key: string) {
        return values[key];
      },
    } as unknown as ConfigService);

    expect(service.forWorkspace('workspace-a').enabled).toBe(true);
    expect(service.forWorkspace('workspace-b').enabled).toBe(false);
    expect(() => service.assertWorkspaceEnabled('workspace-b')).toThrow(
      'Capability management is not enabled for this workspace rollout.',
    );
  });
});
