import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { SharePermission, ShareResourceType } from '@entities/enums';

export class CreateShareDto {
  @IsString()
  workspaceId!: string;

  @IsEnum(ShareResourceType)
  resourceType!: ShareResourceType;

  @IsString()
  resourceId!: string;

  @IsOptional()
  @IsString()
  grantedToUserId?: string;

  @IsOptional()
  @IsEmail()
  grantedToEmail?: string;

  @IsEnum(SharePermission)
  permission!: SharePermission;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}

export class CreatePublicLinkDto {
  @IsString()
  workspaceId!: string;

  @IsEnum(ShareResourceType)
  resourceType!: ShareResourceType;

  @IsString()
  resourceId!: string;

  @IsOptional()
  @IsString()
  password?: string;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  downloadLimit?: number;
}

export class PublicAccessDto {
  @IsOptional()
  @IsString()
  password?: string;
}

export class UpdateShareDto {
  @IsEnum(SharePermission)
  permission!: SharePermission;

  @IsOptional()
  @IsDateString()
  expiresAt?: string | null;
}
