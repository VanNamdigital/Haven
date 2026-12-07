import { QuarantineCleanupModule } from '@modules/files/quarantine-cleanup.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import appConfig from '@config/app.config';
import { envValidationSchema } from '@config/env.validation';
import { DatabaseModule } from '@modules/database/database.module';
import { StorageModule } from '@modules/storage/storage.module';
import { AuditModule } from '@modules/audit/audit.module';
import { JobsModule } from '@modules/jobs/jobs.module';
import { PlatformEventsModule } from '@platform/platform-events.module';
import { PdfDeliveryModule } from '@platform/delivery/pdf-delivery.module';
import { pluginModules } from './generated/plugins.registry';
import { ESignModule } from '@modules/esign/esign.module';
import { ComparisonModule } from '@modules/files/comparison/comparison.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig],
      validationSchema: envValidationSchema,
      validationOptions: {
        abortEarly: false,
      },
    }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    StorageModule,
    AuditModule,
    JobsModule,
    ESignModule,
    ComparisonModule,
    QuarantineCleanupModule,
    PdfDeliveryModule,
    ...pluginModules,
    // Workers own durable outbox draining too, so delivery resumes when API
    // replicas are stopped or restarted.
    PlatformEventsModule,
  ],
})
export class WorkerModule {}
