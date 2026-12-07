import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  FileEntity,
  FileMetadataEntity,
  FileVersionEntity,
  WorkspaceDocumentLinkEntity,
} from '@entities/index';
import { AuditModule } from '@modules/audit/audit.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { WorkspaceDocumentLinksController } from './workspace-document-links.controller';
import { WorkspaceDocumentLinksService } from './workspace-document-links.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      WorkspaceDocumentLinkEntity,
      FileEntity,
      FileVersionEntity,
      FileMetadataEntity,
    ]),
    WorkspacesModule,
    AuditModule,
  ],
  controllers: [WorkspaceDocumentLinksController],
  providers: [WorkspaceDocumentLinksService],
  exports: [WorkspaceDocumentLinksService],
})
export class WorkspaceDocumentLinksModule {}
