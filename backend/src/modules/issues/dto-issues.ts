import { IsArray, IsDateString, IsEnum, IsInt, IsObject, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import {
  IssueAttachmentType,
  IssueLocationType,
  IssuePriority,
  IssueStatus,
  IssueTargetType,
  TaskIssueCategory,
  TaskSeverity,
} from '@entities/enums';
import { PaginationQueryDto } from '@common/dto/pagination-query.dto';

export class IssueListQueryDto extends PaginationQueryDto {}

class IssueLocationDto {
  @IsEnum(IssueLocationType)
  locationType!: IssueLocationType;

  @IsOptional()
  @IsInt()
  @Min(1)
  pageNumber?: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  objectId?: string;

  @IsOptional()
  positionX?: number;

  @IsOptional()
  positionY?: number;

  @IsOptional()
  positionZ?: number;

  @IsOptional()
  @IsObject()
  bboxJson?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  cameraState?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  metadataJson?: Record<string, unknown>;
}

export class CreateIssueDto {
  @IsUUID()
  workspaceId!: string;

  @IsEnum(IssueTargetType)
  targetType!: IssueTargetType;

  @IsUUID()
  targetId!: string;

  @IsString()
  @MaxLength(255)
  title!: string;

  @IsString()
  description!: string;

  @IsOptional()
  @IsEnum(IssuePriority)
  priority?: IssuePriority;

  @IsOptional()
  @IsEnum(TaskSeverity)
  severity?: TaskSeverity;

  @IsOptional()
  @IsEnum(TaskIssueCategory)
  issueCategory?: TaskIssueCategory;

  @IsOptional()
  @IsString()
  rootCause?: string;

  @IsOptional()
  @IsString()
  resolutionNote?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsUUID()
  assignedTo?: string;

  @IsOptional()
  @IsArray()
  mentionedUserIds?: string[];

  @IsOptional()
  @IsArray()
  locations?: IssueLocationDto[];
}

export class UpdateIssueDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(IssueStatus)
  status?: IssueStatus;

  @IsOptional()
  @IsEnum(IssuePriority)
  priority?: IssuePriority;

  @IsOptional()
  @IsEnum(TaskSeverity)
  severity?: TaskSeverity | null;

  @IsOptional()
  @IsEnum(TaskIssueCategory)
  issueCategory?: TaskIssueCategory | null;

  @IsOptional()
  @IsString()
  rootCause?: string | null;

  @IsOptional()
  @IsString()
  resolutionNote?: string | null;

  @IsOptional()
  @IsDateString()
  dueDate?: string | null;

  @IsOptional()
  @IsUUID()
  assignedTo?: string | null;
}

export class CreateIssueMessageDto {
  @IsString()
  message!: string;

  @IsOptional()
  @IsArray()
  mentionedUserIds?: string[];
}

export class CreateFileCommentDto {
  @IsString()
  message!: string;

  @IsOptional()
  @IsArray()
  mentionedUserIds?: string[];

  @IsOptional()
  @IsArray()
  attachmentFileIds?: string[];

  @IsOptional()
  @IsArray()
  uploadedFileIds?: string[];
}

export class UpdateIssueMessageDto {
  @IsString()
  message!: string;
}

export class CreateIssueAttachmentDto {
  @IsOptional()
  @IsUUID()
  messageId?: string;

  @IsOptional()
  @IsUUID()
  fileId?: string;

  @IsOptional()
  @IsUUID()
  uploadedFileId?: string;

  @IsEnum(IssueAttachmentType)
  attachmentType!: IssueAttachmentType;
}

export class CreateIssueMentionDto {
  @IsOptional()
  @IsUUID()
  messageId?: string;

  @IsUUID()
  mentionedUserId!: string;
}
