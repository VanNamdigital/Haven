import { Injectable } from '@nestjs/common';

/**
 * Resource kinds owned by Business Capability modules. Capability Control
 * knows this stable vocabulary, but deliberately does not import their ORM
 * entities or modules. Each Business module registers its own lookup below.
 */
export const CAPABILITY_BUSINESS_RESOURCE_KINDS = [
  'workflow-instance',
  'approval-instance',
  'workflow-template',
  'transmittal',
  'review',
  'comment',
  'task',
  'task-board',
  'issue',
  'issue-message',
  'issue-attachment',
] as const;

export type CapabilityBusinessResourceKind =
  (typeof CAPABILITY_BUSINESS_RESOURCE_KINDS)[number];

export interface CapabilityResourceWorkspaceLookup {
  readonly resourceKinds: readonly CapabilityBusinessResourceKind[];
  resolveWorkspaceId(
    resourceKind: CapabilityBusinessResourceKind,
    resourceId: string,
  ): Promise<string | null>;
}

/**
 * A dependency-inversion registry. Business modules depend on this
 * Capability-Control contract and supply their own canonical workspace
 * lookups at bootstrap; Capability Control never reaches into Business ORM
 * repositories directly.
 */
@Injectable()
export class CapabilityResourceWorkspaceRegistry {
  private readonly lookups = new Map<
    CapabilityBusinessResourceKind,
    CapabilityResourceWorkspaceLookup
  >();

  register(lookup: CapabilityResourceWorkspaceLookup): () => void {
    const registeredKinds: CapabilityBusinessResourceKind[] = [];
    for (const kind of lookup.resourceKinds) {
      const existing = this.lookups.get(kind);
      if (existing && existing !== lookup) {
        throw new Error(`Capability workspace lookup is already registered for ${kind}.`);
      }
      this.lookups.set(kind, lookup);
      registeredKinds.push(kind);
    }

    return () => {
      for (const kind of registeredKinds) {
        if (this.lookups.get(kind) === lookup) {
          this.lookups.delete(kind);
        }
      }
    };
  }

  resolve(
    resourceKind: CapabilityBusinessResourceKind,
    resourceId: string,
  ): Promise<string | null> {
    return this.lookups.get(resourceKind)?.resolveWorkspaceId(resourceKind, resourceId) ?? Promise.resolve(null);
  }
}

