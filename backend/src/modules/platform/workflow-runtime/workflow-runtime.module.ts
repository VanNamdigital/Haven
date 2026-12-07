import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  ApprovalStepInstanceEntity,
  ApprovalWorkflowInstanceEntity,
} from '@entities/approval-workflow-instance.entity';
import { FileEntity } from '@entities/file.entity';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import { WorkflowRuntimeService } from './workflow-runtime.service';
import { ApprovalExecutorService } from './approval-executor.service';
import { ApprovalsController } from './approvals.controller';
import { WorkflowRuntimeController } from './workflow-runtime.controller';
import { PresetsModule } from '../presets/presets.module';
import { RulesModule } from '../rules/rules.module';
import { MetadataSchemaModule } from '../metadata-schema/metadata-schema.module';
import { ESignModule } from '@modules/esign/esign.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { AuditModule } from '@modules/audit/audit.module';
import { ResourceWorkspaceModule } from '@common/resource-workspace/resource-workspace.module';
import { ApprovalWorkspaceLookup } from './approval-workspace.lookup';
import { ApprovalDeadlinesService } from './approval-deadlines.service';
import { PlatformOutboxModule } from '@platform/platform-outbox.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ApprovalWorkflowInstanceEntity,
      ApprovalStepInstanceEntity,
      FileEntity,
      WorkspaceMemberEntity,
    ]),
    PresetsModule,
    RulesModule,
    MetadataSchemaModule,
    WorkspacesModule,
    ESignModule,
    AuditModule,
    ResourceWorkspaceModule,
    PlatformOutboxModule,
  ],
  controllers: [ApprovalsController, WorkflowRuntimeController],
  providers: [WorkflowRuntimeService, ApprovalExecutorService, ApprovalWorkspaceLookup, ApprovalDeadlinesService],
  exports: [WorkflowRuntimeService, ApprovalExecutorService],
})
export class WorkflowRuntimeModule {}
