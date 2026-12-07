import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  FileEntity,
  FolderEntity,
  IssueAttachmentEntity,
  IssueEntity,
  IssueLocationEntity,
  IssueMentionEntity,
  IssueMessageEntity,
  IssueWatcherEntity,
  UserEntity,
  WorkspaceMemberEntity,
} from '@entities/index';
import { AuditModule } from '@modules/audit/audit.module';
import { NotificationsModule } from '@modules/notifications/notifications.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { CapabilitiesModule } from '@modules/capabilities/capabilities.module';
import { PlatformEventsModule } from '@platform/platform-events.module';
import { IssuesController } from './issues.controller';
import { IssueCapabilityWorkspaceLookup } from './issue-capability-workspace.lookup';
import { IssuesService } from './issues.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      IssueEntity,
      IssueMessageEntity,
      IssueAttachmentEntity,
      IssueMentionEntity,
      IssueLocationEntity,
      IssueWatcherEntity,
      FileEntity,
      FolderEntity,
      UserEntity,
      WorkspaceMemberEntity,
    ]),
    WorkspacesModule,
    CapabilitiesModule,
    PlatformEventsModule,
    NotificationsModule,
    AuditModule,
  ],
  controllers: [IssuesController],
  providers: [IssuesService, IssueCapabilityWorkspaceLookup],
  exports: [IssuesService],
})
export class IssuesModule {}
