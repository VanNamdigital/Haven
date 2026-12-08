import { ForbiddenException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { ApprovalStepDef } from '../presets/preset-types';

/** Party responsibility supplements workspace/ACL permissions; it never grants access. */
export async function eligiblePartyReviewers(
  manager: EntityManager | undefined,
  workspaceId: string,
  step: ApprovalStepDef,
  snapshot: Record<string, unknown> | null,
): Promise<Set<string> | null> {
  if (!step.approverInformationRoles?.length && !step.restrictToTaskTeam) return null;
  if (!manager) return new Set();
  const metadata = snapshot?.metadata as Record<string, unknown> | undefined;
  const rows: Array<{ userId: string }> = await manager.query(
    `SELECT DISTINCT tm.user_id AS "userId" FROM project_team_members tm
     JOIN project_teams t ON t.id=tm.team_id AND t.workspace_id=tm.workspace_id AND t.is_active=true
     JOIN project_organizations o ON o.id=t.organization_id AND o.workspace_id=t.workspace_id AND o.is_active=true
     JOIN workspace_members wm ON wm.workspace_id=tm.workspace_id AND wm.user_id=tm.user_id
     WHERE tm.workspace_id=$1 AND ($2::text[] IS NULL OR o.information_role=ANY($2::text[]))
     AND ($3::text IS NULL OR t.code=$3)`,
    [
      workspaceId,
      step.approverInformationRoles?.length ? step.approverInformationRoles : null,
      step.restrictToTaskTeam ? String(metadata?.task_team ?? '') : null,
    ],
  );
  return new Set(rows.map((row) => row.userId));
}

export async function assertPartyReviewer(
  manager: EntityManager | undefined,
  workspaceId: string,
  step: ApprovalStepDef | undefined,
  snapshot: Record<string, unknown> | null,
  userId: string,
): Promise<void> {
  if (!step)
    throw new ForbiddenException({
      errorCode: 'APPROVAL_PARTY_ROLE_REQUIRED',
      message: 'Approval step definition is missing.',
    });
  const eligible = await eligiblePartyReviewers(manager, workspaceId, step, snapshot);
  if (eligible && !eligible.has(userId))
    throw new ForbiddenException({
      errorCode: 'APPROVAL_PARTY_ROLE_REQUIRED',
      message:
        'Reviewer must belong to the active project organization and task team assigned to this approval step.',
    });
}
