import { Module } from '@nestjs/common';
import { AuditModule } from '@modules/audit/audit.module';
import { StorageModule } from '@modules/storage/storage.module';
import { StoragePoolsModule } from '@modules/storage-pools/storage-pools.module';
import { QuarantineCleanupService } from './services/quarantine-cleanup.service';

@Module({ imports: [AuditModule, StorageModule, StoragePoolsModule], providers: [QuarantineCleanupService], exports: [QuarantineCleanupService] })
export class QuarantineCleanupModule {}
