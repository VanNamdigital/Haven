import { Type } from 'class-transformer'
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator'
import { PaginationQueryDto } from '@common/dto/pagination-query.dto'
import { UserAccountStatus } from '@entities/enums'

export class AdminUserListDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  search?: string

  @IsOptional()
  @IsEnum(UserAccountStatus)
  status?: UserAccountStatus
}

export class AdminUpdateUserStatusDto {
  @IsEnum(UserAccountStatus)
  status!: UserAccountStatus
}

export class AdminSetUserQuotaDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  storageQuotaBytes!: number
}

export class AdminTransferUserDataDto {
  @IsString()
  targetUserId!: string
}

export class AdminWorkspaceListDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  search?: string

  @IsOptional()
  @IsString()
  type?: string

  @IsOptional()
  @IsString()
  status?: string
}

export class AdminTransferWorkspaceOwnerDto {
  @IsString()
  newOwnerId!: string
}

export class AdminSharingPolicyDto {
  @IsOptional()
  @IsBoolean()
  allowPublicLinks?: boolean

  @IsOptional()
  @IsBoolean()
  allowExternalUsers?: boolean

  @IsOptional()
  @IsBoolean()
  requireLinkExpiry?: boolean

  @IsOptional()
  @IsBoolean()
  requireLinkPassword?: boolean

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedDomains?: string[]
}

export class AdminSecurityPolicyDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  blockedFileExtensions?: string[]

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxFileSizeBytes?: number

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(60)
  sessionTimeoutSeconds?: number
}
