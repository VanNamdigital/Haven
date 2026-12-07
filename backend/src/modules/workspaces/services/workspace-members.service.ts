import { WorkspaceRole } from '@common/guards/workspace-role.enum';
import { UserEntity } from '@entities/user.entity';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import { BadRequestException,ConflictException,Inject,Injectable,NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AUDIT_SINK, AuditSink } from '@platform/ports';
import { Repository } from 'typeorm';
import { AddWorkspaceMemberDto } from '../dto-add-member';
import { UpdateMemberRoleDto } from '../dto-update-member-role';
import { WorkspaceAccessService } from '../workspace-access.service';
import { WorkspaceQueryService } from './workspace-query.service';
import { WorkspaceRolesService } from './workspace-roles.service';
@Injectable()
export class WorkspaceMembersService {
private readonly adminRoles = [
    WorkspaceRole.OWNER,
    WorkspaceRole.MANAGER,
    WorkspaceRole.WORKSPACE_ADMIN,
    WorkspaceRole.SUPER_ADMIN,
  ];
constructor(@InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepository: Repository<WorkspaceMemberEntity>,
@InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
@Inject(AUDIT_SINK) private readonly auditService: AuditSink,
private readonly workspaceAccessService: WorkspaceAccessService,
private readonly queryService: WorkspaceQueryService,
private readonly rolesService: WorkspaceRolesService) {}
async leaveWorkspace(
    actor: { id: string },
    workspaceId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    const membership = await this.memberRepository.findOne({ where: { workspaceId, userId: actor.id } });
    if (!membership) {
      throw new NotFoundException({
        message: 'Workspace membership not found.',
        errorCode: 'WORKSPACE_MEMBER_NOT_FOUND',
        suggestedAction: 'Refresh workspace list and retry.',
      });
    }
    if (membership.role === WorkspaceRole.OWNER) {
      const ownerCount = await this.memberRepository.count({ where: { workspaceId, role: WorkspaceRole.OWNER } });
      if (ownerCount <= 1) {
        throw new BadRequestException({
          message: 'The last workspace owner cannot leave the workspace.',
          errorCode: 'LAST_OWNER_CONSTRAINT',
          suggestedAction: 'Transfer ownership or add another owner before leaving.',
        });
      }
    }
    await this.memberRepository.delete({ id: membership.id });
    this.workspaceAccessService.invalidate(actor.id, workspaceId);
    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.member.leave',
      resourceType: 'workspace_member',
      resourceId: membership.id,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
    });
  }

async addMember(
    actor: { id: string },
    workspaceId: string,
    body: AddWorkspaceMemberDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceMemberEntity> {
    const workspace = await this.queryService.getById(workspaceId);
    await this.rolesService.assertActorCanAssignRole(actor.id, workspaceId, body.role);
    await this.rolesService.assertValidCustomRole(workspaceId, body.role, body.customRoleId);
    const user = await this.userRepository.findOne({ where: { email: body.email.toLowerCase() } });

    if (!user) {
      throw new NotFoundException({
        message: 'User not found for the provided email.',
        errorCode: 'USER_NOT_FOUND',
        suggestedAction: 'Ensure the target user has authenticated at least once.',
      });
    }

    const exists = await this.memberRepository.findOne({
      where: {
        workspaceId,
        userId: user.id,
      },
    });

    if (exists) {
      throw new ConflictException({
        message: 'User is already a workspace member.',
        errorCode: 'WORKSPACE_MEMBER_EXISTS',
        suggestedAction: 'Update the member role instead of adding a new membership.',
      });
    }

    const created = this.memberRepository.create({
      workspaceId,
      userId: user.id,
      role: body.role,
      customRoleId: body.role === WorkspaceRole.CUSTOM ? (body.customRoleId as string) : null,
    });

    const saved = await this.memberRepository.save(created);

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.member.add',
      resourceType: 'workspace_member',
      resourceId: saved.id,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        targetUserId: user.id,
        role: body.role,
        customRoleId: created.customRoleId,
        workspaceName: workspace.name,
      },
    });

    this.workspaceAccessService.invalidate(user.id, workspaceId);
    return saved;
  }

async updateMemberRole(
    actor: { id: string },
    workspaceId: string,
    memberId: string,
    body: UpdateMemberRoleDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceMemberEntity> {
    const member = await this.memberRepository.findOne({
      where: {
        id: memberId,
        workspaceId,
      },
    });

    if (!member) {
      throw new NotFoundException({
        message: 'Workspace member not found.',
        errorCode: 'WORKSPACE_MEMBER_NOT_FOUND',
        suggestedAction: 'Refresh members list and retry.',
      });
    }

    await this.rolesService.assertActorCanUpdateMember(actor.id, workspaceId, member, body.role);
    await this.rolesService.assertValidCustomRole(workspaceId, body.role, body.customRoleId);

    if (this.adminRoles.includes(member.role) && !this.adminRoles.includes(body.role)) {
      const adminCount = await this.memberRepository.count({
        where: this.adminRoles.map((role) => ({ workspaceId, role })),
      });

      if (adminCount <= 1) {
        throw new BadRequestException({
          message: 'Cannot demote the last workspace admin.',
          errorCode: 'LAST_ADMIN_CONSTRAINT',
          suggestedAction: 'Assign another workspace admin before changing this role.',
        });
      }
    }

    member.role = body.role;
    member.customRoleId = body.role === WorkspaceRole.CUSTOM ? (body.customRoleId as string) : null;
    const saved = await this.memberRepository.save(member);

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.member.role.update',
      resourceType: 'workspace_member',
      resourceId: memberId,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: { role: body.role, customRoleId: member.customRoleId },
    });

    this.workspaceAccessService.invalidate(member.userId, workspaceId);
    return saved;
  }

async removeMember(
    actor: { id: string },
    workspaceId: string,
    memberId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> {
    const member = await this.memberRepository.findOne({
      where: {
        id: memberId,
        workspaceId,
      },
    });

    if (!member) {
      throw new NotFoundException({
        message: 'Workspace member not found.',
        errorCode: 'WORKSPACE_MEMBER_NOT_FOUND',
        suggestedAction: 'Refresh members list and retry.',
      });
    }

    await this.rolesService.assertActorCanManageExistingMember(actor.id, workspaceId, member, 'remove');

    if (this.adminRoles.includes(member.role)) {
      const adminCount = await this.memberRepository.count({
        where: this.adminRoles.map((role) => ({ workspaceId, role })),
      });

      if (adminCount <= 1) {
        throw new BadRequestException({
          message: 'Cannot remove the last workspace admin.',
          errorCode: 'LAST_ADMIN_CONSTRAINT',
          suggestedAction: 'Assign another workspace admin before removing this member.',
        });
      }
    }

    await this.memberRepository.delete({ id: memberId });

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'workspace.member.remove',
      resourceType: 'workspace_member',
      resourceId: memberId,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        removedUserId: member.userId,
      },
    });

    this.workspaceAccessService.invalidate(member.userId, workspaceId);
  }

async listMembers(workspaceId: string): Promise<WorkspaceMemberEntity[]> {
    await this.queryService.getById(workspaceId);
    return this.memberRepository.find({
      where: {
        workspaceId,
      },
      relations: ['user', 'customRole'],
      order: {
        createdAt: 'ASC',
      },
    });
  }
}
