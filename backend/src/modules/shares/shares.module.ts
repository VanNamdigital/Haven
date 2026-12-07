import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  FileEntity,
  FileVersionEntity,
  FolderEntity,
  PublicLinkEntity,
  ShareEntity,
  UserEntity,
  WorkspaceEntity,
  WorkspaceMemberEntity,
} from '@entities/index';
import { AuditModule } from '@modules/audit/audit.module';
import { NotificationsModule } from '@modules/notifications/notifications.module';
import { StorageModule } from '@modules/storage/storage.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { SharesController } from './shares.controller';
import { SharesService } from './shares.service';
import { PdfDeliveryModule } from '@platform/delivery/pdf-delivery.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ShareEntity,
      PublicLinkEntity,
      FileEntity,
      FileVersionEntity,
      FolderEntity,
      UserEntity,
      WorkspaceEntity,
      WorkspaceMemberEntity,
    ]),
    AuditModule,
    NotificationsModule,
    StorageModule,
    PdfDeliveryModule,
    WorkspacesModule,
  ],
  controllers: [SharesController],
  providers: [SharesService],
  exports: [SharesService],
})
export class SharesModule {}
