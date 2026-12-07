import { WorkflowApprovalMode, WorkflowAssigneeType } from '@entities/enums';

/**
 * The persisted definition used by a workflow instance. It deliberately
 * contains the execution-relevant fields rather than relying on the mutable
 * workflow_steps rows after a template has been republished.
 */
export type WorkflowTemplateVersionStepSnapshot = Readonly<{
  workflowStepId: string;
  stepOrder: number;
  name: string;
  description: string;
  approvalMode: WorkflowApprovalMode;
  assigneeType: WorkflowAssigneeType;
  assigneeValue: string;
  deadlineHours: number | null;
  allowReject: boolean;
  allowRequestChanges: boolean;
  allowDelegate: boolean;
}>;

export type WorkflowTemplateVersionSnapshot = Readonly<{
  schemaVersion: 1;
  template: Readonly<{
    id: string;
    versionNumber: number;
    name: string;
    description: string;
    documentType: string | null;
  }>;
  steps: readonly WorkflowTemplateVersionStepSnapshot[];
}>;

export type WorkflowTemplateVersionSource = {
  id: string;
  name: string;
  description: string;
  documentType: string | null;
};

export type WorkflowTemplateVersionStepSource = {
  id: string;
  stepOrder: number;
  name: string;
  description: string;
  approvalMode: WorkflowApprovalMode;
  assigneeType: WorkflowAssigneeType;
  assigneeValue: string;
  deadlineHours: number | null;
  allowReject: boolean;
  allowRequestChanges: boolean;
  allowDelegate: boolean;
};

/**
 * Builds a JSON-safe snapshot. Every value is copied so subsequent mutation
 * of the live template entity or its step rows cannot alter the version.
 */
export function createWorkflowTemplateVersionSnapshot(
  template: WorkflowTemplateVersionSource,
  versionNumber: number,
  steps: readonly WorkflowTemplateVersionStepSource[],
): WorkflowTemplateVersionSnapshot {
  return {
    schemaVersion: 1,
    template: {
      id: template.id,
      versionNumber,
      name: template.name,
      description: template.description,
      documentType: template.documentType,
    },
    steps: [...steps]
      .sort((left, right) => left.stepOrder - right.stepOrder)
      .map((step) => ({
        workflowStepId: step.id,
        stepOrder: step.stepOrder,
        name: step.name,
        description: step.description,
        approvalMode: step.approvalMode,
        assigneeType: step.assigneeType,
        assigneeValue: step.assigneeValue,
        deadlineHours: step.deadlineHours,
        allowReject: step.allowReject,
        allowRequestChanges: step.allowRequestChanges,
        allowDelegate: step.allowDelegate,
      })),
  };
}

/**
 * Step IDs can be nullified when a later template revision replaces its live
 * step rows. The stable order is therefore a compatibility fallback.
 */
export function findWorkflowTemplateVersionStep(
  snapshot: WorkflowTemplateVersionSnapshot,
  workflowStepId: string | null,
  stepOrder: number,
): WorkflowTemplateVersionStepSnapshot | null {
  if (workflowStepId) {
    const byId = snapshot.steps.find((step) => step.workflowStepId === workflowStepId);
    if (byId) return byId;
  }
  return snapshot.steps.find((step) => step.stepOrder === stepOrder) ?? null;
}
