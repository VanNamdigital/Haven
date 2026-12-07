import { WorkspaceRole } from '@common/guards/workspace-role.enum';
import { WorkspaceCustomRoleEntity } from '@entities/workspace-custom-role.entity';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import { BadRequestException,ConflictException,ForbiddenException,Inject,Injectable,NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AUDIT_SINK, AuditSink } from '@platform/ports';
import { Repository } from 'typeorm';
import { UpsertWorkspaceCustomRoleDto } from '../dto-custom-role';
import { WorkspaceAccessService } from '../workspace-access.service';
import { WorkspaceQueryService } from './workspace-query.service';
@Injectable()
export class WorkspaceRolesService {
private readonly roleRank: Record<WorkspaceRole, number> = {
    [WorkspaceRole.GUEST]: 1,
    [WorkspaceRole.VIEWER]: 2,
    [WorkspaceRole.CONTRIBUTOR]: 3,
    [WorkspaceRole.CUSTOM]: 4,
    [WorkspaceRole.EDITOR]: 4,
    [WorkspaceRole.MANAGER]: 5,
    [WorkspaceRole.WORKSPACE_ADMIN]: 6,
    [WorkspaceRole.OWNER]: 7,
    [WorkspaceRole.SUPER_ADMIN]: 8,
  };
constructor(@InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepository: Repository<WorkspaceMemberEntity>,
@InjectRepository(WorkspaceCustomRoleEntity)
    private readonly customRoleRepository: Repository<WorkspaceCustomRoleEntity>,
@Inject(AUDIT_SINK) private readonly auditService: AuditSink,
private readonly workspaceAccessService: WorkspaceAccessService,
private readonly queryService: WorkspaceQueryService) {}
async listCustomRoles(workspaceId: string): Promise<WorkspaceCustomRoleEntity[]> {
    await this.queryService.getById(workspaceId);
    return this.customRoleRepository.find({
      where: { workspaceId },
      order: { name: 'ASC' },
    });
  }

async createCustomRole(
    actor: { id: string },
    workspaceId: string,
    body: UpsertWorkspaceCustomRoleDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceCustomRoleEntity> {
    await this.queryService.getById(workspaceId);
    const duplicate = await this.customRoleRepository.findOne({ where: { workspaceId, name: body.name } });
    if (duplicate) {
      throw new ConflictException({
        message: 'Custom role name already exists in this workspace.',
        errorCode: 'CUSTOM_ROLE_EXISTS',
        suggestedAction: 'Choose a unique role name or update the existing role.',
      });
    }

    const saved = await this.customRoleRepository.save(
      this.customRoleRepository.create({
        workspaceId,
        name: body.name,
        description: body.description ?? '',
        permissions: body.permissions,
        createdBy: actor.id,
      }),
    );

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.custom_role.create',
      resourceType: 'workspace_custom_role',
      resourceId: saved.id,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        name: saved.name,
        permissions: saved.permissions,
      },
    });

    return saved;
  }

async updateCustomRole(
    actor: { id: string },
    workspaceId: string,
    roleId: string,
    body: UpsertWorkspaceCustomRoleDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceCustomRoleEntity> {
    const role = await this.customRoleRepository.findOne({ where: { id: roleId, workspaceId } });
    if (!role) {
      throw new NotFoundException({
        message: 'Custom role not found.',
        errorCode: 'CUSTOM_ROLE_NOT_FOUND',
        suggestedAction: 'Refresh custom roles and retry.',
      });
    }

    role.name = body.name;
    role.description = body.description ?? '';
    role.permissions = body.permissions;
    const saved = await this.customRoleRepository.save(role);

    const members = await this.memberRepository.find({ where: { workspaceId, customRoleId: roleId } });
    members.forEach((member) => this.workspaceAccessService.invalidate(member.userId, workspaceId));

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.custom_role.update',
      resourceType: 'workspace_custom_role',
      resourceId: saved.id,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        name: saved.name,
        permissions: saved.permissions,
      },
    });

    return saved;
  }

