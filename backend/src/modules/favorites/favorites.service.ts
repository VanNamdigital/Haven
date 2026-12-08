import { ForbiddenException, Injectable, NotFoundException, Optional, Inject } from '@nestjs/common';
import { FILE_POLICY_PORT, type FilePolicyPort } from '@platform/ports';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FavoriteEntity } from '@entities/favorite.entity';
import { FileEntity } from '@entities/file.entity';

@Injectable()
export class FavoritesService {
  constructor(
    @InjectRepository(FavoriteEntity)
    private readonly favoriteRepository: Repository<FavoriteEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @Optional() @Inject(FILE_POLICY_PORT) private readonly filePolicy?: FilePolicyPort,
  ) {}

  async add(userId: string, fileId: string, workspaceId?: string): Promise<FavoriteEntity> {
    const file = await this.fileRepository.findOne({ where: { id: fileId, isDeleted: false } });
    if (!file) {
      throw new NotFoundException({
        message: 'Cannot favorite a non-existent file.',
        errorCode: 'FILE_NOT_FOUND',
        suggestedAction: 'Choose an existing file and retry.',
      });
    }

    const effectiveWorkspaceId = workspaceId ?? file.workspaceId;
    if (file.workspaceId !== effectiveWorkspaceId) {
      throw new ForbiddenException({
        message: 'File does not belong to the specified workspace.',
        errorCode: 'FAVORITE_WORKSPACE_MISMATCH',
      });
    }

    const record = this.favoriteRepository.create({
      userId,
      fileId,
    });

    return this.favoriteRepository.save(record);
  }

  async remove(userId: string, fileId: string): Promise<void> {
    await this.favoriteRepository.delete({ userId, fileId });
  }

  async list(userId: string, workspaceId?: string): Promise<FavoriteEntity[]> {
    const query = this.favoriteRepository
      .createQueryBuilder('favorite')
      .leftJoinAndSelect('favorite.file', 'file')
      .where('favorite.userId = :userId', { userId })
      .andWhere('file.isDeleted = false')
      .orderBy('favorite.createdAt', 'DESC');

    if (workspaceId) {
      query.andWhere('file.workspaceId = :workspaceId', { workspaceId });
    }
    if (this.filePolicy?.visibilityCondition) query.andWhere(this.filePolicy.visibilityCondition('file', ':policyActor'), { policyActor: userId });

    return query.getMany();
  }
}
