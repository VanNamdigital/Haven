import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { OBJECT_STORAGE_PORT } from '@platform/ports';
import { StorageService } from './storage.service';
import { ObjectCleanupService } from './object-cleanup.service';

@Module({
  imports: [ConfigModule],
  providers: [
    StorageService,
    ObjectCleanupService,
    {
      provide: OBJECT_STORAGE_PORT,
      useExisting: StorageService,
    },
  ],
  exports: [StorageService, OBJECT_STORAGE_PORT],
})
export class StorageModule {}
