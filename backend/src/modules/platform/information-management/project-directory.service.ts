import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import {
  ProjectOrganizationEntity,
  ProjectTeamEntity,
  ProjectTeamMemberEntity,
  WorkspaceEntity,
  WorkspaceMemberEntity,
} from '@entities/index';
import { Permission } from '@common/decorators/permissions.decorator';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { AUDIT_SINK, type AuditSink } from '@platform/ports';
import { PresetEngineResolver } from '../presets/preset-engine-resolver.service';
import type { InformationRole } from '../presets/preset-contract-validation';

export type OrganizationInput = { code: string; name: string; projectRole: string; informationRole?: InformationRole };
export type TeamInput = { organizationId: string; code: string; name: string; discipline: string };

@Injectable()
export class ProjectDirectoryService {
  constructor(
    private readonly db: DataSource,
    private readonly access: WorkspaceAccessService,
    private readonly resolver: PresetEngineResolver,
    @Inject(AUDIT_SINK) private readonly audit: AuditSink,
  ) {}
  private async authorize(workspaceId: string, actorId: string, write = false) {
    if (
      !(await this.access.hasEffectivePermissions(actorId, workspaceId, [
        write ? Permission.WORKSPACE_ADMIN : Permission.VIEW,
      ]))
    )
      throw new ForbiddenException();
    if (!(await this.resolver.resolve(workspaceId)).informationManagement?.enabled)
      throw new BadRequestException({
        errorCode: 'PROJECT_DIRECTORY_DISABLED',
        message: 'Apply an information-management preset before configuring project participants.',
      });
  }
  private async mutation<T>(
    workspaceId: string,
    actorId: string,
    action: string,
    change: (manager: EntityManager) => Promise<T>,
  ) {
    await this.authorize(workspaceId, actorId, true);
    return this.db.transaction(async (manager) => {
      await manager
        .getRepository(WorkspaceEntity)
        .findOneOrFail({ where: { id: workspaceId }, lock: { mode: 'pessimistic_write' } });
      const result = await change(manager);
      const record = result as unknown as Record<string, unknown>;
      const details = Object.fromEntries(
        [
          'id',
          'code',
          'name',
          'projectRole',
          'informationRole',
          'organizationId',
          'discipline',
          'isActive',
          'teamId',
          'userIds',
        ]
          .filter((key) => record[key] !== undefined)
          .map((key) => [key, record[key]]),
      );
      await this.audit.log(
        {
          workspaceId,
          userId: actorId,
          action,
          resourceType: 'project_directory',
          resourceId: String(record.id ?? record.teamId ?? workspaceId),
          details,
        },
        manager,
      );
      return result;
    });
  }
  async overview(workspaceId: string, actorId: string) {
    await this.authorize(workspaceId, actorId);
    const [organizations, teams, members, canManage] = await Promise.all([
      this.db
        .getRepository(ProjectOrganizationEntity)
        .find({ where: { workspaceId }, order: { code: 'ASC' } }),
      this.db
        .getRepository(ProjectTeamEntity)
        .find({ where: { workspaceId }, order: { code: 'ASC' } }),
      this.db.query(
        `SELECT tm.team_id AS "teamId", tm.user_id AS "userId", u.name, u.email, wm.role
        FROM project_team_members tm JOIN workspace_members wm ON wm.workspace_id=tm.workspace_id AND wm.user_id=tm.user_id
        JOIN users u ON u.id=tm.user_id WHERE tm.workspace_id=$1 ORDER BY u.name`,
        [workspaceId],
      ) as Promise<
        Array<{ teamId: string; userId: string; name: string; email: string; role: string }>
      >,
      this.access.hasEffectivePermissions(actorId, workspaceId, [Permission.WORKSPACE_ADMIN]),
    ]);
    return {
      organizations,
      teams: teams.map((team) => ({
        ...team,
        members: members.filter((member) => member.teamId === team.id),
      })),
      canManage,
    };
  }
  createOrganization(workspaceId: string, actorId: string, input: OrganizationInput) {
    return this.mutation(workspaceId, actorId, 'project.organization.create', async (manager) => {
      const repo = manager.getRepository(ProjectOrganizationEntity);
      const code = input.code.trim().toUpperCase();
      if (await repo.existsBy({ workspaceId, code }))
        throw new ConflictException('Organization code already exists in this project.');
      return repo.save(
        repo.create({
          workspaceId,
          code,
          name: input.name.trim(),
          projectRole: input.projectRole.trim(),
          informationRole: input.informationRole ?? null,
        }),
      );
    });
  }
  updateOrganization(
    workspaceId: string,
    actorId: string,
    id: string,
    patch: { name?: string; projectRole?: string; informationRole?: InformationRole; isActive?: boolean },
  ) {
    return this.mutation(workspaceId, actorId, 'project.organization.update', async (manager) => {
      const repo = manager.getRepository(ProjectOrganizationEntity);
      const row = await repo.findOneBy({ workspaceId, id });
      if (!row) throw new NotFoundException('Organization not found in this project.');
      return repo.save(Object.assign(row, patch));
    });
  }
  createTeam(workspaceId: string, actorId: string, input: TeamInput) {
    return this.mutation(workspaceId, actorId, 'project.team.create', async (manager) => {
      if (
        !(await manager
          .getRepository(ProjectOrganizationEntity)
          .existsBy({ workspaceId, id: input.organizationId, isActive: true }))
      )
        throw new BadRequestException('Select an active organization in this project.');
      const repo = manager.getRepository(ProjectTeamEntity);
      const code = input.code.trim().toUpperCase();
      if (await repo.existsBy({ workspaceId, code }))
        throw new ConflictException('Team code already exists in this project.');
      return repo.save(
        repo.create({
          ...input,
          workspaceId,
          code,
          name: input.name.trim(),
          discipline: input.discipline.trim(),
        }),
      );
    });
  }
  updateTeam(
    workspaceId: string,
    actorId: string,
    id: string,
    patch: { name?: string; discipline?: string; isActive?: boolean },
  ) {
    return this.mutation(workspaceId, actorId, 'project.team.update', async (manager) => {
      const repo = manager.getRepository(ProjectTeamEntity);
      const row = await repo.findOneBy({ workspaceId, id });
      if (!row) throw new NotFoundException('Team not found in this project.');
      return repo.save(Object.assign(row, patch));
    });
  }
  setMembers(workspaceId: string, actorId: string, teamId: string, userIds: string[]) {
    return this.mutation(workspaceId, actorId, 'project.team.members.update', async (manager) => {
      const team = await manager
        .getRepository(ProjectTeamEntity)
        .findOneBy({ workspaceId, id: teamId, isActive: true });
      if (
        !team ||
        !(await manager
          .getRepository(ProjectOrganizationEntity)
          .existsBy({ workspaceId, id: team.organizationId, isActive: true }))
      )
        throw new BadRequestException('Select an active team and organization in this project.');
      const unique = [...new Set(userIds)];
      if (
        unique.length &&
        (await manager
          .getRepository(WorkspaceMemberEntity)
          .countBy({ workspaceId, userId: In(unique) })) !== unique.length
      )
        throw new BadRequestException({
          errorCode: 'PROJECT_TEAM_MEMBER_INVALID',
          message: 'Invite every selected user to this workspace before adding them to a team.',
        });
      const repo = manager.getRepository(ProjectTeamMemberEntity);
      await repo.delete({ workspaceId, teamId });
      if (unique.length)
        await repo.save(unique.map((userId) => repo.create({ workspaceId, teamId, userId })));
      return { teamId, userIds: unique };
    });
  }
}
