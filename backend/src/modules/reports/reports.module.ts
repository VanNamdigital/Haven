import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  IssueEntity,
  JobEntity,
  TaskEntity,
  WorkflowInstanceEntity,
  WorkflowStepInstanceEntity,
  WorkspaceEntity,
} from '@entities/index';
import { AuditModule } from '@modules/audit/audit.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      TaskEntity,
      WorkflowInstanceEntity,
      WorkflowStepInstanceEntity,
      IssueEntity,
      JobEntity,
      WorkspaceEntity,
    ]),
    WorkspacesModule,
    AuditModule,
  ],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
