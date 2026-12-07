import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FileEntity, FileVersionEntity } from '@entities/index';
import { Repository } from 'typeorm';
import type { FileReadModel, FileReadPort, FileVersionReadModel } from '../ports';
import { toFileReadModel, toFileVersionReadModel } from './file-core-read-model';

/**
 * Infrastructure-backed implementation of the narrow Drive Core read port.
 *
 * It is deliberately separate from FilesService: the latter remains the
 * compatibility facade for controllers while higher layers can request only
 * the binary-free model they need.
 */
@Injectable()
export class TypeOrmFileReadAdapter implements FileReadPort {
  constructor(
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly fileVersionRepository: Repository<FileVersionEntity>,
  ) {}

  async findFile(fileId: string): Promise<FileReadModel | null> {
    const file = await this.fileRepository.findOne({
      where: { id: fileId },
      select: {
        id: true,
        workspaceId: true,
        currentVersionId: true,
        isDeleted: true,
      },
    });

    return file ? toFileReadModel(file) : null;
  }

  async findFileVersion(fileVersionId: string): Promise<FileVersionReadModel | null> {
    const version = await this.fileVersionRepository.findOne({
      where: { id: fileVersionId },
      relations: { file: true },
    });

    return version ? toFileVersionReadModel(version) : null;
  }
}
