import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type CapabilityRolloutScope = 'disabled' | 'global' | 'workspace_allowlist';

export type CapabilityRollout = Readonly<{
  enabled: boolean;
  scope: CapabilityRolloutScope;
}>;

export function parseWorkspaceAllowlist(value: string | undefined): readonly string[] {
  return [...new Set(
    (value ?? '')
      .split(',')
      .map((workspaceId) => workspaceId.trim())
      .filter(Boolean),
  )];
}

export function resolveCapabilityRollout(
  rolloutEnabled: boolean,
  allowedWorkspaceIds: readonly string[],
  workspaceId: string,
): CapabilityRollout {
  if (!rolloutEnabled) {
    return { enabled: false, scope: 'disabled' };
  }
  if (allowedWorkspaceIds.length === 0) {
    return { enabled: true, scope: 'global' };
  }
  return {
    enabled: allowedWorkspaceIds.includes(workspaceId),
    scope: 'workspace_allowlist',
  };
}

/**
 * Keeps new capability enforcement behind an explicit rollout boundary. A
 * non-empty allowlist permits an internal workspace first; an empty allowlist
 * means the enabled flag applies globally.
 */
@Injectable()
export class CapabilityRolloutService {
  constructor(private readonly configService: ConfigService) {}

  forWorkspace(workspaceId: string): CapabilityRollout {
    return resolveCapabilityRollout(
      this.configService.get<boolean>('app.capabilityRolloutEnabled') === true,
      parseWorkspaceAllowlist(this.configService.get<string>('app.capabilityRolloutWorkspaceIds')),
      workspaceId,
    );
  }

  isEnabledForWorkspace(workspaceId: string): boolean {
    return this.forWorkspace(workspaceId).enabled;
  }

  assertWorkspaceEnabled(workspaceId: string): void {
    if (this.isEnabledForWorkspace(workspaceId)) {
      return;
    }

    throw new ForbiddenException({
      message: 'Capability management is not enabled for this workspace rollout.',
      errorCode: 'CAPABILITY_ROLLOUT_NOT_ENABLED',
      suggestedAction: 'Enable the capability rollout for this workspace before changing its profile.',
    });
  }
}
