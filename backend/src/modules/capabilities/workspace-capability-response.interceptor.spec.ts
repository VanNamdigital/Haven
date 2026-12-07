import { describe, expect, it } from '@jest/globals';
import {
  attachWorkspaceCapabilities,
  isWorkspaceDetailsRequest,
} from './workspace-capability-response.interceptor';
import { WorkspaceCapabilitySource } from '@entities/enums';

describe('workspace capability response projection', () => {
  it('only projects capabilities onto the existing single-workspace GET route', () => {
    expect(
      isWorkspaceDetailsRequest({
        method: 'GET',
        path: '/workspaces/workspace-1',
        params: { workspaceId: 'workspace-1' },
      }),
    ).toBe(true);
    expect(
      isWorkspaceDetailsRequest({
        method: 'GET',
        path: '/workspaces/workspace-1/capabilities',
        params: { workspaceId: 'workspace-1' },
      }),
    ).toBe(false);
    expect(
      isWorkspaceDetailsRequest({
        method: 'PATCH',
        path: '/workspaces/workspace-1',
        params: { workspaceId: 'workspace-1' },
      }),
    ).toBe(false);
  });

  it('preserves every compatibility field when adding effective capabilities', () => {
    expect(
      attachWorkspaceCapabilities(
        { id: 'workspace-1', workspace_type: 'project', existing: true },
        [
          {
            key: 'files',
            name: 'Files',
            category: 'drive',
            description: 'Drive files',
            version: '1',
            enabled: true,
            mode: 'ACTIVE',
            configuration: {},
            source: WorkspaceCapabilitySource.PROFILE,
          },
        ],
      ),
    ).toEqual({
      id: 'workspace-1',
      workspace_type: 'project',
      existing: true,
      capabilities: [
        expect.objectContaining({ key: 'files', mode: 'ACTIVE' }),
      ],
    });
  });
});
