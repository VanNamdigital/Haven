import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { WorkflowApprovalMode, WorkflowAssigneeType } from '@entities/enums';
import { PaginationQueryDto } from '@common/dto/pagination-query.dto';

export class WorkflowStepDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsInt()
  @Min(1)
  stepOrder!: number;

  @IsString()
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(WorkflowApprovalMode)
  approvalMode?: WorkflowApprovalMode;

  @IsEnum(WorkflowAssigneeType)
  assigneeType!: WorkflowAssigneeType;

  @IsString()
  @MaxLength(255)
  assigneeValue!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  deadlineHours?: number;

  @IsOptional()
  @IsBoolean()
  allowReject?: boolean;

  @IsOptional()
  @IsBoolean()
  allowRequestChanges?: boolean;

  @IsOptional()
  @IsBoolean()
  allowDelegate?: boolean;
}

export class CreateWorkflowTemplateDto {
  @IsUUID()
  workspaceId!: string;

  @IsString()
  @MaxLength(255)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  documentType?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepDto)
  steps!: WorkflowStepDto[];
}

export class UpdateWorkflowTemplateDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  documentType?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepDto)
  steps?: WorkflowStepDto[];
}

export class StartWorkflowDto {
  @IsUUID()
  workspaceId!: string;

  @IsUUID()
  workflowTemplateId!: string;

  @IsOptional()
  @IsString()
  comment?: string;
}

export class WorkflowTemplateQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  workspaceId?: string;
}

export class WorkflowInstanceQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  workspaceId?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsUUID()
  fileId?: string;

  @IsOptional()
  @IsUUID()
  assigneeId?: string;
}

export class WorkflowActionDto {
  @IsOptional()
  @IsString()
  comment?: string;
}

export class DelegateWorkflowDto {
  @IsUUID()
  assigneeId!: string;

  @IsOptional()
  @IsString()
  comment?: string;
}
