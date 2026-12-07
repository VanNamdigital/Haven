import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { ApprovalExecutorService } from '@modules/platform/workflow-runtime/approval-executor.service';
import { IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { RequireCapability } from '@common/decorators/capability.decorator';
class DelegateDto {
  @IsUUID() userId!: string;
  @IsString() @Length(3, 2000) reason!: string;
}

class DecideDto {
  @IsIn(['APPROVED', 'REJECTED'])
  decision!: 'APPROVED' | 'REJECTED';
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}

class InboxQueryDto {
  @IsOptional()
  @IsUUID()
  workspaceId?: string;
}

@ApiTags('Approvals')
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly executor: ApprovalExecutorService) {}

  @Get('inbox')
  // Authentication is global; each returned assignment is permission-checked.
  async inbox(@CurrentUser() user: { id: string }, @Query() query: InboxQueryDto) {
    const steps = await this.executor.listInbox(user.id, query.workspaceId);
    return {
      items: steps.map((step) => ({
        id: step.id,
        workflowInstanceId: step.workflowInstanceId,
        stepKey: step.stepKey,
        status: step.status,
        approverUserId: step.approverUserId,
        decisionComment: step.decisionComment,
        eSignEnvelopeId: step.eSignEnvelopeId,
        dueAt: step.dueAt,
        overdue: Boolean(step.dueAt && step.dueAt < new Date()),
        allowDelegation:
          this.executor.describeStepDef(step.workflowInstance!, step.stepKey)?.allowDelegation ??
          false,
        workflow: step.workflowInstance
          ? {
              id: step.workflowInstance.id,
              workspaceId: step.workflowInstance.workspaceId,
              workflowKey: step.workflowInstance.workflowKey,
              resourceType: step.workflowInstance.resourceType,
              resourceId: step.workflowInstance.resourceId,
              status: step.workflowInstance.status,
              resourceSnapshot: step.workflowInstance.resourceSnapshot,
              resourceSnapshotHash: step.workflowInstance.resourceSnapshotHash,
            }
          : null,
      })),
    };
  }

  @Post(':instanceId/steps/:stepId/delegate')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.APPROVE)
  delegate(
    @Param('instanceId') instanceId: string,
    @Param('stepId') stepId: string,
    @Body() body: DelegateDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.executor.delegate({ instanceId, stepId, actorId: user.id, ...body });
  }
  @Get(':instanceId/delegates')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.APPROVE)
  delegates(@Param('instanceId') instanceId: string, @CurrentUser() user: { id: string }) {
    return this.executor.delegates(instanceId, user.id);
  }

  @Post(':instanceId/steps/:stepId/decide')
  @RequireCapability('workflow')
  @RequirePermissions(Permission.APPROVE)
  async decide(
    @Param('instanceId') instanceId: string,
    @Param('stepId') stepId: string,
    @Body() dto: DecideDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.executor.decide({
      instanceId,
      stepId,
      decision: dto.decision,
      approverUserId: user.id,
      comment: dto.comment,
    });
  }
}
