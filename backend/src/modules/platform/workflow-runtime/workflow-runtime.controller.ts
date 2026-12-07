import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { WorkflowRuntimeService } from './workflow-runtime.service';

class TransitionFileDto {
  @IsString()
  @Length(1, 64)
  @Matches(/^[a-zA-Z0-9_-]+$/)
  fromState!: string;

  @IsString()
  @Length(1, 64)
  @Matches(/^[a-zA-Z0-9_-]+$/)
  toState!: string;
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}

class StartApprovalDto {
  @IsOptional()
  @IsUUID()
  expectedFileVersionId?: string;
}

@Controller('files/:fileId')
@RequireCapability('workflow')
export class WorkflowRuntimeController {
  constructor(private readonly runtime: WorkflowRuntimeService) {}

  @Post('lifecycle/transition')
  @RequirePermissions(Permission.EDIT)
  transition(
    @Param('fileId') fileId: string,
    @Body() body: TransitionFileDto,
    @CurrentUser() actor: { id: string },
  ) {
    return this.runtime.transition({
      fileId,
      fromState: body.fromState,
      toState: body.toState,
      actorId: actor.id,
      metadata: {},
      reason: body.reason,
    });
  }

  @Get('lifecycle/history')
  @RequirePermissions(Permission.VIEW)
  history(@Param('fileId') fileId: string, @CurrentUser() actor: { id: string }) {
    return this.runtime.history(fileId, actor.id);
  }

  @Post('approvals/:workflowKey/start')
  @RequirePermissions(Permission.EDIT)
  startApproval(
    @Param('fileId') fileId: string,
    @Param('workflowKey') workflowKey: string,
    @Body() body: StartApprovalDto,
    @CurrentUser() actor: { id: string },
  ) {
    return this.runtime.startApproval({ fileId, workflowKey, actorId: actor.id, expectedFileVersionId: body.expectedFileVersionId });
  }
}
