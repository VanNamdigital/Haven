import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { createHash, randomBytes } from 'node:crypto';
import { compare, hash } from 'bcryptjs';
import {
  ShareEntity,
  PublicLinkEntity,
  FileEntity,
  FileVersionEntity,
  FolderEntity,
  UserEntity,
  WorkspaceEntity,
  WorkspaceMemberEntity,
} from '@entities/index';
import { AntivirusScanStatus, SharePermission, ShareResourceType } from '@entities/enums';
import {
  DEFAULT_WORKSPACE_SHARING_POLICY,
  WorkspaceSharingPolicy,
} from '@entities/workspace.entity';
import { isAvailableAntivirusScanStatus } from '@modules/files/upload-antivirus-policy';
import {
  AUDIT_SINK,
  type AuditSink,
  NOTIFICATION_DELIVERY_PORT,
  type NotificationDeliveryPort,
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
  FILE_POLICY_PORT,
  type FilePolicyPort,
} from '@platform/ports';
import { CreatePublicLinkDto, CreateShareDto, PublicAccessDto, UpdateShareDto } from './dto-shares';
import { buildPublicDownloadUrl as formatPublicDownloadUrl, buildPublicShareUrl } from './public-share-url';
import { PdfDeliveryService } from '@platform/delivery/pdf-delivery.service';

const SHARE_PERMISSION_WEIGHT: Record<SharePermission, number> = {
  [SharePermission.VIEW]: 1,
  [SharePermission.COMMENT]: 2,
  [SharePermission.DOWNLOAD]: 3,
  [SharePermission.EDIT]: 4,
};

@Injectable()
export class SharesService {
  constructor(
    @InjectRepository(ShareEntity)
    private readonly shareRepository: Repository<ShareEntity>,
    @InjectRepository(PublicLinkEntity)
    private readonly publicLinkRepository: Repository<PublicLinkEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly versionRepository: Repository<FileVersionEntity>,
    @InjectRepository(FolderEntity)
    private readonly folderRepository: Repository<FolderEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepository: Repository<WorkspaceMemberEntity>,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    @Inject(NOTIFICATION_DELIVERY_PORT) private readonly notificationsService: NotificationDeliveryPort,
    @Inject(OBJECT_STORAGE_PORT) private readonly storageService: ObjectStoragePort,
    private readonly configService: ConfigService,
    private readonly delivery: PdfDeliveryService,
    @Optional() @Inject(FILE_POLICY_PORT) private readonly filePolicy?: FilePolicyPort,
  ) {}

  private mapRoleToShareMax(role: string): SharePermission {
    switch (role) {
      case 'workspace_admin':
      case 'super_admin':
      case 'owner':
      case 'manager':
      case 'editor':
        return SharePermission.EDIT;
      case 'contributor':
        return SharePermission.DOWNLOAD;
      case 'viewer':
        return SharePermission.DOWNLOAD;
      default:
        return SharePermission.VIEW;
    }
  }

  private assertFileCleanForSharing(file: FileEntity, action: 'share' | 'public_link' | 'public_download'): void {
    if (isAvailableAntivirusScanStatus(file.antivirusScanStatus)) {
      return;
    }

    const errorCode =
      file.antivirusScanStatus === AntivirusScanStatus.PENDING
        ? 'FILE_PENDING_SCAN'
        : file.antivirusScanStatus === AntivirusScanStatus.INFECTED
          ? 'FILE_REJECTED_INFECTED'
          : 'FILE_SCAN_FAILED';

    throw new ForbiddenException({
      message: `File cannot be used for ${action} until antivirus scanning has completed successfully.`,
      errorCode,
      suggestedAction: 'Wait for a clean antivirus scan or upload a clean replacement file.',
    });
  }

