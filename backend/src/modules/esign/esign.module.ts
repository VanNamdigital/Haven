import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ESignEnvelopeEntity } from '@entities/approval-workflow-instance.entity';
import { ESignService } from './esign.service';
import { MockEsignConnector, DocuSignConnector } from './mock-esign-connector';
import { StorageModule } from '@modules/storage/storage.module';
import { ESignCallbackController } from './esign-callback.controller';
import { AuditModule } from '@modules/audit/audit.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { ESignController } from './esign.controller';

@Module({
  imports: [StorageModule, AuditModule, WorkspacesModule, TypeOrmModule.forFeature([ESignEnvelopeEntity])],
  providers: [ESignService, MockEsignConnector, DocuSignConnector],
  controllers: [ESignCallbackController, ESignController],
  exports: [ESignService, MockEsignConnector, DocuSignConnector],
})
export class ESignModule {}
