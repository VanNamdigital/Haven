import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';
import { VersionRetentionMode } from '@entities/enums';

class UpdateWorkspaceSharingPolicyDto {
  @IsOptional()
  @IsBoolean()
  allowPublicLinks?: boolean;

  @IsOptional()
  @IsBoolean()
  allowExternalUsers?: boolean;

  @IsOptional()
  @IsBoolean()
  allowAnonymousLinks?: boolean;

  @IsOptional()
  @IsBoolean()
  requireLinkExpiry?: boolean;

  @IsOptional()
  @IsBoolean()
  requireLinkPassword?: boolean;

  @IsOptional()
  @IsBoolean()
  allowPublicDownload?: boolean;

  @IsOptional()
  @IsBoolean()
  allowPublicEdit?: boolean;

  @IsOptional()
  @IsBoolean()
  allowResharing?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedExternalDomains?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  blockedFileExtensions?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  maxLinkExpiryDays?: number | null;
}

class UpdateWorkspaceRetentionPolicyDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  trashRetentionDays?: number;

  @IsOptional()
  @IsBoolean()
  legalHoldEnabled?: boolean;

}

export class UpdateWorkspaceSettingsDto {
  @IsOptional()
  @IsString()
  @Length(3, 120)
  name?: string;

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  storageQuotaBytes?: number;

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  avatarUrl?: string | null;

  @IsOptional()
  @IsString()
  @Length(3, 24)
  color?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsString()
  @Length(3, 24)
  visibility?: string;

  @IsOptional()
  @IsString()
  @Length(3, 24)
  defaultMemberRole?: string;

  @IsOptional()
  @IsBoolean()
  allowMemberInvite?: boolean;

  @IsOptional()
  @IsBoolean()
  allowPublicShareLink?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedExtensions?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  deniedExtensions?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedMimeTypes?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  deniedMimeTypes?: string[];

  @IsOptional()
  @IsEnum(VersionRetentionMode)
  versionRetentionMode?: VersionRetentionMode;

  @IsOptional()
  @IsInt()
  @Min(0)
  versionRetentionValue?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateWorkspaceSharingPolicyDto)
  sharingPolicy?: UpdateWorkspaceSharingPolicyDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateWorkspaceRetentionPolicyDto)
  retentionPolicy?: UpdateWorkspaceRetentionPolicyDto;
}
