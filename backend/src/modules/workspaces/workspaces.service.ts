import { FolderEntity } from '@entities/folder.entity';
import { AuditLogEntity } from '@entities/index';
import { WorkspaceCustomRoleEntity } from '@entities/workspace-custom-role.entity';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import {
WorkspaceEntity
} from '@entities/workspace.entity';
import { Injectable } from '@nestjs/common';
import { AddWorkspaceMemberDto } from './dto-add-member';
import { CreateWorkspaceDto } from './dto-create-workspace';
import { UpsertWorkspaceCustomRoleDto } from './dto-custom-role';
import { UpdateMemberRoleDto } from './dto-update-member-role';
import { UpdateWorkspaceSettingsDto } from './dto-update-workspace-settings';
import { WorkspaceCrudService } from './services/workspace-crud.service';
import { WorkspaceMembersService } from './services/workspace-members.service';
import { WorkspaceQueryService } from './services/workspace-query.service';
import { WorkspaceQuotaService } from './services/workspace-quota.service';
import { WorkspaceRolesService } from './services/workspace-roles.service';
import { WorkspaceListQuery } from './services/workspace-service.types';
import { WorkspaceTransferService } from './services/workspace-transfer.service';
/** Compatibility facade: controllers retain the existing methods and response shapes. */
@Injectable()
export class WorkspacesService {
constructor(private readonly queryService: WorkspaceQueryService,
private readonly crudService: WorkspaceCrudService,
private readonly quotaService: WorkspaceQuotaService,
private readonly membersService: WorkspaceMembersService,
private readonly rolesService: WorkspaceRolesService,
private readonly transferService: WorkspaceTransferService) {}
async create(
    actor: { id: string; roles: string[] },
    body: CreateWorkspaceDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceEntity> { return this.crudService.create(actor, body, context); }

async listForUser(userId: string, query: WorkspaceListQuery = {}): Promise<Array<Record<string, unknown>>> { return this.queryService.listForUser(userId, query); }

async getById(workspaceId: string): Promise<WorkspaceEntity> { return this.queryService.getById(workspaceId); }

async getDetailsForUser(userId: string, workspaceId: string): Promise<Record<string, unknown>> { return this.queryService.getDetailsForUser(userId, workspaceId); }

async summaryForUser(userId: string): Promise<Record<string, unknown>> { return this.quotaService.summaryForUser(userId); }

async storageDetail(userId: string, workspaceId: string): Promise<Record<string, unknown>> { return this.quotaService.storageDetail(userId, workspaceId); }

async permissionsForUser(userId: string, workspaceId: string): Promise<Record<string, unknown>> { return this.queryService.permissionsForUser(userId, workspaceId); }

async auditLog(workspaceId: string): Promise<AuditLogEntity[]> { return this.crudService.auditLog(workspaceId); }

async updateSettings(
    actor: { id: string },
    workspaceId: string,
    body: UpdateWorkspaceSettingsDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceEntity> { return this.crudService.updateSettings(actor, workspaceId, body, context); }

async updateQuotaLimit(
    actor: { id: string },
    workspaceId: string,
    quotaLimitBytes: number | null,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<Record<string, unknown>> { return this.quotaService.updateQuotaLimit(actor, workspaceId, quotaLimitBytes, context); }

async archive(
    actor: { id: string },
    workspaceId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<Record<string, unknown>> { return this.crudService.archive(actor, workspaceId, context); }

async deleteWorkspace(
    actor: { id: string },
    workspaceId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> { return this.crudService.deleteWorkspace(actor, workspaceId, context); }

async leaveWorkspace(
    actor: { id: string },
    workspaceId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> { return this.membersService.leaveWorkspace(actor, workspaceId, context); }

async addMember(
    actor: { id: string },
    workspaceId: string,
    body: AddWorkspaceMemberDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceMemberEntity> { return this.membersService.addMember(actor, workspaceId, body, context); }

async updateMemberRole(
    actor: { id: string },
    workspaceId: string,
    memberId: string,
    body: UpdateMemberRoleDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceMemberEntity> { return this.membersService.updateMemberRole(actor, workspaceId, memberId, body, context); }

async removeMember(
    actor: { id: string },
    workspaceId: string,
    memberId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> { return this.membersService.removeMember(actor, workspaceId, memberId, context); }

async listMembers(workspaceId: string): Promise<WorkspaceMemberEntity[]> { return this.membersService.listMembers(workspaceId); }

async listCustomRoles(workspaceId: string): Promise<WorkspaceCustomRoleEntity[]> { return this.rolesService.listCustomRoles(workspaceId); }

async exportWorkspace(
    actor: { id: string },
    workspaceId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<Record<string, unknown>> { return this.transferService.exportWorkspace(actor, workspaceId, context); }

async restoreWorkspaceManifest(
    actor: { id: string; roles?: string[] },
    body: {
      name?: string;
      manifest?: {
        workspace?: Partial<WorkspaceEntity>;
        folders?: Array<Partial<FolderEntity>>;
        customRoles?: Array<Partial<WorkspaceCustomRoleEntity>>;
      };
    },
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceEntity> { return this.transferService.restoreWorkspaceManifest(actor, body, context); }

async createCustomRole(
    actor: { id: string },
    workspaceId: string,
    body: UpsertWorkspaceCustomRoleDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceCustomRoleEntity> { return this.rolesService.createCustomRole(actor, workspaceId, body, context); }

async updateCustomRole(
    actor: { id: string },
    workspaceId: string,
    roleId: string,
    body: UpsertWorkspaceCustomRoleDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<WorkspaceCustomRoleEntity> { return this.rolesService.updateCustomRole(actor, workspaceId, roleId, body, context); }

async deleteCustomRole(
    actor: { id: string },
    workspaceId: string,
    roleId: string,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<void> { return this.rolesService.deleteCustomRole(actor, workspaceId, roleId, context); }
}
