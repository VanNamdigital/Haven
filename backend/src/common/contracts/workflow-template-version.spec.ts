import { describe, expect, test } from '@jest/globals';
import { WorkflowApprovalMode, WorkflowAssigneeType } from '@entities/enums';
import {
  createWorkflowTemplateVersionSnapshot,
  findWorkflowTemplateVersionStep,
} from './workflow-template-version';

const sourceTemplate = {
  id: 'template-vacancy',
  name: 'Design approval',
  description: 'Original definition',
  documentType: 'Drawing',
};

const sourceSteps = [
  {
    id: 'step-2',
    stepOrder: 2,
    name: 'Approve',
    description: 'Final approver',
    approvalMode: WorkflowApprovalMode.SINGLE,
    assigneeType: WorkflowAssigneeType.USER,
    assigneeValue: 'user-2',
    deadlineHours: 24,
    allowReject: true,
    allowRequestChanges: true,
    allowDelegate: false,
  },
  {
    id: 'step-1',
    stepOrder: 1,
    name: 'Review',
    description: 'Initial reviewer',
    approvalMode: WorkflowApprovalMode.SINGLE,
    assigneeType: WorkflowAssigneeType.USER,
    assigneeValue: 'user-1',
    deadlineHours: null,
    allowReject: true,
    allowRequestChanges: false,
    allowDelegate: true,
  },
];

describe('workflow template version snapshot', () => {
  test('copies and orders the published definition independently of live objects', () => {
    const template = { ...sourceTemplate };
    const steps = sourceSteps.map((step) => ({ ...step }));
    const snapshot = createWorkflowTemplateVersionSnapshot(template, 1, steps);
    template.name = 'Changed after publish';
    steps[0].name = 'Changed step';

    expect(snapshot.template).toMatchObject({ name: 'Design approval', versionNumber: 1 });
    expect(snapshot.steps.map((step) => step.workflowStepId)).toEqual(['step-1', 'step-2']);
    expect(snapshot.steps[1].name).toBe('Approve');
  });

  test('resolves historical steps by ID and falls back to immutable order', () => {
    const snapshot = createWorkflowTemplateVersionSnapshot(sourceTemplate, 3, sourceSteps);

    expect(findWorkflowTemplateVersionStep(snapshot, 'step-2', 1)?.name).toBe('Approve');
    expect(findWorkflowTemplateVersionStep(snapshot, null, 1)?.name).toBe('Review');
    expect(findWorkflowTemplateVersionStep(snapshot, null, 99)).toBeNull();
  });
});
