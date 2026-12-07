import { describe, expect, it } from '@jest/globals';
import { advanceApproval } from './approval-progress';
import { ApprovalExecutorService } from './approval-executor.service';
import type { ApprovalWorkflowDef } from '../presets/preset-types';
import type { ApprovalStepInstanceEntity } from '@entities/approval-workflow-instance.entity';

const definition: ApprovalWorkflowDef = {
  key: 'release',
  name: 'Release',
  slaHours: 24,
  steps: [
    { key: 'quality', name: 'Quality', order: 1, mode: 'PARALLEL', requiredApprovals: 2 },
    { key: 'coordination', name: 'Coordination', order: 1, mode: 'PARALLEL', requiredApprovals: 1 },
    {
      key: 'accept',
      name: 'Acceptance',
      order: 2,
      mode: 'SERIAL',
      requiredApprovals: 1,
      slaHours: 48,
    },
  ],
};
function rows() {
  return [
    { id: 'q1', stepKey: 'quality', status: 'IN_PROGRESS' },
    { id: 'q2', stepKey: 'quality', status: 'IN_PROGRESS' },
    { id: 'q3', stepKey: 'quality', status: 'IN_PROGRESS' },
    { id: 'c1', stepKey: 'coordination', status: 'IN_PROGRESS' },
    { id: 'a1', stepKey: 'accept', status: 'WAITING' },
  ] as ApprovalStepInstanceEntity[];
}
describe('parallel staged approval and quorum', () => {
  it('waits for every step quorum before activating the next stage', () => {
    const steps = rows();
    steps[0].status = 'APPROVED';
    steps[3].status = 'APPROVED';
    expect(advanceApproval(definition, steps)).toBe('IN_PROGRESS');
    expect(steps[4].status).toBe('WAITING');
    steps[1].status = 'APPROVED';
    const now = new Date('2026-10-04T00:00:00Z');
    expect(advanceApproval(definition, steps, now)).toBe('IN_PROGRESS');
    expect(steps[2].status).toBe('SKIPPED');
    expect(steps[4].status).toBe('IN_PROGRESS');
    expect(steps[4].dueAt?.toISOString()).toBe('2026-10-06T00:00:00.000Z');
    steps[4].status = 'APPROVED';
    expect(advanceApproval(definition, steps)).toBe('APPROVED');
  });
  it('rejects the workflow when any active reviewer rejects', () => {
    const steps = rows();
    steps[2].status = 'REJECTED';
    expect(advanceApproval(definition, steps)).toBe('REJECTED');
    expect(steps[4].status).toBe('WAITING');
  });
  it('starts all parallel first-stage reviewers and assigns deadlines', async () => {
    const instances: Record<string, unknown>[] = [];
    const steps: Record<string, unknown>[] = [];
    const instanceRepo = {
      create: (input: Record<string, unknown>) => input,
      save: async (input: Record<string, unknown>) => {
        const row = { ...input, id: 'instance' };
        instances.push(row);
        return row;
      },
    };
    const stepRepo = {
      create: (input: Record<string, unknown>) => input,
      save: async (input: Record<string, unknown>) => {
        steps.push(input);
        return input;
      },
      find: async () => steps,
    };
    const service = new ApprovalExecutorService(
      instanceRepo as never,
      stepRepo as never,
      {} as never,
    );
    await service.start({
      workspaceId: 'workspace',
      workflowKey: 'release',
      resourceType: 'FILE_VERSION',
      resourceId: 'version',
      startedBy: 'author',
      definition: {
        ...definition,
        steps: definition.steps.map((step) => ({
          ...step,
          approverUserIds: step.key === 'quality' ? ['u1', 'u2', 'u3'] : ['u4'],
        })),
      },
    });
    expect(steps.filter((step) => step.status === 'IN_PROGRESS')).toHaveLength(4);
    expect(steps.filter((step) => step.status === 'WAITING')).toHaveLength(1);
    expect(instances[0].dueAt).toBeInstanceOf(Date);
  });
  it('refuses an impossible quorum and duplicate reviewers', async () => {
    const service = new ApprovalExecutorService({} as never, {} as never, {} as never);
    await expect(
      service.start({
        workspaceId: 'workspace',
        workflowKey: 'release',
        resourceType: 'FILE_VERSION',
        resourceId: 'version',
        startedBy: 'author',
        definition: {
          ...definition,
          steps: [{ ...definition.steps[0], approverUserIds: ['u1', 'u1'], requiredApprovals: 2 }],
        },
      }),
    ).rejects.toThrow('quorum');
  });
  it('refuses assigning the requester to their own approval', async () => {
    const service = new ApprovalExecutorService({} as never, {} as never, {} as never);
    await expect(
      service.start({
        workspaceId: 'workspace',
        workflowKey: 'release',
        resourceType: 'FILE_VERSION',
        resourceId: 'version',
        startedBy: 'author',
        definition: {
          ...definition,
          preventSelfApproval: true,
          steps: [{ ...definition.steps[0], approverUserIds: ['author'], requiredApprovals: 1 }],
        },
      }),
    ).rejects.toThrow('Self approval');
  });
});
