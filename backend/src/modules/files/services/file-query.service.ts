import { BadRequestException, Injectable, NotFoundException, Optional, Inject } from '@nestjs/common';
import { FILE_POLICY_PORT, type FilePolicyPort } from '@platform/ports';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  FileEntity,
  FileMetadataEntity,
  FileVersionEntity,
  FolderEntity,
  WorkspaceEntity,
} from '@entities/index';
import { FileListItem } from '../file-service.types';

@Injectable()
export class FileQueryService {
  constructor(
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepository: Repository<WorkspaceEntity>,
    @InjectRepository(FolderEntity)
    private readonly folderRepository: Repository<FolderEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly versionRepository: Repository<FileVersionEntity>,
    @InjectRepository(FileMetadataEntity)
    private readonly metadataRepository: Repository<FileMetadataEntity>,
    @Optional() @Inject(FILE_POLICY_PORT) private readonly filePolicy?: FilePolicyPort,
  ) {}

  async getWorkspace(workspaceId: string): Promise<WorkspaceEntity> {
      const workspace = await this.workspaceRepository.findOne({ where: { id: workspaceId } });
      if (!workspace) {
        throw new NotFoundException({
          message: 'Workspace not found.',
          errorCode: 'WORKSPACE_NOT_FOUND',
          suggestedAction: 'Check workspaceId and retry.',
        });
      }
      return workspace;
    }
  
  async getFolder(workspaceId: string, folderId: string): Promise<FolderEntity> {
      const folder = await this.folderRepository.findOne({
        where: {
          id: folderId,
          workspaceId,
          isDeleted: false,
        },
      });
  
      if (!folder) {
        throw new NotFoundException({
          message: 'Destination folder not found.',
          errorCode: 'FOLDER_NOT_FOUND',
          suggestedAction: 'Select an existing folder and retry.',
        });
      }
  
      return folder;
    }
  
  async resolveFileWithVersion(fileId: string, workspaceId: string): Promise<FileEntity> {
      const file = await this.fileRepository.findOne({
        where: {
          id: fileId,
          workspaceId,
        },
      });
  
      if (!file) {
        throw new NotFoundException({
          message: 'File not found.',
          errorCode: 'FILE_NOT_FOUND',
          suggestedAction: 'Refresh and retry with an existing file.',
        });
      }
  
      return file;
    }

  findVersion(fileId: string, versionId: string): Promise<FileVersionEntity | null> {
    return this.versionRepository.findOne({ where: { id: versionId, fileId } });
  }

  findMetadata(fileId: string): Promise<FileMetadataEntity | null> {
    return this.metadataRepository.findOne({ where: { fileId } });
  }
  
  async attachCurrentVersionNumbers(items: FileEntity[]): Promise<FileListItem[]> {
      const currentVersionIds = Array.from(
        new Set(items.map((file) => file.currentVersionId).filter((id): id is string => Boolean(id))),
      );
  
      if (currentVersionIds.length === 0) {
        return items.map((file) =>
          Object.assign(file, { currentVersionNumber: null, versionNumber: null }),
        );
      }
  
      const versions = await this.versionRepository.find({
        where: { id: In(currentVersionIds) },
        select: { id: true, versionNumber: true },
      });
      const versionMap = new Map(versions.map((version) => [version.id, version.versionNumber]));
  
      return items.map((file) => {
        const currentVersionNumber = file.currentVersionId
          ? (versionMap.get(file.currentVersionId) ?? null)
          : null;
        return Object.assign(file, {
          currentVersionNumber,
          versionNumber: currentVersionNumber,
        });
      });
    }
  
