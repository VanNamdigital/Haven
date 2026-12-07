import {
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsEnum,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationQueryDto } from '@common/dto/pagination-query.dto';
import { ModelProgressStatus } from '@entities/enums';

export class ModelProgressQueryDto extends PaginationQueryDto {
  @IsUUID()
  workspaceId!: string;

  @IsUUID()
  fileId!: string;

  @IsOptional()
  @IsUUID()
  fileVersionId?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}

export class CreateModelObjectSetDto {
  @IsUUID()
  workspaceId!: string;

  @IsUUID()
  fileId!: string;

  @IsOptional()
  @IsUUID()
  fileVersionId?: string;

  @IsString()
  @MaxLength(180)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  objectIds!: string[];

  @IsOptional()
  @IsObject()
  filterJson?: Record<string, unknown>;
}

export class CreateModelProgressEventDto {
  @IsUUID()
  workspaceId!: string;

  @IsUUID()
  fileId!: string;

  @IsOptional()
  @IsUUID()
  fileVersionId?: string;

  @IsUUID()
  objectSetId!: string;

  @IsEnum(ModelProgressStatus)
  status!: ModelProgressStatus;

  @IsOptional()
  @IsDateString()
  effectiveDate?: string;

  @IsOptional()
  @IsDateString()
  plannedStart?: string;

  @IsOptional()
  @IsDateString()
  plannedEnd?: string;

  @IsOptional()
  @IsDateString()
  actualStart?: string;

  @IsOptional()
  @IsDateString()
  actualEnd?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  percentComplete?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  weight?: number;

  @IsOptional()
  @IsString()
  note?: string;
}

export class GenerateModelProgressSnapshotDto {
  @IsUUID()
  workspaceId!: string;

  @IsUUID()
  fileId!: string;

  @IsOptional()
  @IsUUID()
  fileVersionId?: string;

  @IsDateString()
  snapshotDate!: string;
}
