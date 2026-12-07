import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FileEntity } from '@entities/file.entity';
import { JobEntity } from '@entities/job.entity';
import { FileVersionEntity } from '@entities/file-version.entity';
import { FileMetadataEntity } from '@entities/file-metadata.entity';
import { StorageReservationEntity } from '@entities/storage-reservation.entity';
import { StorageModule } from '@modules/storage/storage.module';
import { StoragePoolsModule } from '@modules/storage-pools/storage-pools.module';
import { AuditModule } from '@modules/audit/audit.module';
import { NotificationsModule } from '@modules/notifications/notifications.module';
import { JOB_DISPATCH_PORT } from '@platform/ports';
import { PlatformOutboxModule } from '@platform/platform-outbox.module';
import { JobsService } from './jobs.service';
import { JobsController } from './jobs.controller';
import { ScanStorageTransferService } from './scan-storage-transfer.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      JobEntity,
      FileMetadataEntity,
      FileEntity,
      FileVersionEntity,
      StorageReservationEntity,
    ]),
    StorageModule,
    StoragePoolsModule,
    AuditModule,
    NotificationsModule,
    PlatformOutboxModule,
  ],
  providers: [
    ScanStorageTransferService,
    JobsService,
    {
      provide: JOB_DISPATCH_PORT,
      useExisting: JobsService,
    },
  ],
  controllers: [JobsController],
  exports: [JobsService, JOB_DISPATCH_PORT],
})
export class JobsModule {}
