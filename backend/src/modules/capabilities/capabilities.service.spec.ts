import { describe, expect, it } from '@jest/globals';
import type { Repository } from 'typeorm';
import { CAPABILITY_CATALOG } from './solution-profile.registry';
import { CapabilitiesService } from './capabilities.service';
import {
  CapabilityMode,
  WorkspaceCapabilitySource,
} from '@entities/enums';
import type {
  CapabilityEntity,
  WorkspaceCapabilityEntity,
  WorkspaceEntity,
} from '@entities/index';
import type { AuditService } from '@modules/audit/audit.service';

function createService(): {
  service: CapabilitiesService;
  workspace: WorkspaceEntity;
  assignments: WorkspaceCapabilityEntity[];
  auditEntries: Array<Record<string, unknown>>;
} {
  const workspace = {
    id: 'workspace-1',
    solutionProfileKey: 'project_management',
  } as WorkspaceEntity;
  const catalog = CAPABILITY_CATALOG.map((entry, index) => ({
    ...entry,
    id: `capability-${index}`,
    enabled: true,
  })) as CapabilityEntity[];
  const workflow = catalog.find((entry) => entry.key === 'workflow');
  if (!workflow) throw new Error('Workflow catalog entry is required for this test.');
  const assignments = [{
    id: 'assignment-1',
    workspaceId: workspace.id,
    capabilityId: workflow.id,
    capability: workflow,
    mode: CapabilityMode.READ_ONLY,
    configuration: { requireOwner: true },
    source: WorkspaceCapabilitySource.OVERRIDE,
  }] as unknown as WorkspaceCapabilityEntity[];
  const auditEntries: Array<Record<string, unknown>> = [];

  const capabilityRepository = {
    async upsert() {
      return undefined;
    },
    async find() {
      return catalog;
    },
    async findOne({ where }: { where: { key: string } }) {
      return catalog.find((entry) => entry.key === where.key) ?? null;
    },
  } as unknown as Repository<CapabilityEntity>;
  const workspaceCapabilityRepository = {
    async find() {
      return assignments;
    },
    async count() {
      return assignments.length;
    },
  } as unknown as Repository<WorkspaceCapabilityEntity>;
  const workspaceRepository = {
    async findOne() {
      return workspace;
    },
    async save(value: WorkspaceEntity) {
      return value;
    },
  } as unknown as Repository<WorkspaceEntity>;
  const auditService = {
    async log(entry: Record<string, unknown>) {
      auditEntries.push(entry);
    },
  } as unknown as AuditService;

  return {
    service: new CapabilitiesService(
      capabilityRepository,
      workspaceCapabilityRepository,
      workspaceRepository,
      auditService,
    ),
    workspace,
    assignments,
    auditEntries,
  };
}

describe('CapabilitiesService profile changes', () => {
  it('changes profile defaults without overwriting a manual override', async () => {
    const { service, workspace, assignments, auditEntries } = createService();

    const result = await service.updateSolutionProfile(
      { id: 'admin-1' },
      workspace.id,
      'construction_cde',
    );

    expect(workspace.solutionProfileKey).toBe('construction_cde');
    expect(assignments).toHaveLength(1);
    expect(assignments[0]).toMatchObject({
      mode: CapabilityMode.READ_ONLY,
      source: WorkspaceCapabilitySource.OVERRIDE,
      configuration: { requireOwner: true },
    });
    expect(result.capabilities.find((capability) => capability.key === 'workflow')).toMatchObject({
      mode: CapabilityMode.READ_ONLY,
      source: WorkspaceCapabilitySource.OVERRIDE,
    });
    expect(result.capabilities.find((capability) => capability.key === 'transmittal')).toMatchObject({
      mode: CapabilityMode.ACTIVE,
      source: WorkspaceCapabilitySource.PROFILE,
    });
    expect(auditEntries).toEqual([
      expect.objectContaining({
        action: 'workspace.solution_profile.update',
        workspaceId: workspace.id,
        details: expect.objectContaining({
          previousProfile: 'project_management',
          solutionProfile: 'construction_cde',
          overrideCount: 1,
        }),
      }),
    ]);
  });
});
