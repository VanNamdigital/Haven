import { describe, expect, it } from '@jest/globals';
import { ApprovalDeadlinesService } from './approval-deadlines.service';
import { ApprovalStepInstanceEntity } from '@entities/approval-workflow-instance.entity';

describe('approval overdue escalation', () => {
  it('enqueues one durable notification per reviewer/requester and does not repeat it', async () => {
    const step = {
      id: 'step',
      workflowInstanceId: 'approval',
      status: 'IN_PROGRESS',
      stepKey: 'quality',
      approverUserId: 'reviewer',
      dueAt: new Date('2026-10-01'),
      escalatedAt: null as Date | null,
    };
    const instance = {
      id: 'approval',
      workspaceId: 'workspace',
      startedBy: 'author',
      workflowKey: 'release',
      status: 'IN_PROGRESS',
    };
    const steps = {
      find: async () => (step.escalatedAt ? [] : [step]),
      findOne: async () => step,
      save: async () => step,
    };
    const instances = { findOne: async () => instance };
    const manager = {
      getRepository: (entity: unknown) =>
        entity === ApprovalStepInstanceEntity ? steps : instances,
      query: async () => [],
    };
    const events: Array<{ payload: { notifications: Array<{ userId: string }> } }> = [];
    const service = new ApprovalDeadlinesService(
      {
        getRepository: () => steps,
        transaction: async (action: (manager: unknown) => Promise<unknown>) => action(manager),
      } as never,
      {} as never,
      { hasEffectivePermissions: async () => true } as never,
      {
        publish: async (event: (typeof events)[number], transaction: unknown) => {
          expect(transaction).toBe(manager);
          events.push(event);
        },
      } as never,
    );
    expect(await service.processOverdue(new Date('2026-10-04'))).toBe(1);
    expect(await service.processOverdue(new Date('2026-10-05'))).toBe(0);
    expect(events).toHaveLength(1);
    expect(events[0].payload.notifications.map((notification) => notification.userId)).toEqual([
      'reviewer',
      'author',
    ]);
    expect(instance.status).toBe('IN_PROGRESS');
  });
  it('does not escalate a completed workflow', async () => {
    const step = {
      id: 'step',
      workflowInstanceId: 'approval',
      dueAt: new Date('2026-10-01'),
      status: 'IN_PROGRESS',
      escalatedAt: null,
    };
    const steps = { find: async () => [step], findOne: async () => step };
    const manager = {
      getRepository: (entity: unknown) =>
        entity === ApprovalStepInstanceEntity
          ? steps
          : { findOne: async () => ({ status: 'APPROVED' }) },
    };
    const service = new ApprovalDeadlinesService(
      {
        getRepository: () => steps,
        transaction: async (action: (manager: unknown) => Promise<unknown>) => action(manager),
      } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    expect(await service.processOverdue(new Date('2026-10-04'))).toBe(0);
  });
});
