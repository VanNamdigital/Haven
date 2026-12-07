import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  FileAclEntity,
  FileEntity,
  FileTagEntity,
  FileMetadataEntity,
  FileVersionEntity,
  FolderEntity,
  ShareEntity,
  StorageReservationEntity,
  TagEntity,
  UserEntity,
  WorkspaceEntity,
  TrashObjectCleanupEntity,
} from '@entities/index';
import { StorageModule } from '@modules/storage/storage.module';
import { StoragePoolsModule } from '@modules/storage-pools/storage-pools.module';
import { AuditModule } from '@modules/audit/audit.module';
import { JobsModule } from '@modules/jobs/jobs.module';
import { SharesModule } from '@modules/shares/shares.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { FilesController } from './files.controller';
import { FileVersionQueryService } from './file-version-query.service';
import { FilesService } from './files.service';
import { FileAclService } from './file-acl.service';
import { FileScanGateService } from './file-scan-gate.service';
import { WopiController } from './wopi.controller';
import { FileAclController } from './file-acl.controller';
import { FILE_READ_PORT, FILE_REFERENCE_PORT } from './ports';
import { FileReferenceAdapter } from './adapters/file-reference.adapter';
import { FilePreviewSourceAdapter } from './adapters/file-preview-source.adapter';
import { TypeOrmFileReadAdapter } from './adapters/typeorm-file-read.adapter';
import { FILE_PREVIEW_SOURCE_PORT } from './ports/file-preview-source.port';
import { FileBulkService } from './services/file-bulk.service';
import { FileDownloadService } from './services/file-download.service';
import { FileLifecycleService } from './services/file-lifecycle.service';
import { FileQueryService } from './services/file-query.service';
import { FileReservationService } from './services/file-reservation.service';
import { FileRetentionService } from './services/file-retention.service';
import { FileSecurityService } from './services/file-security.service';
import { FileUploadService } from './services/file-upload.service';
import { FileChunkUploadService } from './services/file-chunk-upload.service';
import { FileVersionService } from './services/file-version.service';
import { MetadataSchemaModule } from '@modules/platform/metadata-schema/metadata-schema.module';
import { UploadPolicyModule } from '@modules/platform/upload-policy/upload-policy.module';
import { PreviewModule } from '@platform/preview/preview.module';
import { PdfDeliveryModule } from '@platform/delivery/pdf-delivery.module';
import { ComparisonModule } from './comparison/comparison.module';
import { FileEditLocksModule } from '@common/file-edit-locks.module';

@Module({
  imports: [
    FileEditLocksModule,
    TypeOrmModule.forFeature([
      FileAclEntity,
      FileEntity,
      FileVersionEntity,
      FileMetadataEntity,
      FolderEntity,
      WorkspaceEntity,
      UserEntity,
      TagEntity,
      FileTagEntity,
      ShareEntity,
      StorageReservationEntity,
      TrashObjectCleanupEntity,
    ]),
    StorageModule,
    PdfDeliveryModule,
    ComparisonModule,
    StoragePoolsModule,
    AuditModule,
    JobsModule,
    SharesModule,
    WorkspacesModule,
    MetadataSchemaModule,
    UploadPolicyModule,
    forwardRef(() => PreviewModule),
  ],
  controllers: [FilesController, WopiController, FileAclController],
  providers: [
    FilesService,
    FileVersionQueryService,
    FileAclService,
    FileScanGateService,
    FileBulkService,
    FileDownloadService,
    FileLifecycleService,
    FileQueryService,
    FileReservationService,
    FileRetentionService,
    FileSecurityService,
    FileUploadService,
    FileChunkUploadService,
    FileVersionService,
    TypeOrmFileReadAdapter,
    FileReferenceAdapter,
    FilePreviewSourceAdapter,
    {
      provide: FILE_READ_PORT,
      useExisting: TypeOrmFileReadAdapter,
    },
    {
      provide: FILE_REFERENCE_PORT,
      useExisting: FileReferenceAdapter,
    },
    {
      provide: FILE_PREVIEW_SOURCE_PORT,
      useExisting: FilePreviewSourceAdapter,
    },
  ],
  exports: [
    FilesService,
    FileAclService,
    FileScanGateService,
    FILE_READ_PORT,
    FILE_REFERENCE_PORT,
    FILE_PREVIEW_SOURCE_PORT,
  ],
})
export class FilesModule {}
