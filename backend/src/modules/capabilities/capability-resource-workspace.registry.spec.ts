import { describe, expect, it } from '@jest/globals';
import {
  CapabilityResourceWorkspaceRegistry,
  type CapabilityResourceWorkspaceLookup,
} from './capability-resource-workspace.registry';

describe('capability resource workspace registry', () => {
  it('delegates a business-owned resource lookup without importing its entity', async () => {
    const registry = new CapabilityResourceWorkspaceRegistry();
    const lookup: CapabilityResourceWorkspaceLookup = {
      resourceKinds: ['issue'],
      async resolveWorkspaceId(kind, id) {
        return kind === 'issue' && id === 'issue-1' ? 'workspace-1' : null;
      },
    };

    registry.register(lookup);

    await expect(registry.resolve('issue', 'issue-1')).resolves.toBe('workspace-1');
    await expect(registry.resolve('task', 'task-1')).resolves.toBeNull();
  });

  it('keeps one lookup authoritative for each resource kind and supports unregistering', async () => {
    const registry = new CapabilityResourceWorkspaceRegistry();
    const lookup: CapabilityResourceWorkspaceLookup = {
      resourceKinds: ['task'],
      async resolveWorkspaceId() {
        return 'workspace-1';
      },
    };
    const unregister = registry.register(lookup);

    expect(() =>
      registry.register({
        resourceKinds: ['task'],
        async resolveWorkspaceId() {
          return 'workspace-2';
        },
      }),
    ).toThrow('already registered for task');

    unregister();
    await expect(registry.resolve('task', 'task-1')).resolves.toBeNull();
  });
});
