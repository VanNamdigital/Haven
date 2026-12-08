import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FileTagEntity, ShareEntity, SharePermission, ShareResourceType, TagEntity, UserEntity } from '@entities/index';
import { BulkFileOperation, BulkFileOperationDto } from '../dto-files';
import { SharesService } from '@modules/shares/shares.service';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { Permission } from '@common/decorators/permissions.decorator';
import { Inject } from '@nestjs/common';
import { AUDIT_SINK, AuditSink } from '@platform/ports';
import { FileLifecycleService } from './file-lifecycle.service';
import { FileDownloadService } from './file-download.service';

@Injectable()
export class FileBulkService {
  constructor(
    private readonly workspaceAccessService: WorkspaceAccessService,
    @InjectRepository(TagEntity)
    private readonly tagRepository: Repository<TagEntity>,
    private readonly lifecycle: FileLifecycleService,
    private readonly download: FileDownloadService,
    @InjectRepository(FileTagEntity)
    private readonly fileTagRepository: Repository<FileTagEntity>,
    @InjectRepository(ShareEntity)
    private readonly shareRepository: Repository<ShareEntity>,
    private readonly sharesService: SharesService,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
  ) {}

  async bulk(
      actor: { id: string },
      body: BulkFileOperationDto,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<{
      operation: BulkFileOperation;
      total: number;
      succeeded: Array<{ fileId: string; result?: unknown }>;
      failed: Array<{ fileId: string; error: string }>;
      warning?: string;
    }> {
      const requiredPermissions = this.getBulkRequiredPermissions(body.operation);
      const allowed = await this.workspaceAccessService.hasPermissions(
        actor.id,
        body.workspaceId,
        requiredPermissions,
      );
      if (!allowed) {
        throw new ForbiddenException({
          message: 'You do not have permission to run this bulk operation.',
          errorCode: 'BULK_PERMISSION_DENIED',
          suggestedAction: 'Ask a workspace admin to grant the required permission.',
          requiredPermissions,
        });
      }
  
      if (
        (body.operation === BulkFileOperation.MOVE || body.operation === BulkFileOperation.COPY) &&
        !body.targetFolderId
      ) {
        throw new BadRequestException({
          message: 'targetFolderId is required for bulk move and copy operations.',
          errorCode: 'BULK_TARGET_FOLDER_REQUIRED',
          suggestedAction: 'Select a destination folder and retry.',
        });
      }
      if (body.operation === BulkFileOperation.TAG && !body.tagIds) {
        throw new BadRequestException({
          message: 'tagIds is required for bulk tag operations.',
          errorCode: 'BULK_TAGS_REQUIRED',
          suggestedAction: 'Select tags before running bulk tag.',
        });
      }
      if (
        body.operation === BulkFileOperation.SHARE &&
        (!body.sharePermission || (!body.grantedToUserId && !body.grantedToEmail))
      ) {
        throw new BadRequestException({
          message: 'sharePermission and share target are required for bulk share operations.',
          errorCode: 'BULK_SHARE_TARGET_REQUIRED',
          suggestedAction: 'Choose a share target and permission.',
        });
      }
  
      if (body.operation === BulkFileOperation.TAG && body.tagIds && body.tagIds.length > 0) {
        const tagCount = await this.tagRepository.count({
          where: body.tagIds.map((tagId) => ({ id: tagId, workspaceId: body.workspaceId })),
        });
        if (tagCount !== body.tagIds.length) {
          throw new NotFoundException({
            message: 'One or more tags do not exist in this workspace.',
            errorCode: 'TAG_NOT_FOUND',
            suggestedAction: 'Refresh tags and retry.',
          });
        }
      }
  
      const succeeded: Array<{ fileId: string; result?: unknown }> = [];
      const failed: Array<{ fileId: string; error: string }> = [];
      const CONCURRENCY = 10;
      const bulkShareActor =
        body.operation === BulkFileOperation.SHARE
          ? {
              id: actor.id,
              workspaceRole: await this.workspaceAccessService.getRole(actor.id, body.workspaceId),
            }
          : null;
  
      const processFile = async (fileId: string): Promise<void> => {
        if (!await this.workspaceAccessService.hasEffectivePermissions(actor.id, body.workspaceId, requiredPermissions, { type: ShareResourceType.FILE, id: fileId })) throw new ForbiddenException({ errorCode: 'PERMISSION_DENIED', message: 'You cannot access this file.' });
        if (body.operation === BulkFileOperation.DELETE) {
          await this.lifecycle.softDelete(actor, body.workspaceId, fileId, context);
          succeeded.push({ fileId });
        } else if (body.operation === BulkFileOperation.RESTORE) {
          const result = await this.lifecycle.restore(actor, body.workspaceId, fileId, context);
          succeeded.push({ fileId, result });
        } else if (body.operation === BulkFileOperation.MOVE) {
          const result = await this.lifecycle.move(
            actor,
            body.workspaceId,
            fileId,
            { targetFolderId: body.targetFolderId as string },
            context,
          );
          succeeded.push({ fileId, result });
        } else if (body.operation === BulkFileOperation.COPY) {
          const result = await this.lifecycle.copy(
            actor,
            body.workspaceId,
            fileId,
            { targetFolderId: body.targetFolderId as string },
            context,
          );
          succeeded.push({ fileId, result });
        } else if (body.operation === BulkFileOperation.DOWNLOAD) {
          const result = await this.download.getDownloadUrl(
            actor,
            fileId,
            { workspaceId: body.workspaceId },
            context,
          );
          succeeded.push({ fileId, result });
        } else if (body.operation === BulkFileOperation.TAG) {
          await this.fileTagRepository.delete({ fileId });
          const mappings = (body.tagIds ?? []).map((tagId) =>
            this.fileTagRepository.create({
              fileId,
              tagId,
            }),
          );
          const result = await this.fileTagRepository.save(mappings);
          succeeded.push({ fileId, result });
        } else if (body.operation === BulkFileOperation.SHARE) {
          const target = await this.resolveBulkShareTarget(body.grantedToUserId, body.grantedToEmail);
          const existingShare = await this.shareRepository.findOne({
            where: {
              workspaceId: body.workspaceId,
              resourceId: fileId,
              grantedTo: target.userId,
            },
          });
          if (existingShare) {
            const result = await this.sharesService.updateShare(bulkShareActor!, existingShare.id, {
              permission: body.sharePermission as SharePermission,
              expiresAt: body.shareExpiresAt ?? null,
            });
            succeeded.push({ fileId, result });
          } else {
            const result = await this.sharesService.createShare(bulkShareActor!, {
              workspaceId: body.workspaceId,
              resourceType: ShareResourceType.FILE,
              resourceId: fileId,
              grantedToUserId: target.userId,
              permission: body.sharePermission as SharePermission,
              expiresAt: body.shareExpiresAt,
            });
            succeeded.push({ fileId, result });
          }
        }
      };
  
      const chunks: string[][] = [];
      for (let i = 0; i < body.fileIds.length; i += CONCURRENCY) {
        chunks.push(body.fileIds.slice(i, i + CONCURRENCY));
      }
      for (const chunk of chunks) {
        const results = await Promise.allSettled(chunk.map(processFile));
        for (let i = 0; i < results.length; i++) {
          const result = results[i];
          if (result.status === 'rejected') {
            failed.push({
              fileId: chunk[i],
              error: result.reason instanceof Error ? result.reason.message : 'Operation failed.',
            });
          }
        }
      }
  
      const warning =
        failed.length > 0
          ? `${succeeded.length} of ${body.fileIds.length} operations completed. Check results below.`
          : undefined;
  
      await this.auditService.log({
        workspaceId: body.workspaceId,
        userId: actor.id,
        action: `file.bulk.${body.operation}`,
        resourceType: 'file',
        resourceId: body.fileIds.join(',').slice(0, 128),
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: {
          total: body.fileIds.length,
          succeeded: succeeded.length,
          failed: failed.length,
        },
      });
  
      return {
        operation: body.operation,
        total: body.fileIds.length,
        succeeded,
        failed,
        warning,
      };
    }
  
  getBulkRequiredPermissions(operation: BulkFileOperation): Permission[] {
      switch (operation) {
        case BulkFileOperation.DOWNLOAD:
          return [Permission.DOWNLOAD];
        case BulkFileOperation.DELETE:
        case BulkFileOperation.RESTORE:
          return [Permission.DELETE];
        case BulkFileOperation.SHARE:
          return [Permission.SHARE];
        case BulkFileOperation.MOVE:
        case BulkFileOperation.COPY:
        case BulkFileOperation.TAG:
        default:
          return [Permission.EDIT];
      }
    }
  
  async resolveBulkShareTarget(
      grantedToUserId?: string,
      grantedToEmail?: string,
    ): Promise<{ userId: string; email: string }> {
      if (grantedToUserId) {
        const user = await this.userRepository.findOne({ where: { id: grantedToUserId } });
        if (!user) {
          throw new NotFoundException({
            message: 'Share target user not found.',
            errorCode: 'USER_NOT_FOUND',
            suggestedAction: 'Choose an existing user.',
          });
        }
        return { userId: user.id, email: user.email };
      }
  
      if (grantedToEmail) {
        const user = await this.userRepository.findOne({
          where: { email: grantedToEmail.toLowerCase() },
        });
        if (!user) {
          throw new NotFoundException({
            message: 'Share target email is not an authenticated user.',
            errorCode: 'USER_NOT_FOUND',
            suggestedAction: 'Invite the user through identity provider first.',
          });
        }
        return { userId: user.id, email: user.email };
      }
  
      throw new BadRequestException({
        message: 'Share target is required.',
        errorCode: 'SHARE_TARGET_REQUIRED',
        suggestedAction: 'Choose a user or email to share with.',
      });
    }
}
