import { Body, Controller, Get, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { pipeline } from 'node:stream/promises';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import { InformationManagementService } from './information-management.service';

class CodeTitleDto {
  @IsString() @Length(1, 128) @Matches(/^[a-zA-Z0-9_.-]+$/) code!: string;
  @IsString() @Length(1, 255) title!: string;
}
class CriterionDto {
  @IsString() @Length(1, 128) key!: string;
  @IsString() @Length(1, 2000) description!: string;
  @IsBoolean() required!: boolean;
}
class RequirementDto extends CodeTitleDto {
  @IsIn(['OIR', 'AIR', 'PIR', 'EIR']) kind!: 'OIR' | 'AIR' | 'PIR' | 'EIR';
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CriterionDto)
  criteria!: CriterionDto[];
}
class PlanDto extends CodeTitleDto {
  @IsString() @Length(1, 128) taskTeam!: string;
  @IsString() @Length(1, 128) contractPackage!: string;
  @IsOptional() @IsUUID() requirementId?: string;
  @IsUUID() responsibleUserId!: string;
  @IsString() @Length(1, 128) milestone!: string;
  @IsDateString() plannedAt!: string;
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  dependencyIds!: string[];
}
class VersionDto {
  @IsInt() @Min(1) expectedVersion!: number;
}
class RescheduleDto extends VersionDto {
  @IsDateString() plannedAt!: string;
  @IsString() @Length(3, 2000) reason!: string;
}
class SubmitDto extends VersionDto {
  @IsUUID() releaseId!: string;
}
class DecisionDto extends VersionDto {
  @IsIn(['ACCEPTED', 'REJECTED']) decision!: 'ACCEPTED' | 'REJECTED';
  @IsString() @Length(3, 2000) comment!: string;
  @IsObject() checks!: Record<string, { passed: boolean; evidence?: string }>;
}
class HandoverDto extends CodeTitleDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  deliverableIds!: string[];
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  recipientIds!: string[];
}
class ReceiptDto {
  @IsString() @Matches(/^[a-f0-9]{64}$/) manifestHash!: string;
  @IsIn(['ACCEPTED', 'REJECTED']) decision!: 'ACCEPTED' | 'REJECTED';
  @IsString() @Length(3, 2000) comment!: string;
}

@Controller('workspaces/:workspaceId/information-management')
@RequireCapability('workflow')
export class InformationManagementController {
  constructor(private readonly service: InformationManagementService) {}
  @Get()
  @RequirePermissions(Permission.VIEW)
  overview(@Param('workspaceId') workspaceId: string, @CurrentUser() actor: { id: string }) {
    return this.service.overview(workspaceId, actor.id);
  }
  @Post('requirements')
  @RequirePermissions(Permission.WORKFLOW_MANAGE)
  requirement(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() actor: { id: string },
    @Body() body: RequirementDto,
  ) {
    return this.service.requirement(workspaceId, actor.id, body);
  }
  @Post('deliverables')
  @RequirePermissions(Permission.TASK_MANAGE)
  plan(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() actor: { id: string },
    @Body() body: PlanDto,
  ) {
    return this.service.plan(workspaceId, actor.id, body);
  }
  @Post('deliverables/:id/reschedule')
  @RequirePermissions(Permission.TASK_MANAGE)
  reschedule(
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @CurrentUser() actor: { id: string },
    @Body() body: RescheduleDto,
  ) {
    return this.service.reschedule(workspaceId, actor.id, id, body);
  }
  @Post('deliverables/:id/submit')
  @RequirePermissions(Permission.EDIT)
  submit(
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @CurrentUser() actor: { id: string },
    @Body() body: SubmitDto,
  ) {
    return this.service.submit(workspaceId, actor.id, id, body);
  }
  @Post('deliverables/:id/decide')
  @RequirePermissions(Permission.APPROVE)
  decide(
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @CurrentUser() actor: { id: string },
    @Body() body: DecisionDto,
  ) {
    return this.service.decide(workspaceId, actor.id, id, body);
  }
  @Post('handovers')
  @RequirePermissions(Permission.SHARE)
  handover(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() actor: { id: string },
    @Body() body: HandoverDto,
  ) {
    return this.service.handover(workspaceId, actor.id, body);
  }
  @Get('handovers/:id')
  @RequirePermissions(Permission.VIEW)
  manifest(
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @CurrentUser() actor: { id: string },
  ) {
    return this.service.getManifest(workspaceId, actor.id, id);
  }
  @Get('handovers/:id/archive')
  @RequirePermissions(Permission.DOWNLOAD)
  async archive(
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @CurrentUser() actor: { id: string },
    @Res() response: Response,
  ) {
    const result = await this.service.archive(workspaceId, actor.id, id);
    response.setHeader('Content-Type', 'application/x-tar');
    response.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);
    response.setHeader('Cache-Control', 'private, no-store');
    await pipeline(result.stream, response);
  }
  @Post('handovers/:id/receipt')
  @RequirePermissions(Permission.VIEW)
  receipt(
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @CurrentUser() actor: { id: string },
    @Body() body: ReceiptDto,
  ) {
    return this.service.receipt(workspaceId, actor.id, id, body);
  }
}
