import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { Permission } from '@common/decorators/permissions.decorator';
import { SpecialAccessRequestEntity, UserEntity, WorkspaceEntity } from '@entities/index';
import { SpecialAccessStatus, SpecialAccessTargetType } from '@entities/enums';
import { AuditService } from '@modules/audit/audit.service';
import {
  ApproveSpecialAccessRequestDto,
  CreateSpecialAccessRequestDto,
  ListSpecialAccessRequestsDto,
  RevokeSpecialAccessRequestDto,
} from './dto-special-access';

const OWNER_ONLY_PERSONAL_PERMISSIONS = new Set<Permission>([
  Permission.UPLOAD,
  Permission.EDIT,
  Permission.DELETE,
  Permission.SHARE,
  Permission.VERSION_MANAGEMENT,
  Permission.WORKSPACE_ADMIN,
]);

@Injectable()
export class AdminGovernanceService {
  constructor(
    @InjectRepository(SpecialAccessRequestEntity)
    private readonly specialAccessRepository: Repository<SpecialAccessRequestEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    private readonly auditService: AuditService,
  ) {}

  private assertSuperAdmin(actor: { roles?: string[] }): void {
    if (actor.roles?.includes('super_admin')) {
      return;
    }

    throw new ForbiddenException({
      message: 'Only super admins can manage special access.',
      errorCode: 'SUPER_ADMIN_REQUIRED',
      suggestedAction: 'Use a super admin account to perform this operation.',
    });
  }

  assertCanManage(actor: { roles?: string[] }): void {
    this.assertSuperAdmin(actor);
  }

  private normalizePermissions(permissions: Permission[]): Permission[] {
    const unique = Array.from(new Set(permissions));
    if (unique.length === 0) {
      throw new BadRequestException({
        message: 'At least one permission is required.',
        errorCode: 'SPECIAL_ACCESS_PERMISSION_REQUIRED',
        suggestedAction: 'Choose the personal-data permissions that require temporary access.',
      });
    }

    const invalid = unique.filter((permission) => !OWNER_ONLY_PERSONAL_PERMISSIONS.has(permission));
    if (invalid.length > 0) {
      throw new BadRequestException({
        message: 'Special access can only grant personal-data write/admin permissions.',
        errorCode: 'SPECIAL_ACCESS_PERMISSION_NOT_ALLOWED',
        details: { invalid },
        suggestedAction: 'Request upload, edit, delete, share, version management, or workspace admin only.',
      });
    }

    return unique;
  }

  async createRequest(
    actor: { id: string; roles?: string[] },
    body: CreateSpecialAccessRequestDto,
  ): Promise<SpecialAccessRequestEntity> {
    this.assertSuperAdmin(actor);
    const permissions = this.normalizePermissions(body.permissions);

    if (body.targetType === SpecialAccessTargetType.USER) {
      if (!body.targetUserId || body.targetWorkspaceId) {
        throw new BadRequestException({
          message: 'User special access requires targetUserId and no targetWorkspaceId.',
          errorCode: 'SPECIAL_ACCESS_TARGET_INVALID',
        });
      }
      await this.assertUserExists(body.targetUserId);
    }

    if (body.targetType === SpecialAccessTargetType.WORKSPACE) {
      if (!body.targetWorkspaceId) {
        throw new BadRequestException({
          message: 'Workspace special access requires targetWorkspaceId.',
          errorCode: 'SPECIAL_ACCESS_TARGET_INVALID',
        });
      }
      await this.assertWorkspaceExists(body.targetWorkspaceId);
    }

    const request = await this.specialAccessRepository.save(this.specialAccessRepository.create({
      requesterId: actor.id,
      targetType: body.targetType,
      targetUserId: body.targetType === SpecialAccessTargetType.USER ? body.targetUserId ?? null : null,
      targetWorkspaceId: body.targetType === SpecialAccessTargetType.WORKSPACE ? body.targetWorkspaceId ?? null : null,
      permissions,
      requestReason: body.reason.trim(),
      status: SpecialAccessStatus.REQUESTED,
    }));

    await this.auditService.log({
      workspaceId: request.targetWorkspaceId,
      userId: actor.id,
      action: 'admin.special_access.request',
      resourceType: 'special_access_request',
      resourceId: request.id,
      details: this.auditDetails(request),
    });

    return request;
  }

