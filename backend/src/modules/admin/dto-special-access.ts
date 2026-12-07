import { IsArray, IsDateString, IsEnum, IsOptional, IsString, Length } from 'class-validator';
import { Permission } from '@common/decorators/permissions.decorator';
import { SpecialAccessStatus, SpecialAccessTargetType } from '@entities/enums';

export class CreateSpecialAccessRequestDto {
  @IsEnum(SpecialAccessTargetType)
  targetType!: SpecialAccessTargetType;

  @IsOptional()
  @IsString()
  targetUserId?: string;

  @IsOptional()
  @IsString()
  targetWorkspaceId?: string;

  @IsArray()
  @IsEnum(Permission, { each: true })
  permissions!: Permission[];

  @IsString()
  @Length(10, 1000)
  reason!: string;
}

export class ApproveSpecialAccessRequestDto {
  @IsDateString()
  expiresAt!: string;

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  reason?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(Permission, { each: true })
  permissions?: Permission[];
}

export class RevokeSpecialAccessRequestDto {
  @IsOptional()
  @IsString()
  @Length(0, 1000)
  reason?: string;
}

export class ListSpecialAccessRequestsDto {
  @IsOptional()
  @IsEnum(SpecialAccessStatus)
  status?: SpecialAccessStatus;

  @IsOptional()
  @IsString()
  targetUserId?: string;

  @IsOptional()
  @IsString()
  targetWorkspaceId?: string;

  @IsOptional()
  @IsString()
  requesterId?: string;
}
