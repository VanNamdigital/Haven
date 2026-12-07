import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  TaskActivityLogEntity,
  TaskBoardEntity,
  TaskColumnEntity,
  TaskEntity,
} from '@entities/index';
import { NotificationsModule } from '@modules/notifications/notifications.module';
import { WsModule } from '@modules/ws/ws.module';
import { WorkspaceDocumentLinksModule } from '@modules/workspace-document-links/workspace-document-links.module';
import { WorkflowTasksService } from './workflow-tasks.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      TaskEntity,
      TaskBoardEntity,
      TaskColumnEntity,
      TaskActivityLogEntity,
    ]),
    NotificationsModule,
    WsModule,
    WorkspaceDocumentLinksModule,
  ],
  providers: [WorkflowTasksService],
  exports: [WorkflowTasksService],
})
export class WorkflowTasksModule {}
