import { describe, expect, it } from '@jest/globals';
import { ISO_19650_CDE_PRESET } from '../presets/seed/iso-19650-cde.seed';
import type { ResolvedPreset } from '../presets/preset-types';
import { RuleValidatorEngine } from '../rules/rule-validator-engine';
import { WorkflowRuntimeService } from './workflow-runtime.service';
import { evaluateTransitionGuard } from './transition-guard';
import { resourceSnapshot, snapshotHash } from '../information-management/information-snapshot';
import { PresetBindingService } from '../presets/preset-binding.service';
import { FileEntity } from '@entities/file.entity';
import { FileVersionEntity } from '@entities/file-version.entity';

const schema = ISO_19650_CDE_PRESET.schema;
const preset: ResolvedPreset = {
  bindingId: 'binding-2', presetId: 'preset-2', presetKey: ISO_19650_CDE_PRESET.key,
  presetSemver: ISO_19650_CDE_PRESET.semver, source: 'BOUND',
  ...schema, lifecycleStates: schema.lifecycleStates.states,
  lifecycleTransitions: schema.lifecycleStates.transitions,
};
const metadata = {
  project_code: 'TEST', originator: 'DSE', volume_system: 'ZZ', level_location: '00',
  document_type: 'DR', discipline: 'Z', sequence_number: '0001',
  suitability: 'S3', revision: 'P01.01', classification: 'DRAWING',
  classification_system: 'PROJECT', title: 'Bản vẽ kết cấu', task_team: 'STRUCTURE',
  contract_package: 'PKG01',
};

function fixture(approvedWorkflow = '', approvedVersion = 'version-1', affected = 1, journal = false) {
  const file = {
    id: 'file-1', workspaceId: 'workspace-1', stateKey: approvedWorkflow === 'iso_publish_approval' ? 'shared' : 'wip', currentVersionId: 'version-1', lifecycleVersion: 0, createdBy: 'editor-1',
    name: 'TEST-DSE-ZZ-00-DR-Z-0001.pdf', extension: 'pdf', mimeType: 'application/pdf', sizeBytes: '100', antivirusScanStatus: 'clean',
  };
  const currentMetadata = { ...metadata, ...(approvedWorkflow === 'iso_publish_approval' ? { suitability: 'A1', revision: 'C01' } : {}) };
  const conditions: string[] = [];
  const update = {
    update() { return this; }, set() { return this; }, where() { return this; },
    andWhere(condition: string) { conditions.push(condition); return this; },
    execute: async () => ({ affected }),
  };
  const approvalRows = approvedWorkflow ? [{
    resourceType: 'FILE_VERSION', resourceId: approvedVersion, workflowKey: approvedWorkflow, status: 'APPROVED',
    resourceSnapshotHash: snapshotHash(resourceSnapshot({ ...file, currentVersionId: approvedVersion } as never, currentMetadata, preset.bindingId)),
  }] : [];
  const approvals = {
    async find() { return approvalRows; },
    async findOne(query: { where: Record<string, unknown> }) {
      return approvalRows.find((row) => Object.entries(query.where).every(([key, value]) => row[key as keyof typeof row] === value)) ?? null;
    },
  };
  const startedApprovals: unknown[] = [];
  const auditEntries: unknown[] = [];
  const executor = { async start(input: unknown) { startedApprovals.push(input); return { id: 'new-approval' }; } };
  const audit = { async log(entry: unknown) { auditEntries.push(entry); } };
  const releaseRows: Array<Record<string, unknown>> = [];
  const files = { findOne: async () => file, findOneBy: async () => file, createQueryBuilder: () => update };
  const releases = { create: (input: Record<string, unknown>) => input, save: async (input: Record<string, unknown>) => { releaseRows.push(structuredClone(input)); return input; } };
  const manager = { getRepository: (entity: unknown) => entity === FileEntity ? files : entity === FileVersionEntity ? { findOneBy: async () => ({ id: 'version-1', fileId: file.id, storageKey: 'original/file', checksum: 'a'.repeat(64), versionNumber: 1 }) } : releases };
  const service = new WorkflowRuntimeService(
    { resolve: async () => preset } as never, new RuleValidatorEngine(),
    { hasEffectivePermissions: async () => true } as never,
    { getFileMetadata: async () => ({ values: Object.entries(currentMetadata).map(([fieldKey, value]) => ({ fieldKey, value })) }) } as never,
    files as never,
    { findOne: async () => ({ role: 'manager' }), find: async () => [{ role: 'manager', userId: 'manager-1' }, { role: 'owner', userId: 'owner-1' }] } as never,
    approvals as never, executor as never, audit as never,
    journal ? { transaction: async (action: (transactionManager: typeof manager) => Promise<void>) => action(manager) } as never : undefined,
  );
  return { service, file, metadata: currentMetadata, releaseRows, conditions, startedApprovals, auditEntries };
}