  private async resolveShareTarget(body: CreateShareDto): Promise<{ userId: string; email: string }> {
    if (body.grantedToUserId) {
      const user = await this.userRepository.findOne({ where: { id: body.grantedToUserId } });
      if (!user) {
        throw new NotFoundException({
          message: 'User not found for the provided ID.',
          errorCode: 'USER_NOT_FOUND',
          suggestedAction: 'Choose an internal user that exists in the directory.',
        });
      }
      return { userId: user.id, email: user.email };
    }

    if (!body.grantedToEmail) {
      throw new BadRequestException({
        message: 'Either grantedToUserId or grantedToEmail is required.',
        errorCode: 'SHARE_TARGET_REQUIRED',
        suggestedAction: 'Choose an internal user to share with.',
      });
    }

    const user = await this.userRepository.findOne({ where: { email: body.grantedToEmail.toLowerCase() } });
    if (!user) {
      throw new NotFoundException({
        message: 'User not found for the provided email.',
        errorCode: 'USER_NOT_FOUND',
        suggestedAction: 'Ensure the target user has authenticated at least once.',
      });
    }

    return { userId: user.id, email: user.email };
  }

  async createShare(
    actor: { id: string; workspaceRole: string | null },
    body: CreateShareDto,
  ): Promise<ShareEntity> {
    if (!actor.workspaceRole) {
      throw new ForbiddenException({
        message: 'You are not a member of this workspace.',
        errorCode: 'WORKSPACE_ACCESS_DENIED',
        suggestedAction: 'Join the workspace before sharing resources.',
      });
    }

    const policy = await this.getSharingPolicy(body.workspaceId);
    this.assertResharingAllowed(actor.workspaceRole, policy);

    const maxPermission = this.mapRoleToShareMax(actor.workspaceRole);
    if (SHARE_PERMISSION_WEIGHT[body.permission] > SHARE_PERMISSION_WEIGHT[maxPermission]) {
      throw new ForbiddenException({
        message: 'Cannot grant permissions that exceed your own workspace access.',
        errorCode: 'SHARE_PERMISSION_ESCALATION',
        suggestedAction: 'Choose a lower permission level.',
      });
    }

    const grantedTo = await this.resolveShareTarget(body);
    this.assertShareTargetAllowed(grantedTo.email, policy);

    if (body.resourceType === ShareResourceType.FILE) {
      const file = await this.fileRepository.findOne({
        where: {
          id: body.resourceId,
          workspaceId: body.workspaceId,
          isDeleted: false,
        },
      });

      if (!file) {
        throw new NotFoundException({
          message: 'Resource file not found.',
          errorCode: 'FILE_NOT_FOUND',
          suggestedAction: 'Verify file ID and retry.',
        });
      }
      this.assertFileCleanForSharing(file, 'share');
      if (this.filePolicy?.canAccess && !await this.filePolicy.canAccess(file.id, file.workspaceId, grantedTo.userId)) throw new ForbiddenException({ errorCode: 'CDE_WIP_RESTRICTED', message: 'Share information through the CDE lifecycle before sending it to another party.' });
      this.assertFileAllowedByPolicy(file, policy);
    } else if (body.resourceType === ShareResourceType.FOLDER) {
      const folder = await this.folderRepository.findOne({
        where: {
          id: body.resourceId,
          workspaceId: body.workspaceId,
          isDeleted: false,
        },
      });

      if (!folder) {
        throw new NotFoundException({
          message: 'Resource folder not found.',
          errorCode: 'FOLDER_NOT_FOUND',
          suggestedAction: 'Verify folder ID and retry.',
        });
      }
    }

    const duplicate = await this.shareRepository.findOne({
      where: {
        workspaceId: body.workspaceId,
        resourceId: body.resourceId,
        grantedTo: grantedTo.userId,
      },
    });

    if (duplicate) {
      throw new ConflictException({
        message: 'Resource is already shared with this user.',
        errorCode: 'SHARE_ALREADY_EXISTS',
        suggestedAction: 'Update or revoke the existing share.',
      });
    }

    const share = this.shareRepository.create({
      workspaceId: body.workspaceId,
      resourceType: body.resourceType,
      resourceId: body.resourceId,
      grantedBy: actor.id,
      grantedTo: grantedTo.userId,
      permission: body.permission,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
    });

    const saved = await this.shareRepository.save(share);

    await this.notificationsService.deliver({
      userId: saved.grantedTo,
      type: 'share_received',
      title: 'File shared with you',
      message: `A file has been shared with permission: ${saved.permission}.`,
      data: {
        shareId: saved.id,
        workspaceId: saved.workspaceId,
      },
    });

    await this.auditService.log({
      workspaceId: body.workspaceId,
      userId: actor.id,
      action: 'share.create',
      resourceType: 'share',
      resourceId: saved.id,
      details: {
        resourceType: body.resourceType,
        resourceId: body.resourceId,
        grantedTo: grantedTo.userId,
        permission: body.permission,
      },
    });

    return saved;
  }