async deleteCustomRole(
    actor: { id: string },
    workspaceId: string,
    roleId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    const role = await this.customRoleRepository.findOne({ where: { id: roleId, workspaceId } });
    if (!role) {
      throw new NotFoundException({
        message: 'Custom role not found.',
        errorCode: 'CUSTOM_ROLE_NOT_FOUND',
        suggestedAction: 'Refresh custom roles and retry.',
      });
    }

    const assignedCount = await this.memberRepository.count({ where: { workspaceId, customRoleId: roleId } });
    if (assignedCount > 0) {
      throw new BadRequestException({
        message: 'Custom role is assigned to workspace members.',
        errorCode: 'CUSTOM_ROLE_IN_USE',
        suggestedAction: 'Move members to another role before deleting this custom role.',
      });
    }

    await this.customRoleRepository.delete({ id: roleId, workspaceId });
    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.custom_role.delete',
      resourceType: 'workspace_custom_role',
      resourceId: roleId,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
    });
  }

async assertValidCustomRole(
    workspaceId: string,
    role: WorkspaceRole,
    customRoleId?: string,
  ): Promise<void> {
    if (role !== WorkspaceRole.CUSTOM) {
      return;
    }

    if (!customRoleId) {
      throw new BadRequestException({
        message: 'customRoleId is required when assigning the custom role.',
        errorCode: 'CUSTOM_ROLE_REQUIRED',
        suggestedAction: 'Choose an existing workspace custom role.',
      });
    }

    const customRole = await this.customRoleRepository.findOne({ where: { id: customRoleId, workspaceId } });
    if (!customRole) {
      throw new NotFoundException({
        message: 'Custom role not found in this workspace.',
        errorCode: 'CUSTOM_ROLE_NOT_FOUND',
        suggestedAction: 'Refresh custom roles and retry.',
      });
    }
  }

async assertActorCanAssignRole(
    actorId: string,
    workspaceId: string,
    targetRole: WorkspaceRole,
  ): Promise<void> {
    const actorRole = await this.workspaceAccessService.getRole(actorId, workspaceId);
    if (!actorRole) {
      throw new ForbiddenException({
        message: 'You are not a member of this workspace.',
        errorCode: 'WORKSPACE_ACCESS_DENIED',
        suggestedAction: 'Join the workspace or request access from an owner.',
      });
    }

    if (targetRole === WorkspaceRole.SUPER_ADMIN && actorRole !== WorkspaceRole.SUPER_ADMIN) {
      throw new ForbiddenException({
        message: 'Only a super admin can assign the super admin role.',
        errorCode: 'ROLE_ESCALATION_DENIED',
        suggestedAction: 'Choose a lower workspace role.',
      });
    }

    if (actorRole !== WorkspaceRole.SUPER_ADMIN && this.roleRank[targetRole] >= this.roleRank[actorRole]) {
      throw new ForbiddenException({
        message: 'You cannot assign a role that is equal to or higher than your own role.',
        errorCode: 'ROLE_ESCALATION_DENIED',
        suggestedAction: 'Choose a lower workspace role or ask an owner to make this change.',
      });
    }
  }

async assertActorCanUpdateMember(
    actorId: string,
    workspaceId: string,
    member: WorkspaceMemberEntity,
    targetRole: WorkspaceRole,
  ): Promise<void> {
    await this.assertActorCanManageExistingMember(actorId, workspaceId, member, 'change');
    await this.assertActorCanAssignRole(actorId, workspaceId, targetRole);
  }

async assertActorCanManageExistingMember(
    actorId: string,
    workspaceId: string,
    member: WorkspaceMemberEntity,
    action: 'change' | 'remove',
  ): Promise<void> {
    if (actorId === member.userId) {
      return;
    }

    const actorRole = await this.workspaceAccessService.getRole(actorId, workspaceId);
    if (!actorRole) {
      throw new ForbiddenException({
        message: 'You are not a member of this workspace.',
        errorCode: 'WORKSPACE_ACCESS_DENIED',
        suggestedAction: 'Join the workspace or request access from an owner.',
      });
    }

    if (actorRole !== WorkspaceRole.SUPER_ADMIN && this.roleRank[member.role] >= this.roleRank[actorRole]) {
      throw new ForbiddenException({
        message: `You cannot ${action} a member with a role equal to or higher than your own role.`,
        errorCode: 'ROLE_ESCALATION_DENIED',
        suggestedAction: 'Ask a higher-privileged workspace owner to make this change.',
      });
    }
  }
}
