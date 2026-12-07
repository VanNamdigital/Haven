import type { ApprovalWorkflowDef } from '../presets/preset-types';
import type { ApprovalStepInstanceEntity } from '@entities/approval-workflow-instance.entity';

export function deadline(hours: number | undefined, now = new Date()): Date | null {
  return hours && hours > 0 ? new Date(now.getTime() + hours * 3_600_000) : null;
}

/** Steps sharing an order form a stage. Every step quorum must pass before the next stage. */
export function advanceApproval(
  definition: ApprovalWorkflowDef,
  rows: ApprovalStepInstanceEntity[],
  now = new Date(),
): 'APPROVED' | 'REJECTED' | 'IN_PROGRESS' {
  const ordered = [...definition.steps].sort((a, b) => a.order - b.order);
  if (rows.some((row) => row.status === 'REJECTED')) return 'REJECTED';
  for (const order of [...new Set(ordered.map((step) => step.order))]) {
    let stageComplete = true;
    for (const step of ordered.filter((item) => item.order === order)) {
      const group = rows.filter((row) => row.stepKey === step.key);
      const required = step.requiredApprovals ?? 1;
      if (group.filter((row) => row.status === 'APPROVED').length >= required) {
        for (const row of group.filter((item) =>
          ['WAITING', 'PENDING', 'IN_PROGRESS'].includes(item.status),
        ))
          row.status = 'SKIPPED';
      } else {
        stageComplete = false;
        for (const row of group.filter((item) => item.status === 'WAITING')) {
          row.status = 'IN_PROGRESS';
          row.dueAt = deadline(step.slaHours ?? definition.slaHours, now);
        }
      }
    }
    if (!stageComplete) return 'IN_PROGRESS';
  }
  return 'APPROVED';
}
