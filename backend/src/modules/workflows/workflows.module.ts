import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  ApprovalActionEntity,
  FileEntity,
  FileVersionEntity,
  UserEntity,
  WorkflowInstanceEntity,
  WorkflowStepEntity,
  WorkflowStepInstanceEntity,
  WorkflowTemplateEntity,
  WorkflowTemplateVersionEntity,
  WorkspaceMemberEntity,
} from '@entities/index';
import { AuditModule } from '@modules/audit/audit.module';
import { NotificationsModule } from '@modules/notifications/notifications.module';
import { WorkflowTasksModule } from '@modules/tasks/workflow-tasks.module';
import { WsModule } from '@modules/ws/ws.module';
import { WorkspaceDocumentLinksModule } from '@modules/workspace-document-links/workspace-document-links.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { CapabilitiesModule } from '@modules/capabilities/capabilities.module';
import { PlatformEventsModule } from '@platform/platform-events.module';
import { WorkflowsController } from './workflows.controller';
import { WorkflowCapabilityWorkspaceLookup } from './workflow-capability-workspace.lookup';
import { WorkflowsService } from './workflows.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      WorkflowTemplateEntity,
      WorkflowTemplateVersionEntity,
      WorkflowStepEntity,
      WorkflowInstanceEntity,
      WorkflowStepInstanceEntity,
      ApprovalActionEntity,
      FileEntity,
      FileVersionEntity,
      UserEntity,
      WorkspaceMemberEntity,
    ]),
    WorkspacesModule,
    CapabilitiesModule,
    PlatformEventsModule,
    NotificationsModule,
    WsModule,
    AuditModule,
    WorkspaceDocumentLinksModule,
    WorkflowTasksModule,
  ],
  controllers: [WorkflowsController],
  providers: [WorkflowsService, WorkflowCapabilityWorkspaceLookup],
  exports: [WorkflowsService],
})
export class WorkflowsModule {}
