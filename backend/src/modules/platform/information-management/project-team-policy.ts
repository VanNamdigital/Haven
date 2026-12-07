import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ProjectOrganizationEntity,
  ProjectTeamEntity,
  ProjectTeamMemberEntity,
} from '@entities/index';

export async function assertProjectTeam(
  manager: EntityManager,
  workspaceId: string,
  code: unknown,
  responsibleUserId?: string,
): Promise<void> {
  const team =
    typeof code === 'string'
      ? await manager
          .getRepository(ProjectTeamEntity)
          .findOneBy({ workspaceId, code, isActive: true })
      : null;
  if (
    !team ||
    !(await manager
      .getRepository(ProjectOrganizationEntity)
      .existsBy({ workspaceId, id: team.organizationId, isActive: true }))
  ) {
    throw new BadRequestException({
      errorCode: 'PROJECT_TEAM_REQUIRED',
      message: 'Select an active registered task team in this project.',
      suggestedAction:
        'Configure the project organization and discipline team, then use its code in task_team and the delivery plan.',
    });
  }
  if (
    responsibleUserId &&
    !(await manager
      .getRepository(ProjectTeamMemberEntity)
      .existsBy({ workspaceId, teamId: team.id, userId: responsibleUserId }))
  ) {
    throw new BadRequestException({
      errorCode: 'PROJECT_TEAM_RESPONSIBILITY_INVALID',
      message: 'The responsible user must belong to the selected project team.',
      suggestedAction:
        'Add the responsible workspace member to this team or choose another responsible member.',
    });
  }
}
