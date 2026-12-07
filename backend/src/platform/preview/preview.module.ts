import { forwardRef, Module } from '@nestjs/common';
import { AuditModule } from '@modules/audit/audit.module';
import { FilesModule } from '@modules/files/files.module';
import { JobsModule } from '@modules/jobs/jobs.module';
import { StorageModule } from '@modules/storage/storage.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { FILE_PREVIEW_PORT } from '@modules/files/ports/file-preview.port';
import { FilePreviewAdapter } from './file-preview.adapter';
import { FilePreviewContentService } from './file-preview-content.service';
import { FilePreviewService } from './file-preview.service';
import { FileWopiService } from './file-wopi.service';
import { PdfDeliveryModule } from '@platform/delivery/pdf-delivery.module';
import { FileEditLocksModule } from '@common/file-edit-locks.module';

/** Platform composition for Preview/WOPI; Drive Core only consumes its port. */
@Module({
  imports: [AuditModule, forwardRef(() => FilesModule), JobsModule, StorageModule, WorkspacesModule, PdfDeliveryModule, FileEditLocksModule],
  providers: [
    FilePreviewAdapter,
    FilePreviewContentService,
    FilePreviewService,
    FileWopiService,
    {
      provide: FILE_PREVIEW_PORT,
      useExisting: FilePreviewAdapter,
    },
  ],
  exports: [FILE_PREVIEW_PORT],
})
export class PreviewModule {}
