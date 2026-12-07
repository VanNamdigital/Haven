import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  FileEntity,
  FileVersionEntity,
  TaskActivityLogEntity,
  TaskAttachmentEntity,
  TaskBoardEntity,
  TaskColumnEntity,
  TaskCommentEntity,
  TaskEntity,
  UserEntity,
  WorkspaceMemberEntity,
} from '@entities/index';
import { AuditModule } from '@modules/audit/audit.module';
import { NotificationsModule } from '@modules/notifications/notifications.module';
import { WsModule } from '@modules/ws/ws.module';
import { WorkspaceDocumentLinksModule } from '@modules/workspace-document-links/workspace-document-links.module';
import { WorkflowsModule } from '@modules/workflows/workflows.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { CapabilitiesModule } from '@modules/capabilities/capabilities.module';
import { TasksController } from './tasks.controller';
import { TaskCapabilityWorkspaceLookup } from './task-capability-workspace.lookup';
import { TasksService } from './tasks.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      TaskEntity,
      TaskBoardEntity,
      TaskColumnEntity,
      TaskCommentEntity,
      TaskAttachmentEntity,
      TaskActivityLogEntity,
      FileEntity,
      FileVersionEntity,
      UserEntity,
      WorkspaceMemberEntity,
    ]),
    WorkspacesModule,
    CapabilitiesModule,
    NotificationsModule,
    WsModule,
    AuditModule,
    WorkspaceDocumentLinksModule,
    WorkflowsModule,
  ],
  controllers: [TasksController],
  providers: [TasksService, TaskCapabilityWorkspaceLookup],
  exports: [TasksService],
})
export class TasksModule {}
