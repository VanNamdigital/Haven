import { Module } from '@nestjs/common';
import { StorageModule } from '@modules/storage/storage.module';
import { EmailModule } from '@modules/email/email.module';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { MetricsService } from './metrics.service';

@Module({
  imports: [StorageModule, EmailModule],
  controllers: [HealthController],
  providers: [HealthService, MetricsService],
  exports: [MetricsService],
})
export class HealthModule {}
