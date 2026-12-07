import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FileEntity } from '@entities/file.entity';
import { FileTagEntity } from '@entities/file-tag.entity';
import { TagEntity } from '@entities/tag.entity';
import { CreateTagDto, UpdateFileTagsDto, UpdateTagDto } from './dto-tags';
import { AuditService } from '@modules/audit/audit.service';

@Injectable()
export class TagsService {
  constructor(
    @InjectRepository(TagEntity)
    private readonly tagRepository: Repository<TagEntity>,
    @InjectRepository(FileTagEntity)
    private readonly fileTagRepository: Repository<FileTagEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    private readonly auditService: AuditService,
  ) {}

  async create(actor: { id: string }, body: CreateTagDto): Promise<TagEntity> {
    const existing = await this.tagRepository.findOne({
      where: {
        workspaceId: body.workspaceId,
        name: body.name,
      },
    });

    if (existing) {
      throw new ConflictException({
        message: 'Tag already exists.',
        errorCode: 'TAG_EXISTS',
        suggestedAction: 'Use an existing tag or choose a unique tag name.',
      });
    }

    const tag = this.tagRepository.create({
      workspaceId: body.workspaceId,
      name: body.name,
      parentId: body.parentId ?? null,
    });

    const saved = await this.tagRepository.save(tag);

    await this.auditService.log({
      workspaceId: body.workspaceId,
      userId: actor.id,
      action: 'tag.create',
      resourceType: 'tag',
      resourceId: saved.id,
    });

    return saved;
  }

  async list(workspaceId: string): Promise<TagEntity[]> {
    return this.tagRepository.find({
      where: { workspaceId },
      order: { name: 'ASC' },
    });
  }

  async setFileTags(
    actor: { id: string },
    workspaceId: string,
    fileId: string,
    body: UpdateFileTagsDto,
  ): Promise<FileTagEntity[]> {
    const file = await this.fileRepository.findOne({ where: { id: fileId, workspaceId, isDeleted: false } });
    if (!file) {
      throw new NotFoundException({
        message: 'File not found.',
        errorCode: 'FILE_NOT_FOUND',
        suggestedAction: 'Choose an existing file and retry.',
      });
    }

    if (body.tagIds.length > 0) {
      const count = await this.tagRepository.count({
        where: body.tagIds.map((tagId) => ({ id: tagId, workspaceId })),
      });
      if (count !== body.tagIds.length) {
        throw new NotFoundException({
          message: 'One or more tags do not exist in this workspace.',
          errorCode: 'TAG_NOT_FOUND',
          suggestedAction: 'Refresh tags and retry.',
        });
      }
    }

    await this.fileTagRepository.delete({ fileId });

    const mappings = body.tagIds.map((tagId) =>
      this.fileTagRepository.create({
        fileId,
        tagId,
      }),
    );

    const saved = await this.fileTagRepository.save(mappings);

    await this.auditService.log({
      workspaceId,
      userId: actor.id,
      action: 'file.tags.update',
      resourceType: 'file',
      resourceId: fileId,
      details: {
        tagIds: body.tagIds,
      },
    });

    return saved;
  }

  async update(actor: { id: string }, tagId: string, body: UpdateTagDto): Promise<TagEntity> {
    const tag = await this.tagRepository.findOne({ where: { id: tagId } });
    if (!tag) {
      throw new NotFoundException({
        message: 'Tag not found.',
        errorCode: 'TAG_NOT_FOUND',
        suggestedAction: 'Choose an existing tag and retry.',
      });
    }

    const existing = await this.tagRepository.findOne({
      where: { workspaceId: tag.workspaceId, name: body.name },
    });
    if (existing && existing.id !== tagId) {
      throw new ConflictException({
        message: 'Tag name already exists in this workspace.',
        errorCode: 'TAG_EXISTS',
        suggestedAction: 'Use an existing tag or choose a unique tag name.',
      });
    }

    tag.name = body.name;
    tag.parentId = body.parentId ?? tag.parentId;
    const saved = await this.tagRepository.save(tag);

    await this.auditService.log({
      workspaceId: tag.workspaceId,
      userId: actor.id,
      action: 'tag.update',
      resourceType: 'tag',
      resourceId: saved.id,
    });

    return saved;
  }

  async delete(actor: { id: string }, tagId: string): Promise<void> {
    const tag = await this.tagRepository.findOne({ where: { id: tagId } });
    if (!tag) {
      throw new NotFoundException({
        message: 'Tag not found.',
        errorCode: 'TAG_NOT_FOUND',
        suggestedAction: 'Choose an existing tag and retry.',
      });
    }

    await this.tagRepository.remove(tag);

    await this.auditService.log({
      workspaceId: tag.workspaceId,
      userId: actor.id,
      action: 'tag.delete',
      resourceType: 'tag',
      resourceId: tagId,
    });
  }
}