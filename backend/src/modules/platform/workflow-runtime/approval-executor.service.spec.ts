import { describe, expect, it } from '@jest/globals';
import { ApprovalExecutorService } from './approval-executor.service';

describe('ApprovalExecutorService', () => {
  it('keeps an e-sign-required approval pending until the envelope is signed', async () => {
    const instance = {
      id: 'approval-1',
      workflowKey: 'publish',
      definitionSnapshot: {
        steps: [{ key: 'approve', order: 1, eSignRequired: true }],
        eSignHook: { provider: 'docusign' },
      },
      status: 'IN_PROGRESS',
    };
    const step = {
      id: 'step-1',
      workflowInstanceId: 'approval-1',
      stepKey: 'approve',
      status: 'IN_PROGRESS',
      eSignEnvelopeId: null as string | null,
    };
    let instanceSaved = false;
    const instanceRepo = {
      create(value: Record<string, unknown>) { return value; },
      async save(value: Record<string, unknown>) { instanceSaved = true; return value; },
      async findOne() { return instance; },
      async find() { return [instance]; },
    };
    const stepRepo = {
      async update() { return { affected: 1 }; },
      create(value: Record<string, unknown>) { return value; },
      async save(value: Record<string, unknown>) { return value; },
      async findOne() { return step; },
      async find() { return [step]; },
    };
    const esign = {
      async createEnvelopeForResource() { return { id: 'envelope-1', status: 'SENT' }; },
    };
    const service = new ApprovalExecutorService(
      instanceRepo as never,
      stepRepo as never,
      esign as never,
    );

    const result = await service.decide({
      instanceId: 'approval-1',
      stepId: 'step-1',
      decision: 'APPROVED',
      approverUserId: 'manager-1',
    });

    expect(result.status).toBe('IN_PROGRESS');
    expect(step.status).toBe('IN_PROGRESS');
    expect(step.eSignEnvelopeId).toBe('envelope-1');
    expect(instanceSaved).toBe(false);
  });
});
