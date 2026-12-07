import { describe, expect, it } from '@jest/globals';
import { getMetadataArgsStorage } from 'typeorm';
import { CapabilityEntity } from './capability.entity';
import { WorkspaceCapabilityEntity } from './workspace-capability.entity';
import { WorkspaceEntity } from './workspace.entity';
import { CapabilityMode, WorkspaceCapabilitySource } from './enums';

type CapabilityPersistenceEntity =
  | typeof CapabilityEntity
  | typeof WorkspaceCapabilityEntity
  | typeof WorkspaceEntity;

function columnOptions(target: CapabilityPersistenceEntity, propertyName: string) {
  const column = getMetadataArgsStorage().columns.find(
    (entry) => entry.target === target && entry.propertyName === propertyName,
  );

  expect(column).toBeDefined();
  return column!.options;
}

function hasIndex(
  target: CapabilityPersistenceEntity,
  name: string,
  columns: string[],
  unique = false,
): boolean {
  return getMetadataArgsStorage().indices.some(
    (entry) =>
      entry.target === target &&
      entry.name === name &&
      entry.unique === unique &&
      Array.isArray(entry.columns) &&
      entry.columns.join(',') === columns.join(','),
  );
}

describe('capability persistence model', () => {
  it('keeps the public capability modes and assignment sources stable', () => {
    expect(Object.values(CapabilityMode)).toEqual(['ACTIVE', 'READ_ONLY', 'DISABLED']);
    expect(Object.values(WorkspaceCapabilitySource)).toEqual(['PROFILE', 'OVERRIDE']);
  });

  it('maps the catalog and workspace assignments to the expected relational schema', () => {
    const metadata = getMetadataArgsStorage();

    expect(metadata.tables.find((entry) => entry.target === CapabilityEntity)?.name).toBe(
      'capabilities',
    );
    expect(metadata.tables.find((entry) => entry.target === WorkspaceCapabilityEntity)?.name).toBe(
      'workspace_capabilities',
    );
    expect(columnOptions(CapabilityEntity, 'key')).toMatchObject({ type: 'varchar', length: 64 });
    expect(columnOptions(CapabilityEntity, 'enabled')).toMatchObject({
      type: 'boolean',
      default: true,
    });
    expect(columnOptions(WorkspaceCapabilityEntity, 'workspaceId')).toMatchObject({
      name: 'workspace_id',
      type: 'uuid',
    });
    expect(columnOptions(WorkspaceCapabilityEntity, 'capabilityId')).toMatchObject({
      name: 'capability_id',
      type: 'uuid',
    });
    expect(columnOptions(WorkspaceCapabilityEntity, 'mode')).toMatchObject({
      default: CapabilityMode.ACTIVE,
    });
    expect(columnOptions(WorkspaceCapabilityEntity, 'configuration')).toMatchObject({
      type: 'jsonb',
    });
    expect(columnOptions(WorkspaceCapabilityEntity, 'source')).toMatchObject({
      default: WorkspaceCapabilitySource.PROFILE,
    });
    expect(hasIndex(CapabilityEntity, 'uq_capabilities_key', ['key'], true)).toBe(true);
    expect(
      hasIndex(
        WorkspaceCapabilityEntity,
        'uq_workspace_capabilities_workspace_capability',
        ['workspaceId', 'capabilityId'],
        true,
      ),
    ).toBe(true);
  });

  it('gives both fresh and existing workspaces the safe simple-drive profile default', () => {
    expect(columnOptions(WorkspaceEntity, 'solutionProfileKey')).toMatchObject({
      name: 'solution_profile_key',
      type: 'varchar',
      length: 64,
      default: 'simple_drive',
    });
    expect(
      hasIndex(WorkspaceEntity, 'idx_workspaces_solution_profile_key', ['solutionProfileKey']),
    ).toBe(true);
  });
});
