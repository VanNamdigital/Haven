import { describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import {
  InformationDeliverableEntity,
  InformationHandoverEntity,
  InformationReleaseEntity,
  InformationRequirementEntity,
} from '@entities/information-management.entity';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import { InformationManagementService } from './information-management.service';
import {
  deliveryDashboard,
  validateAcceptance,
  validateDependencies,
} from './information-management.logic';
import { canonicalJson, snapshotHash } from './information-snapshot';
import { PresetFilePolicy } from './file-policy.module';

type Row = Record<string, unknown>;
function database() {
  const stores = new Map<unknown, Row[]>();
  const getRepository = (entity: unknown) => {
    if (!stores.has(entity)) stores.set(entity, []);
    const match = (row: Row, where: Row) =>
      Object.entries(where).every(([key, expected]) => {
        if (expected && typeof expected === 'object' && '_value' in expected)
          return (expected as { _value: unknown[] })._value.includes(row[key]);
        return row[key] === expected;
      });
    return {
      create: (input: Row) => structuredClone(input),
      async save(input: Row) {
        const rows = stores.get(entity)!;
        const row = structuredClone({
          ...input,
          id: input.id ?? randomUUID(),
          createdAt: input.createdAt ?? new Date(),
          updatedAt: new Date(),
        });
        const index = rows.findIndex((item) => item.id === row.id);
        if (index === -1) rows.push(row);
        else rows[index] = row;
        return structuredClone(row);
      },
      async find(query: { where: Row }) {
        return structuredClone(stores.get(entity)!.filter((row) => match(row, query.where)));
      },
      async findBy(where: Row) {
        return this.find({ where });
      },
      async findOne(query: { where: Row }) {
        return (await this.find(query))[0] ?? null;
      },
      async findOneBy(where: Row) {
        return this.findOne({ where });
      },
    };
  };
  const manager = { getRepository };
  const source = {
    manager,
    getRepository,
    async transaction<T>(action: (transactionManager: typeof manager) => Promise<T>) {
      const before = [...stores.entries()].map(
        ([key, rows]) => [key, structuredClone(rows)] as const,
      );
      try {
        return await action(manager);
      } catch (error) {
        stores.clear();
        for (const [key, rows] of before) stores.set(key, rows);
        throw error;
      }
    },
  };
  return source;
}

async function fixture() {
  const source = database();
  const events: Row[] = [];
  for (const userId of ['author', 'reviewer', 'receiver'])
    await source.getRepository(WorkspaceMemberEntity).save({ workspaceId: 'workspace', userId });
  let accessAllowed = true;
  const preset = {
    bindingId: 'binding',
    informationManagement: {
      enabled: true,
      deliveryPlanning: true,
      handover: true,
      releaseStates: ['coordination', 'issued'],
    },
    lifecycleStates: [{ key: 'coordination' }, { key: 'issued', readOnly: true }],
  };
  const service = new InformationManagementService(
    source as never,
    { hasEffectivePermissions: async () => accessAllowed } as never,
    { resolve: async () => preset } as never,
    {
      log: async (entry: Row) => {
        events.push(entry);
      },
    } as never,
  );
  const requirement = await service.requirement('workspace', 'reviewer', {
    code: 'EIR-01',
    kind: 'EIR',
    title: 'Structural exchange',
    criteria: [{ key: 'dimensions', description: 'Check dimensions', required: true }],
  });
  const planInput = {
    code: 'D-01',
    title: 'Drawing',
    taskTeam: 'STRUCTURE',
    contractPackage: 'PKG01',
    milestone: 'M01',
    responsibleUserId: 'author',
    requirementId: requirement.id,
    plannedAt: '2026-10-01T00:00:00Z',
    dependencyIds: [],
  };
  const plan = await service.plan('workspace', 'reviewer', planInput);
  const release = await source
    .getRepository(InformationReleaseEntity)
    .save({
      workspaceId: 'workspace',
      fileId: 'file',
      fileVersionId: 'version',
      toState: 'issued',
      fileName: 'drawing.pdf',
      snapshotHash: 'release-hash',
      approvalIds: ['approval'],
      snapshot: {
        checksum: 'a'.repeat(64),
        metadata: { task_team: 'STRUCTURE', contract_package: 'PKG01', revision: 'C01' },
      },
    });
  return {
    source,
    service,
    plan,
    planInput,
    requirement,
    release,
    events,
    denyAccess: () => {
      accessAllowed = false;
    },
  };
}

describe('information management business flow', () => {
  it('plans, submits, accepts and acknowledges a version-pinned handover', async () => {
    const setup = await fixture();
    const submitted = await setup.service.submit('workspace', 'author', setup.plan.id, {
      releaseId: setup.release.id as string,
      expectedVersion: 1,
    });
    const accepted = await setup.service.decide('workspace', 'reviewer', setup.plan.id, {
      expectedVersion: submitted.lockVersion,
      decision: 'ACCEPTED',
      comment: 'Reviewed dimensions',
      checks: { dimensions: { passed: true, evidence: 'Review record R01' } },
    });
    const handover = await setup.service.handover('workspace', 'reviewer', {
      code: 'HO-01',
      title: 'Asset handover',
      deliverableIds: [accepted.id],
      recipientIds: ['receiver'],
    });
    expect(handover.manifestHash).toBe(snapshotHash(handover.manifest));
    expect(JSON.stringify(handover.manifest)).toContain('a'.repeat(64));
    expect(JSON.stringify(handover.manifest)).not.toContain('storageKey');
    const receipt = await setup.service.receipt('workspace', 'receiver', handover.id, {
      manifestHash: handover.manifestHash,
      decision: 'ACCEPTED',
      comment: 'Received and verified',
    });
    expect(receipt.receipts).toEqual([
      expect.objectContaining({ actorId: 'receiver', manifestHash: handover.manifestHash }),
    ]);
    expect(setup.events.map((event) => event.action)).toContain('information.handover.receipt');
  });
  it('keeps the original baseline and rejects stale plan edits', async () => {
    const setup = await fixture();
    const changed = await setup.service.reschedule('workspace', 'reviewer', setup.plan.id, {
      expectedVersion: 1,
      plannedAt: '2026-10-10T00:00:00Z',
      reason: 'Coordination extension',
    });
    expect(changed.baselineAt.toISOString()).toBe(setup.plan.baselineAt.toISOString());
    expect(changed.history[1]).toEqual(
      expect.objectContaining({ reason: 'Coordination extension', action: 'RESCHEDULED' }),
    );
    await expect(
      setup.service.reschedule('workspace', 'reviewer', setup.plan.id, {
        expectedVersion: 1,
        plannedAt: '2026-10-11T00:00:00Z',
        reason: 'Stale edit',
      }),
    ).rejects.toThrow('Refresh');
  });
  it('requires the responsible author to submit', async () => {
    const setup = await fixture();
    await expect(
      setup.service.submit('workspace', 'reviewer', setup.plan.id, {
        releaseId: setup.release.id as string,
        expectedVersion: 1,
      }),
    ).rejects.toThrow('assigned information author');
  });
  it('prevents the author from accepting their own delivery', async () => {
    const setup = await fixture();
    await setup.service.submit('workspace', 'author', setup.plan.id, {
      releaseId: setup.release.id as string,
      expectedVersion: 1,
    });
    await expect(
      setup.service.decide('workspace', 'author', setup.plan.id, {
        expectedVersion: 2,
        decision: 'ACCEPTED',
        comment: 'Self review',
        checks: {},
      }),
    ).rejects.toThrow('cannot accept');
  });
  it('uses the acceptance criteria frozen at submission time', async () => {
    const setup = await fixture();
    await setup.service.submit('workspace', 'author', setup.plan.id, {
      releaseId: setup.release.id as string,
      expectedVersion: 1,
    });
    await setup.source
      .getRepository(InformationRequirementEntity)
      .save({ ...setup.requirement, criteria: [] });
    await expect(
      setup.service.decide('workspace', 'reviewer', setup.plan.id, {
        expectedVersion: 2,
        decision: 'ACCEPTED',
        comment: 'No evidence',
        checks: {},
      }),
    ).rejects.toThrow('Every required acceptance');
    expect(
      (
        await setup.source
          .getRepository(InformationDeliverableEntity)
          .findOneBy({ id: setup.plan.id })
      )?.status,
    ).toBe('SUBMITTED');
  });
  it('rejects cross-workspace releases', async () => {
    const setup = await fixture();
    await setup.source
      .getRepository(InformationReleaseEntity)
      .save({ ...setup.release, workspaceId: 'other' });
    await expect(
      setup.service.submit('workspace', 'author', setup.plan.id, {
        releaseId: setup.release.id as string,
        expectedVersion: 1,
      }),
    ).rejects.toThrow('information release');
  });
  it('requires the release metadata to match the task team and package', async () => {
    const setup = await fixture();
    await setup.source
      .getRepository(InformationReleaseEntity)
      .save({
        ...setup.release,
        snapshot: { metadata: { task_team: 'OTHER', contract_package: 'PKG01' } },
      });
    await expect(
      setup.service.submit('workspace', 'author', setup.plan.id, {
        releaseId: setup.release.id as string,
        expectedVersion: 1,
      }),
    ).rejects.toThrow('must match the delivery plan');
  });
  it('requires predecessor acceptance', async () => {
    const setup = await fixture();
    const next = await setup.service.plan('workspace', 'reviewer', {
      ...setup.planInput,
      code: 'D-02',
      dependencyIds: [setup.plan.id],
    });
    await expect(
      setup.service.submit('workspace', 'author', next.id, {
        releaseId: setup.release.id as string,
        expectedVersion: 1,
      }),
    ).rejects.toThrow('Accept all dependencies');
  });
  it('rejects a handover containing an unaccepted delivery', async () => {
    const setup = await fixture();
    await expect(
      setup.service.handover('workspace', 'reviewer', {
        code: 'HO-01',
        title: 'Invalid',
        deliverableIds: [setup.plan.id],
        recipientIds: ['receiver'],
      }),
    ).rejects.toThrow('accepted deliverables');
  });
  it('requires publication even after coordination delivery has been accepted', async () => {
    const setup = await fixture();
    await setup.source
      .getRepository(InformationReleaseEntity)
      .save({ ...setup.release, toState: 'coordination' });
    await setup.service.submit('workspace', 'author', setup.plan.id, {
      releaseId: setup.release.id as string,
      expectedVersion: 1,
    });
    await setup.service.decide('workspace', 'reviewer', setup.plan.id, {
      expectedVersion: 2,
      decision: 'ACCEPTED',
      comment: 'Coordination checked',
      checks: { dimensions: { passed: true, evidence: 'R01' } },
    });
    await expect(
      setup.service.handover('workspace', 'reviewer', {
        code: 'HO-01',
        title: 'Invalid',
        deliverableIds: [setup.plan.id],
        recipientIds: ['receiver'],
      }),
    ).rejects.toThrow('published, read-only');
  });
  it('denies operations without effective workspace permission', async () => {
    const setup = await fixture();
    setup.denyAccess();
    await expect(setup.service.overview('workspace', 'receiver')).rejects.toThrow();
  });
});

describe('delivery and release invariants', () => {
  it('rejects cyclic and cross-workspace dependencies', () => {
    expect(() => validateDependencies('a', ['b'], [{ id: 'b', dependencyIds: ['a'] }])).toThrow(
      'cycle',
    );
    expect(() => validateDependencies('a', ['other'], [])).toThrow('this workspace');
  });
  it.each([
    {},
    { dimensions: { passed: false, evidence: 'Failed' } },
    { dimensions: { passed: true, evidence: ' ' } },
  ])('requires pass and evidence %p', (checks) => {
    expect(() =>
      validateAcceptance(
        [{ key: 'dimensions', required: true }],
        checks as Record<string, { passed: boolean; evidence?: string }>,
      ),
    ).toThrow();
  });
  it('does not accept truthy strings in boolean checks', () => {
    expect(() =>
      validateAcceptance([{ key: 'dimensions', required: true }], {
        dimensions: { passed: 'yes', evidence: 'R01' },
      } as never),
    ).toThrow('boolean');
  });
  it('aggregates MIDP and TIDP overdue counts against the planned date', () => {
    const rows = [
      { taskTeam: 'A', plannedAt: new Date('2026-10-01'), status: 'PLANNED' },
      { taskTeam: 'A', plannedAt: new Date('2026-10-01'), status: 'ACCEPTED' },
      { taskTeam: 'B', plannedAt: new Date('2026-11-01'), status: 'SUBMITTED' },
    ];
    expect(deliveryDashboard(rows as never, new Date('2026-10-04'))).toEqual(
      expect.objectContaining({ total: 3, accepted: 1, overdue: 1, submitted: 1 }),
    );
  });
  it('hashes equivalent metadata deterministically and detects a changed value', () => {
    expect(canonicalJson({ b: 2, a: { y: 'yes', x: 1 } })).toBe(
      canonicalJson({ a: { x: 1, y: 'yes' }, b: 2 }),
    );
    expect(snapshotHash({ revision: 'P01', title: 'Drawing' })).not.toBe(
      snapshotHash({ revision: 'P02', title: 'Drawing' }),
    );
  });
  it('enforces read-only lifecycle policy without standard-specific core code', async () => {
    const policy = new PresetFilePolicy({
      resolve: async () => ({ lifecycleStates: [{ key: 'issued', readOnly: true }] }),
    } as never);
    await expect(
      policy.assertWritable({ id: 'file', workspaceId: 'workspace', stateKey: 'issued' }),
    ).rejects.toThrow('Reopen');
    await expect(
      policy.assertWritable({ id: 'file', workspaceId: 'workspace', stateKey: 'draft' }),
    ).resolves.toBeUndefined();
  });
  it('keeps accepted submission metadata frozen when the source later changes', async () => {
    const setup = await fixture();
    await setup.service.submit('workspace', 'author', setup.plan.id, {
      releaseId: setup.release.id as string,
      expectedVersion: 1,
    });
    await setup.service.decide('workspace', 'reviewer', setup.plan.id, {
      expectedVersion: 2,
      decision: 'ACCEPTED',
      comment: 'Checked',
      checks: { dimensions: { passed: true, evidence: 'R01' } },
    });
    const handover = await setup.service.handover('workspace', 'reviewer', {
      code: 'HO-01',
      title: 'Handover',
      deliverableIds: [setup.plan.id],
      recipientIds: ['receiver'],
    });
    await setup.source
      .getRepository(InformationReleaseEntity)
      .save({ ...setup.release, snapshot: { metadata: { revision: 'C99' } } });
    const fetched = await setup.service.getManifest('workspace', 'receiver', handover.id);
    expect(JSON.stringify(fetched.manifest)).toContain('C01');
    expect(fetched.manifestHash).toBe(handover.manifestHash);
    await expect(
      setup.service.receipt('workspace', 'author', handover.id, {
        manifestHash: handover.manifestHash,
        decision: 'ACCEPTED',
        comment: 'Not assigned',
      }),
    ).rejects.toThrow('assigned recipient');
    await expect(
      setup.service.receipt('workspace', 'receiver', handover.id, {
        manifestHash: 'wrong',
        decision: 'ACCEPTED',
        comment: 'Wrong hash',
      }),
    ).rejects.toThrow('hash');
    await setup.service.receipt('workspace', 'receiver', handover.id, {
      manifestHash: handover.manifestHash,
      decision: 'ACCEPTED',
      comment: 'Received',
    });
    await expect(
      setup.service.receipt('workspace', 'receiver', handover.id, {
        manifestHash: handover.manifestHash,
        decision: 'REJECTED',
        comment: 'Duplicate',
      }),
    ).rejects.toThrow('already acknowledged');
    expect(
      await setup.source.getRepository(InformationHandoverEntity).findOneBy({ id: handover.id }),
    ).not.toBeNull();
  });
});
