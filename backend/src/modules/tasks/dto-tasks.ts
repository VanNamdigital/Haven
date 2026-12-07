import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  TaskIssueCategory,
  TaskPriority,
  TaskSeverity,
  TaskStatus,
  TaskType,
} from '@entities/enums';
import { PaginationQueryDto } from '@common/dto/pagination-query.dto';

export class TaskQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  workspaceId?: string;

  @IsOptional()
  @IsUUID()
  boardId?: string;

  @IsOptional()
  @IsString()
  scope?: 'mine' | 'assigned-by-me' | 'watching' | 'overdue' | 'completed';

  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @IsOptional()
  @IsEnum(TaskType)
  taskType?: TaskType;

  @IsOptional()
  @IsUUID()
  relatedFileId?: string;

  @IsOptional()
  @IsUUID()
  relatedWorkflowInstanceId?: string;
}

export class CreateTaskDto {
  @IsUUID()
  workspaceId!: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsUUID()
  boardId?: string;

  @IsString()
  @MaxLength(255)
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(TaskType)
  taskType?: TaskType;

  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @IsOptional()
  @IsUUID()
  reporterId?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsUUID()
  relatedFileId?: string;

  @IsOptional()
  @IsUUID()
  relatedFileVersionId?: string;

  @IsOptional()
  @IsUUID()
  relatedWorkflowInstanceId?: string;

  @IsOptional()
  @IsUUID()
  relatedWorkflowStepId?: string;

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
}

export class UpdateTaskDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @IsOptional()
  @IsUUID()
  assigneeId?: string | null;

  @IsOptional()
  @IsDateString()
  dueDate?: string | null;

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
}

export class CreateTaskCommentDto {
  @IsString()
  comment!: string;
}

export class MoveTaskDto {
  @IsOptional()
  @IsUUID()
  boardId?: string | null;

  @IsEnum(TaskStatus)
  status!: TaskStatus;
}

export class CreateBoardDto {
  @IsUUID()
  workspaceId!: string;

  @IsString()
  @MaxLength(255)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateBoardDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateBoardColumnDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  order?: number;

  @IsEnum(TaskStatus)
  mappedStatus!: TaskStatus;
}
