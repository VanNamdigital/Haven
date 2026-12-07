import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogEntity } from '@entities/audit-log.entity';
import { AUDIT_SINK } from '@platform/ports';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';

@Module({
  imports: [TypeOrmModule.forFeature([AuditLogEntity])],
  controllers: [AuditController],
  providers: [
    AuditService,
    {
      provide: AUDIT_SINK,
      useExisting: AuditService,
    },
  ],
  exports: [AuditService, AUDIT_SINK],
})
export class AuditModule {}
