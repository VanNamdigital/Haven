import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FolderEntity } from '@entities/folder.entity';
import { FileEntity } from '@entities/file.entity';
import { FileMetadataEntity, FileVersionEntity, WorkspaceEntity } from '@entities/index';
import { AuditModule } from '@modules/audit/audit.module';
import { StorageModule } from '@modules/storage/storage.module';
import { StoragePoolsModule } from '@modules/storage-pools/storage-pools.module';
import { FoldersController } from './folders.controller';
import { FoldersService } from './folders.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([FolderEntity, FileEntity, FileVersionEntity, FileMetadataEntity, WorkspaceEntity]),
    AuditModule,
    StorageModule,
    StoragePoolsModule,
  ],
  controllers: [FoldersController],
  providers: [FoldersService],
  exports: [FoldersService],
})
export class FoldersModule {}
