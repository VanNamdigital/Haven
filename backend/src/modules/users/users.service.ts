import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { UserEntity } from '@entities/user.entity';
import { FolderEntity, WorkspaceEntity, WorkspaceMemberEntity } from '@entities/index';
import { WorkspaceType } from '@entities/enums';
import { WorkspaceRole } from '@common/guards/workspace-role.enum';
import { UserAccountStatus } from '@entities/enums';
import { AuditService } from '@modules/audit/audit.service';
import {
  CreateAdminUserDto,
  ImportUsersDto,
  ResetUserPasswordDto,
  TransferUserOwnershipDto,
  UpdateUserQuotaDto,
  UpdateUserStatusDto,
} from './dto-admin-users';
import { KeycloakAdminService, KeycloakSession } from './keycloak-admin.service';
import { SessionsService } from './sessions.service';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';

const ALLOWED_DEFAULT_VIEWS = new Set(['list', 'grid']);
const ALLOWED_NOTIFICATION_KEYS = new Set(['security', 'sharing', 'jobs', 'comments', 'approvals']);

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepository: Repository<WorkspaceMemberEntity>,
    @InjectRepository(FolderEntity)
    private readonly folderRepository: Repository<FolderEntity>,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
    private readonly keycloakAdminService: KeycloakAdminService,
    private readonly sessionsService: SessionsService,
    private readonly storagePoolsService: StoragePoolsService,
  ) {}

  async findById(id: string): Promise<UserEntity> {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException({
        message: 'User not found.',
        errorCode: 'USER_NOT_FOUND',
        suggestedAction: 'Re-authenticate and retry.',
      });
    }
    return user;
  }

  async findByKeycloakId(keycloakId: string): Promise<UserEntity | null> {
    return this.userRepository.findOne({ where: { keycloakId } });
  }

  async upsertUser(input: { keycloakId: string; email: string; name: string }): Promise<UserEntity> {
    const quota = this.configService.getOrThrow<number>('app.defaultStorageQuotaBytes');
    const existing = await this.findByKeycloakId(input.keycloakId);
    if (existing) {
      // Identity synchronization must not overwrite a concurrent admin lock,
      // preferences/quota change or account deactivation with a stale entity.
      await this.userRepository.update(existing.id, { email: input.email.toLowerCase(), name: input.name });
      const savedExisting = await this.userRepository.findOneByOrFail({ id: existing.id });
      await this.storagePoolsService.getOrCreatePersonalPool(savedExisting.id);
      await this.ensurePersonalWorkspace(savedExisting);
      return savedExisting;
    }

    await this.userRepository.upsert({
      keycloakId: input.keycloakId,
      email: input.email,
      name: input.name,
      storageQuotaBytes: String(quota),
      preferences: {},
    }, ['keycloakId']);

    const user = await this.findByKeycloakId(input.keycloakId) as UserEntity;
    await this.storagePoolsService.getOrCreatePersonalPool(user.id);
    await this.ensurePersonalWorkspace(user);
    return user;
  }

  assertActiveForLogin(user: UserEntity): void {
    if (user.status === UserAccountStatus.ACTIVE) {
      return;
    }

    throw new ForbiddenException({
      message: user.status === UserAccountStatus.LOCKED
        ? 'User account is locked.'
        : 'User account is deactivated.',
      errorCode: user.status === UserAccountStatus.LOCKED ? 'USER_LOCKED' : 'USER_DEACTIVATED',
      suggestedAction: 'Contact your administrator.',
    });
  }

  private assertSuperAdmin(actor: { roles?: string[] }): void {
    if (actor.roles?.includes('super_admin')) {
      return;
    }

    throw new ForbiddenException({
      message: 'Only super admins can manage users.',
      errorCode: 'SUPER_ADMIN_REQUIRED',
      suggestedAction: 'Use a super admin account to perform this operation.',
    });
  }

  async listUsers(actor: { roles?: string[] }): Promise<UserEntity[]> {
    this.assertSuperAdmin(actor);
    return this.userRepository.find({
      order: { createdAt: 'DESC' },
      take: 500,
    });
  }

  async importUsers(
    actor: { id: string; roles?: string[] },
    body: ImportUsersDto,
  ): Promise<{ total: number; succeeded: Array<{ userId: string; email: string }>; failed: Array<{ email: string; error: string }> }> {
    this.assertSuperAdmin(actor);
    const succeeded: Array<{ userId: string; email: string }> = [];
    const failed: Array<{ email: string; error: string }> = [];

    for (const item of body.users) {
      try {
        const keycloakId = item.keycloakId ?? (await this.keycloakAdminService.createUser({
          email: item.email,
          name: item.name,
          password: item.password,
          temporaryPassword: true,
        })).id;
        const user = await this.upsertUser({
          keycloakId,
          email: item.email,
          name: item.name,
        });
        if (item.teamId) {
          user.teamId = item.teamId;
          await this.userRepository.save(user);
        }
        succeeded.push({ userId: user.id, email: user.email });
      } catch (error) {
        failed.push({ email: item.email, error: error instanceof Error ? error.message : 'Import failed.' });
      }
    }

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.user.import',
      resourceType: 'user',
      resourceId: 'bulk',
      details: {
        total: body.users.length,
        succeeded: succeeded.length,
        failed: failed.length,
      },
    });

    return { total: body.users.length, succeeded, failed };
  }

  async createUser(
    actor: { id: string; roles?: string[] },
    body: CreateAdminUserDto,
  ): Promise<UserEntity> {
    this.assertSuperAdmin(actor);
    const keycloak = body.keycloakId
      ? { id: body.keycloakId }
      : await this.keycloakAdminService.createUser({
        email: body.email,
        name: body.name,
        password: body.password,
        temporaryPassword: body.temporaryPassword ?? true,
      });
    const user = await this.upsertUser({
      keycloakId: keycloak.id,
      email: body.email,
      name: body.name,
    });
    if (body.teamId) {
      user.teamId = body.teamId;
      await this.userRepository.save(user);
    }

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.user.create',
      resourceType: 'user',
      resourceId: user.id,
      details: {
        email: user.email,
        keycloakId: user.keycloakId,
        createdInKeycloak: !body.keycloakId,
      },
    });

    return user;
  }

  async updateStatus(
    actor: { id: string; roles?: string[] },
    userId: string,
    body: UpdateUserStatusDto,
  ): Promise<UserEntity> {
    this.assertSuperAdmin(actor);
    const user = await this.findById(userId);
    user.status = body.status;
    user.lockedAt = body.status === UserAccountStatus.LOCKED ? new Date() : null;
    user.deactivatedAt = body.status === UserAccountStatus.DEACTIVATED ? new Date() : null;
    const saved = await this.userRepository.save(user);

    if (body.status === UserAccountStatus.DEACTIVATED || body.status === UserAccountStatus.LOCKED) {
      await this.sessionsService.revokeAllUserSessions(userId);
    }

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: `admin.user.${body.status}`,
      resourceType: 'user',
      resourceId: userId,
      details: {
        email: user.email,
        status: body.status,
      },
    });

    return saved;
  }

  async updateQuota(
    actor: { id: string; roles?: string[] },
    userId: string,
    body: UpdateUserQuotaDto,
  ): Promise<UserEntity> {
    this.assertSuperAdmin(actor);
    const user = await this.findById(userId);
    const pool = await this.storagePoolsService.setPersonalQuota(userId, body.storageQuotaBytes);
    user.storageQuotaBytes = pool.quotaBytes;
    user.storageUsedBytes = pool.usedBytes;
    user.teamId = body.teamId === undefined ? user.teamId : body.teamId;
    user.teamQuotaBytes = body.teamQuotaBytes === undefined ? user.teamQuotaBytes : String(body.teamQuotaBytes);
    const saved = await this.userRepository.save(user);

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.user.quota.update',
      resourceType: 'user',
      resourceId: userId,
      details: {
        storageQuotaBytes: user.storageQuotaBytes,
        teamId: user.teamId,
        teamQuotaBytes: user.teamQuotaBytes,
      },
    });

    return saved;
  }

  async transferOwnership(
    actor: { id: string; roles?: string[] },
    userId: string,
    body: TransferUserOwnershipDto,
  ): Promise<{ transferredWorkspaces: number }> {
    this.assertSuperAdmin(actor);
    await this.findById(userId);
    await this.findById(body.targetUserId);

    const ownedMemberships = await this.memberRepository.find({
      where: { userId, role: WorkspaceRole.OWNER },
    });

    let transferredWorkspaces = 0;
    for (const membership of ownedMemberships) {
      let target = await this.memberRepository.findOne({
        where: {
          workspaceId: membership.workspaceId,
          userId: body.targetUserId,
        },
      });
      if (!target) {
        target = this.memberRepository.create({
          workspaceId: membership.workspaceId,
          userId: body.targetUserId,
          role: WorkspaceRole.OWNER,
        });
      }
      target.role = WorkspaceRole.OWNER;
      await this.memberRepository.save(target);
      membership.role = WorkspaceRole.MANAGER;
      await this.memberRepository.save(membership);
      transferredWorkspaces += 1;
    }

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.user.transfer_ownership',
      resourceType: 'user',
      resourceId: userId,
      details: {
        targetUserId: body.targetUserId,
        transferredWorkspaces,
      },
    });

    return { transferredWorkspaces };
  }

  async resetPassword(
    actor: { id: string; roles?: string[] },
    userId: string,
    body: ResetUserPasswordDto,
  ): Promise<{ ok: true }> {
    this.assertSuperAdmin(actor);
    const user = await this.findById(userId);
    await this.keycloakAdminService.resetPassword(user.keycloakId, body.password, body.temporary ?? true);

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.user.password.reset',
      resourceType: 'user',
      resourceId: userId,
      details: {
        email: user.email,
        temporary: body.temporary ?? true,
      },
    });

    return { ok: true };
  }

  async listAdminSessions(
    actor: { roles?: string[] },
    userId: string,
  ): Promise<{ localSessions: unknown[]; keycloakSessions: KeycloakSession[] }> {
    this.assertSuperAdmin(actor);
    const user = await this.findById(userId);
    const localSessions = await this.sessionsService.getActiveSessionsForAdmin(userId);
    const keycloakSessions = await this.keycloakAdminService.listUserSessions(user.keycloakId);
    return { localSessions, keycloakSessions };
  }

  async revokeAdminSession(
    actor: { id: string; roles?: string[] },
    userId: string,
    sessionId: string,
  ): Promise<{ ok: true }> {
    this.assertSuperAdmin(actor);
    const user = await this.findById(userId);
    const localSession = await this.sessionsService.revokeUserSessionForAdmin(userId, sessionId).catch(() => null);
    const keycloakSessionId = localSession?.keycloakSessionId ?? sessionId;
    await this.keycloakAdminService.revokeSession(keycloakSessionId);

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.user.session.revoke',
      resourceType: 'user_session',
      resourceId: sessionId,
      details: {
        userId,
        email: user.email,
        keycloakSessionId,
      },
    });

    return { ok: true };
  }

  async revokeAllAdminSessions(
    actor: { id: string; roles?: string[] },
    userId: string,
  ): Promise<{ ok: true; localRevoked: number }> {
    this.assertSuperAdmin(actor);
    const user = await this.findById(userId);
    const local = await this.sessionsService.revokeAllUserSessionsForAdmin(userId);
    await this.keycloakAdminService.logoutUser(user.keycloakId);

    await this.auditService.log({
      workspaceId: null,
      userId: actor.id,
      action: 'admin.user.session.revoke_all',
      resourceType: 'user',
      resourceId: userId,
      details: {
        email: user.email,
        localRevoked: local.revoked,
      },
    });

    return { ok: true, localRevoked: local.revoked };
  }

  async updatePreferences(userId: string, preferences: Record<string, unknown>): Promise<UserEntity> {
    const user = await this.findById(userId);
    const normalizedPreferences = this.normalizeUserPreferences(preferences);
    user.preferences = {
      ...user.preferences,
      ...normalizedPreferences,
    };
    return this.userRepository.save(user);
  }

  private normalizeUserPreferences(preferences: Record<string, unknown>): Record<string, unknown> {
    const normalized: Record<string, unknown> = {};

    if ('defaultView' in preferences) {
      if (typeof preferences.defaultView !== 'string' || !ALLOWED_DEFAULT_VIEWS.has(preferences.defaultView)) {
        throw new BadRequestException({
          message: 'Invalid default view preference.',
          errorCode: 'INVALID_PREFERENCE_DEFAULT_VIEW',
          suggestedAction: 'Use list or grid.',
        });
      }
      normalized.defaultView = preferences.defaultView;
    }

    if ('language' in preferences) {
      if (typeof preferences.language !== 'string' || !/^[a-z]{2}(-[A-Z]{2})?$/.test(preferences.language)) {
        throw new BadRequestException({
          message: 'Invalid language preference.',
          errorCode: 'INVALID_PREFERENCE_LANGUAGE',
          suggestedAction: 'Use a BCP-47 style language code such as en or vi-VN.',
        });
      }
      normalized.language = preferences.language;
    }

    if ('timezone' in preferences) {
      if (typeof preferences.timezone !== 'string' || preferences.timezone.length > 80) {
        throw new BadRequestException({
          message: 'Invalid timezone preference.',
          errorCode: 'INVALID_PREFERENCE_TIMEZONE',
          suggestedAction: 'Use an IANA timezone name such as Asia/Saigon.',
        });
      }
      normalized.timezone = preferences.timezone;
    }

    if ('notificationSettings' in preferences) {
      const settings = preferences.notificationSettings;
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
        throw new BadRequestException({
          message: 'Invalid notification settings.',
          errorCode: 'INVALID_NOTIFICATION_SETTINGS',
          suggestedAction: 'Use an object with security, sharing, jobs, comments, or approvals settings.',
        });
      }

      const normalizedSettings: Record<string, { inApp: boolean; email: boolean }> = {};
      for (const [key, value] of Object.entries(settings as Record<string, unknown>)) {
        if (!ALLOWED_NOTIFICATION_KEYS.has(key)) {
          continue;
        }
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          continue;
        }
        const channelSettings = value as Record<string, unknown>;
        normalizedSettings[key] = {
          inApp: channelSettings.inApp !== false,
          email: channelSettings.email === true,
        };
      }
      normalized.notificationSettings = normalizedSettings;
    }

    return normalized;
  }

  private async ensurePersonalWorkspace(user: UserEntity): Promise<void> {
    const existing = await this.findPreferredPersonalWorkspace(user.id);

    if (existing) {
      if (existing.isArchived) {
        existing.isArchived = false;
        existing.archivedAt = null;
        await this.workspaceRepository.save(existing);
      }
      await this.ensurePersonalWorkspaceShape(user, existing);
      return;
    }

    const baseName = `My Drive - ${user.email}`.slice(0, 120);
    let name = baseName;
    let suffix = 2;

    while (await this.workspaceRepository.findOne({ where: { name } })) {
      const suffixText = ` (${suffix})`;
      name = `${baseName.slice(0, 120 - suffixText.length)}${suffixText}`;
      suffix += 1;
    }

    try {
      const workspace = await this.workspaceRepository.save(
        this.workspaceRepository.create({
          name,
          type: WorkspaceType.PERSONAL,
          description: 'Personal user drive',
          storageQuotaBytes: '0',
          storageUsedBytes: '0',
          quotaLimitBytes: null,
          color: '#0f6cbd',
          workspaceTags: [],
          visibility: 'private',
          defaultMemberRole: 'viewer',
          allowMemberInvite: false,
          allowPublicShareLink: false,
          isArchived: false,
          archivedAt: null,
          lastActivityAt: new Date(),
          createdBy: user.id,
          defaultPermissions: {},
          retentionPolicy: {},
          sharingPolicy: {},
          allowedExtensions: [],
          deniedExtensions: [],
          allowedMimeTypes: [],
          deniedMimeTypes: [],
        }),
      );

      await this.ensurePersonalWorkspaceShape(user, workspace);
      return;
    } catch (error) {
      if (!this.isUniqueConstraintViolation(error)) {
        throw error;
      }

      const racedWorkspace = await this.findPreferredPersonalWorkspace(user.id);
      if (!racedWorkspace) {
        throw error;
      }
      await this.ensurePersonalWorkspaceShape(user, racedWorkspace);
    }
  }

  private async findPreferredPersonalWorkspace(userId: string): Promise<WorkspaceEntity | null> {
    return this.workspaceRepository
      .createQueryBuilder('workspace')
      .where('workspace.created_by = :userId', { userId })
      .andWhere('workspace.type = :type', { type: WorkspaceType.PERSONAL })
      .orderBy('workspace.is_archived', 'ASC')
      .addOrderBy('workspace.created_at', 'ASC')
      .addOrderBy('workspace.id', 'ASC')
      .getOne();
  }

  private async ensurePersonalWorkspaceShape(user: UserEntity, workspace: WorkspaceEntity): Promise<void> {
    const membership = await this.memberRepository.findOne({
      where: {
        workspaceId: workspace.id,
        userId: user.id,
      },
    });

    if (!membership) {
      try {
        await this.memberRepository.save(
          this.memberRepository.create({
            workspaceId: workspace.id,
            userId: user.id,
            role: WorkspaceRole.OWNER,
          }),
        );
      } catch (error) {
        if (!this.isUniqueConstraintViolation(error)) {
          throw error;
        }
      }
    }

    const rootFolder = await this.folderRepository.findOne({
      where: {
        workspaceId: workspace.id,
        parentId: IsNull(),
        name: 'root',
      },
    });

    if (!rootFolder) {
      try {
        await this.folderRepository.save(
          this.folderRepository.create({
            workspaceId: workspace.id,
            parentId: null,
            name: 'root',
            path: '/root',
            createdBy: user.id,
            updatedBy: user.id,
          }),
        );
      } catch (error) {
        if (!this.isUniqueConstraintViolation(error)) {
          throw error;
        }
      }
    }
  }

  private isUniqueConstraintViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === '23505'
    );
  }
}