describe('CDE project exchange gates', () => {
  it('records the publication binary, metadata and approval provenance in the release transaction', async () => {
    const setup = fixture('iso_publish_approval', 'version-1', 1, true);
    const result = await setup.service.transition({ fileId: setup.file.id, fromState: 'shared', toState: 'published', actorId: 'manager-1', metadata: {} });
    expect(result.allowed).toBe(true); expect(setup.releaseRows).toHaveLength(1);
    const release = setup.releaseRows[0];
    expect(release).toEqual(expect.objectContaining({ fileVersionId: 'version-1', lifecycleVersion: 1, fromState: 'shared', toState: 'published' }));
    expect(release.snapshot).toEqual(expect.objectContaining({ checksum: 'a'.repeat(64), metadata: expect.objectContaining({ revision: 'C01', suitability: 'A1' }) }));
    expect(release.snapshotHash).toBe(snapshotHash(release.snapshot));
    setup.metadata.title = 'Future edit';
    expect((release.snapshot as { metadata: Record<string, unknown> }).metadata.title).not.toBe('Future edit');
    expect(setup.conditions).toContain('metadataVersion = :metadataVersion');
    expect(setup.auditEntries).toHaveLength(1);
  });
  it('rejects invalid delivery policy overrides before changing the active binding', async () => {
    let transactions = 0;
    const service = new PresetBindingService({} as never, { findOne: async () => ({ id: 'workspace' }) } as never,
      { findOne: async () => ({ id: 'preset', schema }) } as never,
      { transaction: async () => { transactions++; throw new Error('Must not enter persistence'); } } as never,
      { log: async () => undefined });
    await expect(service.bind({ workspaceId: 'workspace', presetId: 'preset', overrides: { informationManagement: { ...schema.informationManagement, releaseStates: ['unknown-state'] } } })).rejects.toThrow('Workspace preset overrides are invalid');
    expect(transactions).toBe(0);
  });
  it.each(['classification', 'classification_system', 'suitability', 'revision', 'task_team', 'contract_package'])(
    'blocks Shared when %s is missing', async (key) => {
      const result = await fixture('iso_share_approval').service.transitionWithPreset({
        fileId: 'file-1', fromState: 'wip', toState: 'shared', actorId: 'editor-1', metadata: { ...metadata, [key]: '' },
      }, preset);
      expect(result.allowed).toBe(false);
      expect(result.violations[0].code).toBe('GUARD_FAILED');
    },
  );

  it.each(['S0', 'A1', 'UNKNOWN'])('blocks unsuitable Shared use code %s', async (suitability) => {
    const result = await fixture('iso_share_approval').service.transitionWithPreset({
      fileId: 'file-1', fromState: 'wip', toState: 'shared', actorId: 'editor-1', metadata: { ...metadata, suitability },
    }, preset);
    expect(result.allowed).toBe(false);
    expect(result.violations[0].field).toBe('suitability');
  });

  it('requires sharing approval independently of publication approval', async () => {
    const result = await fixture('iso_publish_approval').service.transitionWithPreset({
      fileId: 'file-1', fromState: 'wip', toState: 'shared', actorId: 'editor-1', metadata,
    }, preset);
    expect(result.violations[0].code).toBe('APPROVAL_INCOMPLETE');
  });

  it('allows checked Shared information on the approved version', async () => {
    const result = await fixture('iso_share_approval').service.transitionWithPreset({
      fileId: 'file-1', fromState: 'wip', toState: 'shared', actorId: 'editor-1', metadata,
    }, preset);
    expect(result.allowed).toBe(true);
    expect(result.actionsTriggered).toEqual([]);
  });

  it('cannot reuse approval from an earlier binary version', async () => {
    const result = await fixture('iso_share_approval', 'old-version').service.transitionWithPreset({
      fileId: 'file-1', fromState: 'wip', toState: 'shared', actorId: 'editor-1', metadata,
    }, preset);
    expect(result.violations[0].code).toBe('APPROVAL_INCOMPLETE');
  });

  it('invalidates approval when persisted metadata changes', async () => {
    const setup = fixture('iso_share_approval');
    setup.metadata.title = 'Changed after checking';
    const result = await setup.service.transitionWithPreset({ fileId: setup.file.id, fromState: 'wip', toState: 'shared', actorId: 'editor-1', metadata: setup.metadata }, preset);
    expect(result.violations[0].code).toBe('APPROVAL_INCOMPLETE');
  });

  it('invalidates approval after reopening the same binary version', async () => {
    const setup = fixture('iso_share_approval'); setup.file.lifecycleVersion = 2;
    const result = await setup.service.transitionWithPreset({ fileId: setup.file.id, fromState: 'wip', toState: 'shared', actorId: 'editor-1', metadata: setup.metadata }, preset);
    expect(result.violations[0].code).toBe('APPROVAL_INCOMPLETE');
  });

  it('blocks a valid name whose fields differ from metadata', async () => {
    const setup = fixture(); setup.metadata.originator = 'OTHER';
    const result = await setup.service.transition({ fileId: setup.file.id, fromState: 'wip', toState: 'shared', actorId: 'editor-1', metadata: {} });
    expect(result.violations[0].code).toBe('NAMING_METADATA_MISMATCH'); expect(setup.startedApprovals).toEqual([]);
  });

  it('cannot allocate a self review even if the requester is a manager', async () => {
    await expect(fixture().service.startApproval({ fileId: 'file-1', workflowKey: 'iso_share_approval', actorId: 'manager-1' })).rejects.toThrow('No workspace member');
  });

  it('blocks publication with a coordination use code', async () => {
    const result = await fixture('iso_publish_approval').service.transitionWithPreset({
      fileId: 'file-1', fromState: 'shared', toState: 'published', actorId: 'manager-1', metadata: { ...metadata, revision: 'C01' },
    }, preset);
    expect(result.violations[0].code).toBe('METADATA_VALUE_INVALID');
  });

  it('allows accepted publication with the project contractual revision', async () => {
    const result = await fixture('iso_publish_approval').service.transitionWithPreset({
      fileId: 'file-1', fromState: 'shared', toState: 'published', actorId: 'manager-1',
      metadata: { ...metadata, suitability: 'A1', revision: 'C01' },
    }, preset);
    expect(result.allowed).toBe(true);
  });

  it('starts the sharing workflow from the real transition API path', async () => {
    const { service, startedApprovals } = fixture();
    const result = await service.transition({ fileId: 'file-1', fromState: 'wip', toState: 'shared', actorId: 'editor-1', metadata: {} });
    expect(result.allowed).toBe(false);
    expect(startedApprovals).toEqual([expect.objectContaining({ workflowKey: 'iso_share_approval', resourceType: 'FILE_VERSION', resourceId: 'version-1' })]);
  });

  it('does not open an approval for an invalid container name', async () => {
    const { service, startedApprovals, file } = fixture();
    file.name = 'unnamed.pdf';
    const result = await service.transition({ fileId: 'file-1', fromState: 'wip', toState: 'shared', actorId: 'editor-1', metadata: {} });
    expect(result.violations[0].code).toBe('NAMING_VIOLATION');
    expect(startedApprovals).toEqual([]);
  });

  it('validates the resource on direct approval start too', async () => {
    const { service, startedApprovals, file } = fixture();
    file.name = 'unnamed.pdf';
    await expect(service.startApproval({ fileId: 'file-1', workflowKey: 'iso_share_approval', actorId: 'editor-1' })).rejects.toThrow('File validation must pass');
    expect(startedApprovals).toEqual([]);
  });

  it('cannot start publication authorization while the file is WIP', async () => {
    const { service, startedApprovals } = fixture();
    await expect(service.startApproval({ fileId: 'file-1', workflowKey: 'iso_publish_approval', actorId: 'editor-1' })).rejects.toThrow('cannot start in the current file state');
    expect(startedApprovals).toEqual([]);
  });

  it('rejects a submission when the selected current binary version changed', async () => {
    const { service, startedApprovals } = fixture();
    await expect(service.startApproval({ fileId: 'file-1', workflowKey: 'iso_share_approval', actorId: 'editor-1', expectedFileVersionId: 'stale-version' })).rejects.toThrow('current file version changed');
    expect(startedApprovals).toEqual([]);
  });

  it('conditions state updates on the same binary version and records provenance', async () => {
    const { service, conditions, auditEntries } = fixture('iso_share_approval');
    const result = await service.transition({ fileId: 'file-1', fromState: 'wip', toState: 'shared', actorId: 'manager-1', metadata: {} });
    expect(result.allowed).toBe(true);
    expect(conditions).toContain('currentVersionId = :versionId');
    expect(conditions).toContain('isDeleted = false');
    expect(auditEntries).toEqual([expect.objectContaining({ details: expect.objectContaining({ fileVersionId: 'version-1', presetBindingId: 'binding-2' }) })]);
  });

  it('rejects concurrent version/state changes without logging a successful transition', async () => {
    const { service, auditEntries } = fixture('iso_share_approval', 'version-1', 0);
    await expect(service.transition({ fileId: 'file-1', fromState: 'wip', toState: 'shared', actorId: 'manager-1', metadata: {} })).rejects.toThrow('The file state changed');
    expect(auditEntries).toEqual([]);
  });
});

describe('generic metadata guards', () => {
  const request = { fileId: 'file-1', fromState: 'draft', toState: 'review', actorId: 'user-1', metadata: {} };
  it.each(['', '   ', [], null, undefined])('rejects empty required metadata %p', async (value) => {
    expect(await evaluateTransitionGuard({ type: 'metadata_required', config: { keys: ['field'] } }, { ...request, metadata: { field: value } })).toBe(false);
  });
  it('allows meaningful false and zero required values', async () => {
    expect(await evaluateTransitionGuard({ type: 'metadata_required', config: { keys: ['count', 'flag'] } }, { ...request, metadata: { count: 0, flag: false } })).toBe(true);
  });
  it.each([{ key: 'field', pattern: '[' }, { key: 'field' }, { key: 'field', values: 'S1' }, { values: ['S1'] }])(
    'fails closed for malformed value constraints %p', async (config) => {
      expect(await evaluateTransitionGuard({ type: 'metadata_value', config }, { ...request, metadata: { field: 'S1' } })).toBe(false);
    },
  );
});
