import {
DEFAULT_WORKSPACE_RETENTION_POLICY,
DEFAULT_WORKSPACE_SHARING_POLICY,
WorkspaceEntity,
WorkspaceRetentionPolicy,
WorkspaceSharingPolicy,
} from '@entities/workspace.entity';
import { Injectable } from '@nestjs/common';

@Injectable()
export class WorkspacePolicyService {


normalizeTags(value: string[] | undefined): string[] {
    return Array.from(new Set((value ?? []).map((tag) => tag.trim()).filter(Boolean))).slice(0, 50);
  }

getSharingPolicy(workspace: WorkspaceEntity): WorkspaceSharingPolicy {
    return this.normalizeSharingPolicy({
      ...DEFAULT_WORKSPACE_SHARING_POLICY,
      ...(workspace.sharingPolicy ?? {}),
    });
  }

normalizeSharingPolicy(input: Partial<WorkspaceSharingPolicy>): WorkspaceSharingPolicy {
    return {
      allowPublicLinks: input.allowPublicLinks ?? DEFAULT_WORKSPACE_SHARING_POLICY.allowPublicLinks,
      allowExternalUsers: input.allowExternalUsers ?? DEFAULT_WORKSPACE_SHARING_POLICY.allowExternalUsers,
      allowAnonymousLinks: input.allowAnonymousLinks ?? DEFAULT_WORKSPACE_SHARING_POLICY.allowAnonymousLinks,
      requireLinkExpiry: input.requireLinkExpiry ?? DEFAULT_WORKSPACE_SHARING_POLICY.requireLinkExpiry,
      requireLinkPassword: input.requireLinkPassword ?? DEFAULT_WORKSPACE_SHARING_POLICY.requireLinkPassword,
      allowPublicDownload: input.allowPublicDownload ?? DEFAULT_WORKSPACE_SHARING_POLICY.allowPublicDownload,
      allowPublicEdit: input.allowPublicEdit ?? DEFAULT_WORKSPACE_SHARING_POLICY.allowPublicEdit,
      allowResharing: input.allowResharing ?? DEFAULT_WORKSPACE_SHARING_POLICY.allowResharing,
      allowedExternalDomains: this.normalizeDomainList(input.allowedExternalDomains),
      blockedFileExtensions: this.normalizeExtensionList(input.blockedFileExtensions),
      maxLinkExpiryDays: input.maxLinkExpiryDays ?? null,
    };
  }

getRetentionPolicy(workspace: WorkspaceEntity): WorkspaceRetentionPolicy {
    return this.normalizeRetentionPolicy({
      ...DEFAULT_WORKSPACE_RETENTION_POLICY,
      ...(workspace.retentionPolicy ?? {}),
    });
  }

normalizeRetentionPolicy(input: Partial<WorkspaceRetentionPolicy>): WorkspaceRetentionPolicy {
    return {
      trashRetentionDays: input.trashRetentionDays ?? DEFAULT_WORKSPACE_RETENTION_POLICY.trashRetentionDays,
      legalHoldEnabled: input.legalHoldEnabled ?? DEFAULT_WORKSPACE_RETENTION_POLICY.legalHoldEnabled,
    };
  }

normalizeDomainList(value: string[] | undefined): string[] {
    return Array.from(
      new Set((value ?? []).map((domain) => domain.trim().toLowerCase()).filter(Boolean)),
    );
  }

normalizeExtensionList(value: string[] | undefined): string[] {
    return Array.from(
      new Set((value ?? DEFAULT_WORKSPACE_SHARING_POLICY.blockedFileExtensions)
        .map((extension) => extension.trim().toLowerCase().replace(/^\./, ''))
        .filter(Boolean)),
    );
  }
}