  async listResourceShares(workspaceId: string, resourceId: string): Promise<ShareEntity[]> {
    return this.shareRepository.find({
      where: {
        workspaceId,
        resourceId,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  async getEffectiveAccess(workspaceId: string, resourceId: string, resourceType?: ShareResourceType): Promise<{
    members: Array<{
      id: string;
      userId: string;
      role: string;
      customRoleId: string | null;
      customRoleName: string | null;
      user: { id: string; name: string; email: string } | null;
    }>;
    shares: Array<{
      id: string;
      resourceType: ShareResourceType;
      resourceId: string;
      permission: SharePermission;
      expiresAt: Date | null;
      createdAt: Date;
      grantedBy: string;
      grantedTo: string;
      grantedToUser: { id: string; name: string; email: string } | null;
    }>;
    publicLinks: Array<{
      id: string;
      resourceType: ShareResourceType;
      resourceId: string;
      expiresAt: Date | null;
      downloadLimit: number | null;
      downloadCount: number;
      isRevoked: boolean;
      hasPassword: boolean;
      createdBy: string;
      createdAt: Date;
    }>;
  }> {
    const [members, shares, publicLinks] = await Promise.all([
      this.memberRepository.find({
        where: { workspaceId },
        relations: ['user', 'customRole'],
        order: { role: 'ASC', createdAt: 'ASC' },
      }),
      this.shareRepository.find({
        where: {
          workspaceId,
          resourceId,
          ...(resourceType ? { resourceType } : {}),
        },
        relations: ['grantedToUser'],
        order: { createdAt: 'DESC' },
      }),
      this.publicLinkRepository.find({
        where: {
          workspaceId,
          resourceId,
          ...(resourceType ? { resourceType } : {}),
        },
        order: { createdAt: 'DESC' },
      }),
    ]);

    const now = Date.now();

    return {
      members: members.map((member) => ({
        id: member.id,
        userId: member.userId,
        role: member.role,
        customRoleId: member.customRoleId,
        customRoleName: member.customRole?.name ?? null,
        user: member.user
          ? {
              id: member.user.id,
              name: member.user.name,
              email: member.user.email,
            }
          : null,
      })),
      shares: shares
        .filter((share) => !share.expiresAt || share.expiresAt.getTime() > now)
        .map((share) => ({
          id: share.id,
          resourceType: share.resourceType,
          resourceId: share.resourceId,
          permission: share.permission,
          expiresAt: share.expiresAt,
          createdAt: share.createdAt,
          grantedBy: share.grantedBy,
          grantedTo: share.grantedTo,
          grantedToUser: share.grantedToUser
            ? {
                id: share.grantedToUser.id,
                name: share.grantedToUser.name,
                email: share.grantedToUser.email,
              }
            : null,
        })),
      publicLinks: publicLinks
        .filter((link) => !link.isRevoked && (!link.expiresAt || link.expiresAt.getTime() > now))
        .map((link) => ({
          id: link.id,
          resourceType: link.resourceType,
          resourceId: link.resourceId,
          expiresAt: link.expiresAt,
          downloadLimit: link.downloadLimit,
          downloadCount: link.downloadCount,
          isRevoked: link.isRevoked,
          hasPassword: Boolean(link.passwordHash),
          createdBy: link.createdBy,
          createdAt: link.createdAt,
        })),
    };
  }

  async listForUser(
    userId: string,
    workspaceId?: string,
  ): Promise<Array<ShareEntity & { file?: FileEntity; folder?: FolderEntity }>> {
    const shares = await this.shareRepository.find({
      where: {
        grantedTo: userId,
        ...(workspaceId ? { workspaceId } : {}),
      },
      order: {
        createdAt: 'DESC',
      },
      take: 200,
    });

    const activeShares = shares.filter((share) => !share.expiresAt || share.expiresAt.getTime() > Date.now());
    const visibleShares = this.filePolicy?.canAccess ? (await Promise.all(activeShares.map(async share => share.resourceType !== ShareResourceType.FILE || await this.filePolicy!.canAccess!(share.resourceId, share.workspaceId, userId) ? share : null))).filter((share): share is ShareEntity => share !== null) : activeShares;
    return this.attachSharedResources(visibleShares);
  }

  async listByUser(
    userId: string,
    workspaceId?: string,
  ): Promise<Array<ShareEntity & { file?: FileEntity; folder?: FolderEntity }>> {
    const shares = await this.shareRepository.find({
      where: {
        grantedBy: userId,
        ...(workspaceId ? { workspaceId } : {}),
      },
      order: {
        createdAt: 'DESC',
      },
      take: 200,
    });

    return this.attachSharedResources(shares);
  }

  private async attachSharedResources(
    shares: ShareEntity[],
  ): Promise<Array<ShareEntity & { file?: FileEntity; folder?: FolderEntity }>> {
    const fileIds = Array.from(
      new Set(shares.filter((share) => share.resourceType === ShareResourceType.FILE).map((share) => share.resourceId)),
    );
    const folderIds = Array.from(
      new Set(shares.filter((share) => share.resourceType === ShareResourceType.FOLDER).map((share) => share.resourceId)),
    );

    const files = fileIds.length > 0
      ? await this.fileRepository.find({
          where: fileIds.map((id) => ({ id, isDeleted: false })),
        })
      : [];
    const folders = folderIds.length > 0
      ? await this.folderRepository.find({
          where: folderIds.map((id) => ({ id, isDeleted: false })),
        })
      : [];
    const fileMap = new Map(files.map((file) => [file.id, file]));
    const folderMap = new Map(folders.map((folder) => [folder.id, folder]));

    return shares
      .filter((share) => fileMap.has(share.resourceId) || folderMap.has(share.resourceId))
      .map((share) => ({
        ...share,
        file: fileMap.get(share.resourceId),
        folder: folderMap.get(share.resourceId),
      }));
  }

  async revokeShare(actor: { id: string }, shareId: string): Promise<void> {
    const share = await this.shareRepository.findOne({ where: { id: shareId } });
    if (!share) {
      throw new NotFoundException({
        message: 'Share not found.',
        errorCode: 'SHARE_NOT_FOUND',
        suggestedAction: 'Refresh share list and retry.',
      });
    }

    await this.shareRepository.delete({ id: shareId });

    await this.auditService.log({
      workspaceId: share.workspaceId,
      userId: actor.id,
      action: 'share.revoke',
      resourceType: 'share',
      resourceId: shareId,
    });
  }

  async updateShare(
    actor: { id: string; workspaceRole: string | null },
    shareId: string,
    body: UpdateShareDto,
  ): Promise<ShareEntity> {
    if (!actor.workspaceRole) {
      throw new ForbiddenException({
        message: 'You are not a member of this workspace.',
        errorCode: 'WORKSPACE_ACCESS_DENIED',
        suggestedAction: 'Join the workspace before updating shares.',
      });
    }

    const share = await this.shareRepository.findOne({ where: { id: shareId } });
    if (!share) {
      throw new NotFoundException({
        message: 'Share not found.',
        errorCode: 'SHARE_NOT_FOUND',
        suggestedAction: 'Refresh share list and retry.',
      });
    }

    const maxPermission = this.mapRoleToShareMax(actor.workspaceRole);
    if (SHARE_PERMISSION_WEIGHT[body.permission] > SHARE_PERMISSION_WEIGHT[maxPermission]) {
      throw new ForbiddenException({
        message: 'Cannot grant permissions that exceed your own workspace access.',
        errorCode: 'SHARE_PERMISSION_ESCALATION',
        suggestedAction: 'Choose a lower permission level.',
      });
    }

    if (share.resourceType === ShareResourceType.FILE) {
      const file = await this.fileRepository.findOne({
        where: {
          id: share.resourceId,
          workspaceId: share.workspaceId,
          isDeleted: false,
        },
      });
      if (!file) {
        throw new NotFoundException({
          message: 'Resource file not found.',
          errorCode: 'FILE_NOT_FOUND',
          suggestedAction: 'Refresh file list and retry.',
        });
      }
      this.assertFileCleanForSharing(file, 'share');
    }

    const previousPermission = share.permission;
    const previousExpiresAt = share.expiresAt;
    share.permission = body.permission;
    if (body.expiresAt !== undefined) {
      share.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    }
    const saved = await this.shareRepository.save(share);

    await this.auditService.log({
      workspaceId: share.workspaceId,
      userId: actor.id,
      action: 'share.update',
      resourceType: 'share',
      resourceId: share.id,
      details: {
        previousPermission,
        permission: body.permission,
        previousExpiresAt: previousExpiresAt?.toISOString() ?? null,
        expiresAt: saved.expiresAt?.toISOString() ?? null,
        resourceType: share.resourceType,
        resourceId: share.resourceId,
        grantedTo: share.grantedTo,
      },
    });

    return saved;
  }

  async createPublicLink(actor: { id: string }, body: CreatePublicLinkDto): Promise<{
    token: string;
    publicUrl: string;
    downloadUrl: string;
    link: PublicLinkEntity;
  }> {
    if (body.resourceType !== ShareResourceType.FILE) {
      throw new BadRequestException({
        message: 'Public links are supported for files only in this deployment.',
        errorCode: 'PUBLIC_LINK_RESOURCE_NOT_SUPPORTED',
        suggestedAction: 'Create public links for files only.',
      });
    }

    const file = await this.fileRepository.findOne({
      where: {
        id: body.resourceId,
        workspaceId: body.workspaceId,
        isDeleted: false,
      },
    });

    if (!file) {
      throw new NotFoundException({
        message: 'File not found for public link.',
        errorCode: 'FILE_NOT_FOUND',
        suggestedAction: 'Verify file ID and retry.',
      });
    }
    this.assertFileCleanForSharing(file, 'public_link');
    if (this.filePolicy?.canAccess && !await this.filePolicy.canAccess(file.id, file.workspaceId)) throw new ForbiddenException({ errorCode: 'CDE_WIP_RESTRICTED', message: 'Work in progress cannot be published through a public link.' });
    const policy = await this.getSharingPolicy(body.workspaceId);
    this.assertPublicLinkAllowed(body, file, policy);

    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const passwordHash = body.password ? await hash(body.password, 12) : null;

    const link = this.publicLinkRepository.create({
      workspaceId: body.workspaceId,
      resourceType: body.resourceType,
      resourceId: body.resourceId,
      tokenHash,
      passwordHash,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      downloadLimit: body.downloadLimit ?? null,
      createdBy: actor.id,
    });

    const saved = await this.publicLinkRepository.save(link);

    await this.auditService.log({
      workspaceId: body.workspaceId,
      userId: actor.id,
      action: 'share.public.create',
      resourceType: 'public_link',
      resourceId: saved.id,
      details: {
        resourceId: body.resourceId,
        expiresAt: body.expiresAt,
        downloadLimit: body.downloadLimit,
        policy,
      },
    });

    return {
      token,
      publicUrl: this.buildPublicUrl(token),
      downloadUrl: this.buildPublicDownloadUrl(token),
      link: saved,
    };
  }

  private buildPublicUrl(token: string): string {
    return buildPublicShareUrl(token, this.configService.get<string>('app.webPublicUrl'));
  }

  private buildPublicDownloadUrl(token: string): string {
    return formatPublicDownloadUrl(token);
  }

  private async resolvePublicFile(
    token: string,
    body: PublicAccessDto,
  ): Promise<{ link: PublicLinkEntity; file: FileEntity; version: FileVersionEntity }> {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const link = await this.publicLinkRepository.findOne({ where: { tokenHash } });

    if (!link || link.isRevoked) {
      throw new NotFoundException({
        message: 'Public link not found or revoked.',
        errorCode: 'PUBLIC_LINK_NOT_FOUND',
        suggestedAction: 'Request a new public link from the owner.',
      });
    }

    if (link.expiresAt && link.expiresAt.getTime() <= Date.now()) {
      throw new ForbiddenException({
        message: 'Public link has expired.',
        errorCode: 'PUBLIC_LINK_EXPIRED',
        suggestedAction: 'Request a fresh public link.',
      });
    }

    if (link.downloadLimit !== null && link.downloadCount >= link.downloadLimit) {
      throw new ForbiddenException({
        message: 'Public link download limit has been reached.',
        errorCode: 'PUBLIC_LINK_EXHAUSTED',
        suggestedAction: 'Request a new public link.',
      });
    }

    const policy = await this.getSharingPolicy(link.workspaceId);
    if (!policy.allowPublicDownload) {
      throw new ForbiddenException({
        message: 'Public downloads are disabled by workspace sharing policy.',
        errorCode: 'PUBLIC_DOWNLOAD_POLICY_BLOCKED',
        suggestedAction: 'Ask a workspace admin to update sharing policy or use an internal share.',
      });
    }

    if (link.passwordHash) {
      if (link.lockedUntil && link.lockedUntil.getTime() > Date.now()) {
        throw new ForbiddenException({
          message: 'Public link is temporarily locked due to too many failed password attempts.',
          errorCode: 'PUBLIC_LINK_LOCKED',
          suggestedAction: 'Wait 15 minutes before retrying, or request a new link from the owner.',
        });
      }

      if (!body.password) {
        throw new ForbiddenException({
          message: 'Password is required for this public link.',
          errorCode: 'PUBLIC_LINK_PASSWORD_REQUIRED',
          suggestedAction: 'Submit link password and retry.',
        });
      }

      const valid = await compare(body.password, link.passwordHash);
      if (!valid) {
        const MAX_FAILED_ATTEMPTS = 5;
        const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
        const newAttempts = (link.failedPasswordAttempts || 0) + 1;
        const updateData: Record<string, unknown> = { failedPasswordAttempts: newAttempts };
        if (newAttempts >= MAX_FAILED_ATTEMPTS) {
          updateData.lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
        }
        await this.publicLinkRepository.update(link.id, updateData as never);
        throw new ForbiddenException({
          message: 'Invalid public link password.',
          errorCode: 'PUBLIC_LINK_PASSWORD_INVALID',
          suggestedAction: 'Verify password and retry.',
        });
      }

      if (link.failedPasswordAttempts > 0) {
        await this.publicLinkRepository.update(link.id, { failedPasswordAttempts: 0, lockedUntil: null } as never);
      }
    }

    const file = await this.fileRepository.findOne({
      where: {
        id: link.resourceId,
        workspaceId: link.workspaceId,
        isDeleted: false,
      },
    });

    if (!file || !file.currentVersionId) {
      throw new NotFoundException({
        message: 'File is unavailable for this public link.',
        errorCode: 'PUBLIC_LINK_FILE_UNAVAILABLE',
        suggestedAction: 'Request a new public link from the owner.',
      });
    }
    this.assertFileCleanForSharing(file, 'public_download');
    if (this.filePolicy?.canAccess && !await this.filePolicy.canAccess(file.id, file.workspaceId)) throw new ForbiddenException({ errorCode: 'CDE_WIP_RESTRICTED', message: 'Work in progress cannot be accessed through public links.' });
    this.assertFileAllowedByPolicy(file, policy);

    const version = await this.versionRepository.findOne({
      where: {
        id: file.currentVersionId,
        fileId: file.id,
      },
    });

    if (!version) {
      throw new NotFoundException({
        message: 'File version not found for public link.',
        errorCode: 'PUBLIC_LINK_VERSION_NOT_FOUND',
        suggestedAction: 'Request a new public link from the owner.',
      });
    }

    return { link, file, version };
  }

  async accessPublicLink(token: string, body: PublicAccessDto): Promise<unknown> {
    const { file } = await this.resolvePublicFile(token, body);

    return {
      fileId: file.id,
      fileName: file.name,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      downloadUrl: this.buildPublicDownloadUrl(token),
    };
  }

  async downloadPublicLink(
    token: string,
    body: PublicAccessDto,
  ): Promise<{ buffer: Buffer; contentDisposition: string; mimeType: string; sizeBytes: string }> {
    const { link, file, version } = await this.resolvePublicFile(token, body);
    const object = await this.delivery.resolve(file, version, `public:${link.id}`);
    const buffer = object.processed
      ? await this.storageService.readProcessedObject(object.storageKey)
      : await this.storageService.readObject(object.storageKey);

    const result = await this.publicLinkRepository
      .createQueryBuilder()
      .update(PublicLinkEntity)
      .set({ downloadCount: () => 'download_count + 1' })
      .where('id = :id', { id: link.id })
      .andWhere('is_revoked = false')
      .andWhere('(expires_at IS NULL OR expires_at > clock_timestamp())')
      .andWhere('(locked_until IS NULL OR locked_until <= clock_timestamp())')
      .andWhere('password_hash IS NOT DISTINCT FROM :passwordHash', { passwordHash: link.passwordHash })
      .andWhere('(download_limit IS NULL OR download_count < download_limit)')
      .returning('download_count')
      .execute();
    if (!result.affected || result.affected === 0) {
      throw new ForbiddenException({
        message: 'Public link was revoked, expired, locked, changed, or exhausted during download.',
        errorCode: 'PUBLIC_LINK_UNAVAILABLE',
        suggestedAction: 'Request a new public link.',
      });
    }

    await this.auditService.log({
      workspaceId: link.workspaceId,
      userId: null,
      action: 'share.public.download',
      resourceType: 'public_link',
      resourceId: link.id,
      details: {
        fileId: file.id,
        downloadCount: result.raw[0].download_count,
      },
    });

    return {
      buffer,
      contentDisposition: this.storageService.contentDisposition('attachment', file.name),
      mimeType: object.processed ? 'application/pdf' : version.mimeType,
      sizeBytes: object.sizeBytes,
    };
  }

  async revokePublicLink(actor: { id: string }, linkId: string): Promise<void> {
    const link = await this.publicLinkRepository.findOne({ where: { id: linkId } });
    if (!link) {
      throw new NotFoundException({
        message: 'Public link not found.',
        errorCode: 'PUBLIC_LINK_NOT_FOUND',
        suggestedAction: 'Refresh public links and retry.',
      });
    }

    link.isRevoked = true;
    await this.publicLinkRepository.save(link);

    await this.auditService.log({
      workspaceId: link.workspaceId,
      userId: actor.id,
      action: 'share.public.revoke',
      resourceType: 'public_link',
      resourceId: link.id,
    });
  }

  async listPublicLinks(workspaceId: string, resourceId: string): Promise<PublicLinkEntity[]> {
    return this.publicLinkRepository.find({
      where: {
        workspaceId,
        resourceId,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  private async getSharingPolicy(workspaceId: string): Promise<WorkspaceSharingPolicy> {
    const workspace = await this.workspaceRepository.findOne({ where: { id: workspaceId } });
    if (!workspace) {
      throw new NotFoundException({
        message: 'Workspace not found.',
        errorCode: 'WORKSPACE_NOT_FOUND',
        suggestedAction: 'Verify workspace ID and retry.',
      });
    }

    return {
      ...DEFAULT_WORKSPACE_SHARING_POLICY,
      ...(workspace.sharingPolicy ?? {}),
      allowedExternalDomains: this.normalizeDomains(workspace.sharingPolicy?.allowedExternalDomains),
      blockedFileExtensions: this.normalizeExtensions(
        workspace.sharingPolicy?.blockedFileExtensions ?? DEFAULT_WORKSPACE_SHARING_POLICY.blockedFileExtensions,
      ),
      maxLinkExpiryDays: workspace.sharingPolicy?.maxLinkExpiryDays ?? null,
    };
  }

  private normalizeDomains(domains: string[] | undefined): string[] {
    return Array.from(new Set((domains ?? []).map((domain) => domain.trim().toLowerCase()).filter(Boolean)));
  }

  private normalizeExtensions(extensions: string[] | undefined): string[] {
    return Array.from(
      new Set((extensions ?? []).map((extension) => extension.trim().toLowerCase().replace(/^\./, '')).filter(Boolean)),
    );
  }

  private assertResharingAllowed(role: string, policy: WorkspaceSharingPolicy): void {
    if (policy.allowResharing) {
      return;
    }

    if (['owner', 'manager', 'workspace_admin', 'super_admin'].includes(role)) {
      return;
    }

    throw new ForbiddenException({
      message: 'Resharing is disabled by workspace sharing policy.',
      errorCode: 'RESHARE_POLICY_BLOCKED',
      suggestedAction: 'Ask a workspace manager to share this resource.',
    });
  }

  private assertShareTargetAllowed(email: string, policy: WorkspaceSharingPolicy): void {
    if (policy.allowedExternalDomains.length === 0) {
      return;
    }

    const domain = email.split('@').pop()?.toLowerCase();
    if (domain && policy.allowedExternalDomains.includes(domain)) {
      return;
    }

    throw new ForbiddenException({
      message: 'Sharing to this email domain is blocked by workspace sharing policy.',
      errorCode: 'SHARE_DOMAIN_POLICY_BLOCKED',
      suggestedAction: 'Choose a user from an allowed domain or ask an admin to update sharing policy.',
    });
  }

  private assertFileAllowedByPolicy(file: FileEntity, policy: WorkspaceSharingPolicy): void {
    const extension = file.extension.trim().toLowerCase().replace(/^\./, '');
    if (!extension || !policy.blockedFileExtensions.includes(extension)) {
      return;
    }

    throw new ForbiddenException({
      message: 'Sharing this file type is blocked by workspace sharing policy.',
      errorCode: 'SHARE_FILE_TYPE_POLICY_BLOCKED',
      suggestedAction: 'Choose a different file or ask an admin to update sharing policy.',
    });
  }

  private assertPublicLinkAllowed(
    body: CreatePublicLinkDto,
    file: FileEntity,
    policy: WorkspaceSharingPolicy,
  ): void {
    if (!policy.allowPublicLinks) {
      throw new ForbiddenException({
        message: 'Public links are disabled by workspace sharing policy.',
        errorCode: 'PUBLIC_LINK_POLICY_BLOCKED',
        suggestedAction: 'Use an internal share or ask an admin to update sharing policy.',
      });
    }

    if (!policy.allowAnonymousLinks) {
      throw new ForbiddenException({
        message: 'Anonymous public links are disabled by workspace sharing policy.',
        errorCode: 'ANONYMOUS_LINK_POLICY_BLOCKED',
        suggestedAction: 'Use an internal share until authenticated external links are available.',
      });
    }

    if (!policy.allowPublicDownload) {
      throw new ForbiddenException({
        message: 'Public downloads are disabled by workspace sharing policy.',
        errorCode: 'PUBLIC_DOWNLOAD_POLICY_BLOCKED',
        suggestedAction: 'Use an internal share or ask an admin to update sharing policy.',
      });
    }

    if (policy.requireLinkPassword && !body.password) {
      throw new ForbiddenException({
        message: 'Public links require a password by workspace sharing policy.',
        errorCode: 'PUBLIC_LINK_PASSWORD_POLICY_REQUIRED',
        suggestedAction: 'Set a password before creating the public link.',
      });
    }

    if (policy.requireLinkExpiry && !body.expiresAt) {
      throw new ForbiddenException({
        message: 'Public links require an expiry date by workspace sharing policy.',
        errorCode: 'PUBLIC_LINK_EXPIRY_POLICY_REQUIRED',
        suggestedAction: 'Set an expiry date before creating the public link.',
      });
    }

    if (body.expiresAt && policy.maxLinkExpiryDays !== null) {
      const expiresAt = new Date(body.expiresAt).getTime();
      const maxExpiresAt = Date.now() + policy.maxLinkExpiryDays * 24 * 60 * 60 * 1000;
      if (Number.isFinite(expiresAt) && expiresAt > maxExpiresAt) {
        throw new ForbiddenException({
          message: 'Public link expiry exceeds the maximum allowed by workspace sharing policy.',
          errorCode: 'PUBLIC_LINK_EXPIRY_POLICY_BLOCKED',
          suggestedAction: `Choose an expiry within ${policy.maxLinkExpiryDays} days.`,
        });
      }
    }

    this.assertFileAllowedByPolicy(file, policy);
  }
}
