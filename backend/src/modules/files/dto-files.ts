import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsArray,
  ArrayMaxSize,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { SharePermission, ShareResourceType, FileAclPrincipalType, FileAclType } from '@entities/enums';

const invalidNamePattern = /^[^\\/:*?"<>|]+$/;

export class NextSequenceQueryDto {
  @IsString()
  @Length(1, 153)
  @Matches(/^[\\w.-]+$/)
  prefix!: string;

  @IsString()
  @Length(1, 32)
  @Matches(/^[\\w-]+$/)
  extension!: string;

  @IsOptional()
  @IsUUID()
  folderId?: string;
}

export class CreateUploadUrlDto {
  @IsString()
  workspaceId!: string;

  @IsString()
  folderId!: string;

  @IsString()
  @Length(1, 255)
  @Matches(invalidNamePattern)
  fileName!: string;

  @IsString()
  mimeType!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5368709120)
  sizeBytes!: number;
}

export class CompleteUploadDto {
  @IsString()
  workspaceId!: string;

  @IsString()
  folderId!: string;

  @IsString()
  @Length(1, 255)
  @Matches(invalidNamePattern)
  fileName!: string;

  @IsString()
  objectKey!: string;

  @IsString()
  mimeType!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5368709120)
  sizeBytes!: number;

  @IsOptional()
  @IsBoolean()
  createVersion?: boolean;

  @IsOptional()
  @IsString()
  @Length(0, 1024)
  versionComment?: string;

  @IsOptional()
  @IsString()
  @Length(64, 64)
  checksum?: string;
}

export class InitChunkUploadDto {
  @IsString()
  workspaceId!: string;

  @IsString()
  folderId!: string;

  @IsString()
  @Length(1, 255)
  @Matches(invalidNamePattern)
  fileName!: string;

  @IsString()
  mimeType!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5368709120)
  sizeBytes!: number;

  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(1000)
  totalChunks!: number;

  @Type(() => Number)
  @IsInt()
  @Min(5 * 1024 * 1024)
  @Max(100 * 1024 * 1024)
  chunkSize!: number;
}

export class CompleteChunkUploadDto extends CompleteUploadDto {
  @IsString()
  uploadId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(1000)
  totalChunks!: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  partEtags?: string[];
}

export class RenameFileDto {
  @IsString()
  @Length(1, 255)
  @Matches(invalidNamePattern)
  name!: string;
}

export class MoveFileDto {
  @IsString()
  targetFolderId!: string;
}

export class CopyFileDto {
  @IsString()
  targetFolderId!: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Matches(invalidNamePattern)
  name?: string;
}

export enum BulkFileOperation {
  COPY = 'copy',
  MOVE = 'move',
  DELETE = 'delete',
  RESTORE = 'restore',
  DOWNLOAD = 'download',
  TAG = 'tag',
  SHARE = 'share',
}

export class BulkFileOperationDto {
  @IsString()
  workspaceId!: string;

  @IsEnum(BulkFileOperation)
  operation!: BulkFileOperation;

  @IsArray()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  fileIds!: string[];

  @IsOptional()
  @IsString()
  targetFolderId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  tagIds?: string[];

  @IsOptional()
  @IsString()
  grantedToUserId?: string;

  @IsOptional()
  @IsString()
  grantedToEmail?: string;

  @IsOptional()
  @IsEnum(SharePermission)
  sharePermission?: SharePermission;

  @IsOptional()
  @IsString()
  shareExpiresAt?: string;
}

export class UpdateLegalHoldDto {
  @IsOptional()
  @IsDateString()
  until?: string | null;

  @IsOptional()
  @IsString()
  @Length(0, 512)
  reason?: string | null;
}

export class LockFileDto {
  @IsBoolean()
  lock!: boolean;
}

export class UpdateMetadataDto {
  customMetadata!: Record<string, unknown>;
}

export class DownloadQueryDto {
  @IsString()
  workspaceId!: string;

  @IsOptional()
  @IsString()
  versionId?: string;
}

export class AddAclDto {
  @IsString()
  @IsUUID()
  workspaceId!: string;

  @IsEnum(ShareResourceType)
  resourceType!: ShareResourceType;

  @IsString()
  @IsUUID()
  resourceId!: string;

  @IsEnum(FileAclPrincipalType)
  principalType!: FileAclPrincipalType;

  @IsString()
  principalId!: string;

  @IsEnum(SharePermission)
  permission!: SharePermission;

  @IsOptional()
  @IsEnum(FileAclType)
  type?: FileAclType;

  @IsOptional()
  @IsString()
  inheritedFrom?: string | null;

  @IsOptional()
  @IsDateString()
  expiresAt?: string | null;
}

export class UpdateAclDto {
  @IsOptional()
  @IsEnum(SharePermission)
  permission?: SharePermission;

  @IsOptional()
  @IsEnum(FileAclType)
  type?: FileAclType;

  @IsOptional()
  @IsDateString()
  expiresAt?: string | null;
}