  async approveRequest(
    actor: { id: string; roles?: string[] },
    requestId: string,
    body: ApproveSpecialAccessRequestDto,
  ): Promise<SpecialAccessRequestEntity> {
    this.assertSuperAdmin(actor);
    const request = await this.findRequestOrThrow(requestId);
    if (request.status !== SpecialAccessStatus.REQUESTED && request.status !== SpecialAccessStatus.APPROVED) {
      throw new BadRequestException({
        message: 'Only requested or approved special access can be approved.',
        errorCode: 'SPECIAL_ACCESS_STATUS_INVALID',
      });
    }

    const expiresAt = new Date(body.expiresAt);
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date()) {
      throw new BadRequestException({
        message: 'Special access expiry must be in the future.',
        errorCode: 'SPECIAL_ACCESS_EXPIRY_INVALID',
      });
    }

    request.permissions = body.permissions ? this.normalizePermissions(body.permissions) : request.permissions;
    request.status = SpecialAccessStatus.APPROVED;
    request.approverId = actor.id;
    request.approvedAt = new Date();
    request.expiresAt = expiresAt;
    request.approvalReason = body.reason?.trim() || null;
    request.revokedAt = null;
    request.revokedBy = null;
    request.revokeReason = null;
    const saved = await this.specialAccessRepository.save(request);

    await this.auditService.log({
      workspaceId: saved.targetWorkspaceId,
      userId: actor.id,
      action: 'admin.special_access.approve',
      resourceType: 'special_access_request',
      resourceId: saved.id,
      details: this.auditDetails(saved),
    });

    return saved;
  }

  async revokeRequest(
    actor: { id: string; roles?: string[] },
    requestId: string,
    body: RevokeSpecialAccessRequestDto,
  ): Promise<SpecialAccessRequestEntity> {
    this.assertSuperAdmin(actor);
    const request = await this.findRequestOrThrow(requestId);
    if (request.status === SpecialAccessStatus.REVOKED) {
      return request;
    }

    request.status = SpecialAccessStatus.REVOKED;
    request.revokedBy = actor.id;
    request.revokedAt = new Date();
    request.revokeReason = body.reason?.trim() || null;
    const saved = await this.specialAccessRepository.save(request);

    await this.auditService.log({
      workspaceId: saved.targetWorkspaceId,
      userId: actor.id,
      action: 'admin.special_access.revoke',
      resourceType: 'special_access_request',
      resourceId: saved.id,
      details: this.auditDetails(saved),
    });

    return saved;
  }

  async listRequests(
    actor: { roles?: string[] },
    query: ListSpecialAccessRequestsDto,
  ): Promise<SpecialAccessRequestEntity[]> {
    this.assertSuperAdmin(actor);
    const where: FindOptionsWhere<SpecialAccessRequestEntity> = {};
    if (query.status) {
      where.status = query.status;
    }
    if (query.targetUserId) {
      where.targetUserId = query.targetUserId;
    }
    if (query.targetWorkspaceId) {
      where.targetWorkspaceId = query.targetWorkspaceId;
    }
    if (query.requesterId) {
      where.requesterId = query.requesterId;
    }

    return this.specialAccessRepository.find({
      where,
      order: { createdAt: 'DESC' },
      take: 500,
    });
  }

  private async assertUserExists(userId: string): Promise<void> {
    const exists = await this.userRepository.exist({ where: { id: userId } });
    if (!exists) {
      throw new NotFoundException({
        message: 'Target user was not found.',
        errorCode: 'TARGET_USER_NOT_FOUND',
      });
    }
  }

  private async assertWorkspaceExists(workspaceId: string): Promise<void> {
    const exists = await this.workspaceRepository.exist({ where: { id: workspaceId } });
    if (!exists) {
      throw new NotFoundException({
        message: 'Target workspace was not found.',
        errorCode: 'TARGET_WORKSPACE_NOT_FOUND',
      });
    }
  }

  private async findRequestOrThrow(requestId: string): Promise<SpecialAccessRequestEntity> {
    const request = await this.specialAccessRepository.findOne({ where: { id: requestId } });
    if (!request) {
      throw new NotFoundException({
        message: 'Special access request was not found.',
        errorCode: 'SPECIAL_ACCESS_NOT_FOUND',
      });
    }

    return request;
  }

  private auditDetails(request: SpecialAccessRequestEntity): Record<string, unknown> {
    return {
      status: request.status,
      targetType: request.targetType,
      targetUserId: request.targetUserId,
      targetWorkspaceId: request.targetWorkspaceId,
      permissions: request.permissions,
      expiresAt: request.expiresAt?.toISOString() ?? null,
      requesterId: request.requesterId,
      approverId: request.approverId,
      revokedBy: request.revokedBy,
    };
  }
}