  async getNextSequenceNumber(input: {
    workspaceId: string;
    folderId?: string;
    prefix: string;
    extension: string;
  }): Promise<{ nextSequence: string; currentMax: number; suggestedFileName: string }> {
    const prefix = input.prefix.trim();
    const extension = input.extension.replace(/^\./, '').trim();
    if (!prefix || prefix.length > 153 || !/^[\w.-]+$/.test(prefix)) {
      throw new BadRequestException({
        message: 'A valid filename prefix is required.',
        errorCode: 'INVALID_SEQUENCE_PREFIX',
      });
    }
    if (!extension || extension.length > 32 || !/^[\w-]+$/.test(extension)) {
      throw new BadRequestException({
        message: 'A valid filename extension is required.',
        errorCode: 'INVALID_SEQUENCE_EXTENSION',
      });
    }

    let folderId = input.folderId;
    if (folderId) {
      await this.getFolder(input.workspaceId, folderId);
    } else {
      folderId = undefined;
    }

    const escapedPrefix = prefix.replace(/\./g, '\\.');
    const escapedExtension = extension.replace(/\./g, '\\.');
    const matcher = `^${escapedPrefix}-([0-9]{4,6})\\.${escapedExtension}$`;
    const query = this.fileRepository
      .createQueryBuilder('file')
      .select('MAX(SUBSTRING(file.name FROM :matcher)::integer)', 'currentMax')
      .where('file.workspaceId = :workspaceId', { workspaceId: input.workspaceId })
      .andWhere('file.isDeleted = false')
      .andWhere('file.name ~* :matcher', { matcher });
    if (folderId) query.andWhere('file.folderId = :folderId', { folderId });
    const result = await query.getRawOne<{ currentMax: string | null }>();
    const currentMax = Number(result?.currentMax ?? 0);
    if (currentMax >= 999999) {
      throw new BadRequestException({
        message: 'The sequence range is exhausted for this prefix and extension.',
        errorCode: 'SEQUENCE_RANGE_EXHAUSTED',
      });
    }
    const nextSequence = String(currentMax + 1).padStart(4, '0');
    const cleanExtension = extension.replace(/^\./, '');
    return {
      nextSequence,
      currentMax,
      suggestedFileName: `${prefix}-${nextSequence}.${cleanExtension}`,
    };
  }

  async listByFolder(
      workspaceId: string,
      folderId: string,
      options?: { take?: number; skip?: number; actorId?: string },
    ): Promise<{ items: FileListItem[]; total: number }> {
      await this.getFolder(workspaceId, folderId);
      const requestedTake = Number(options?.take ?? 200);
      const requestedSkip = Number(options?.skip ?? 0);
      const take = Math.min(Math.max(Number.isFinite(requestedTake) ? requestedTake : 200, 1), 1000);
      const skip = Math.max(Number.isFinite(requestedSkip) ? requestedSkip : 0, 0);
      if (this.filePolicy?.visibilityCondition) {
        const [items, total] = await this.fileRepository.createQueryBuilder('file')
          .where('file.workspace_id=:workspaceId AND file.folder_id=:folderId AND file.is_deleted=false', { workspaceId, folderId })
          .andWhere(this.filePolicy.visibilityCondition('file', ':policyActor'), { policyActor: options?.actorId ?? null })
          .orderBy('file.name', 'ASC').take(take).skip(skip).getManyAndCount();
        return { items: await this.attachCurrentVersionNumbers(items), total };
      }
      const [items, total] = await this.fileRepository.findAndCount({
        where: {
          workspaceId,
          folderId,
          isDeleted: false,
        },
        order: {
          name: 'ASC',
        },
        take,
        skip,
      });
      return { items: await this.attachCurrentVersionNumbers(items), total };
    }
  
  async listTrash(
      workspaceId: string,
      options?: { take?: number; skip?: number; actorId?: string },
    ): Promise<{ items: FileListItem[]; total: number }> {
      const take = Math.min(options?.take ?? 200, 1000);
      const skip = options?.skip ?? 0;
      if (this.filePolicy?.visibilityCondition) {
        const [items, total] = await this.fileRepository.createQueryBuilder('file')
          .where('file.workspace_id=:workspaceId AND file.is_deleted=true', { workspaceId })
          .andWhere(this.filePolicy.visibilityCondition('file', ':policyActor'), { policyActor: options?.actorId ?? null })
          .orderBy('file.deleted_at', 'DESC').take(take).skip(skip).getManyAndCount();
        return { items: await this.attachCurrentVersionNumbers(items), total };
      }
      const [items, total] = await this.fileRepository.findAndCount({
        where: {
          workspaceId,
          isDeleted: true,
        },
        order: {
          deletedAt: 'DESC',
        },
        take,
        skip,
      });
      return { items: await this.attachCurrentVersionNumbers(items), total };
    }
}
