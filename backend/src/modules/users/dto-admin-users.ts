import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';
import { UserAccountStatus } from '@entities/enums';

class ImportUserItemDto {
  @IsOptional()
  @IsString()
  @Length(1, 128)
  keycloakId?: string;

  @IsEmail()
  email!: string;

  @IsString()
  @Length(1, 255)
  name!: string;

  @IsOptional()
  @IsString()
  @Length(1, 128)
  teamId?: string;

  @IsOptional()
  @IsString()
  @Length(8, 256)
  password?: string;
}

export class ImportUsersDto {
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => ImportUserItemDto)
  users!: ImportUserItemDto[];
}

export class CreateAdminUserDto extends ImportUserItemDto {
  @IsOptional()
  @IsBoolean()
  temporaryPassword?: boolean;
}

export class UpdateUserStatusDto {
  @IsEnum(UserAccountStatus)
  status!: UserAccountStatus;
}

export class UpdateUserQuotaDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  storageQuotaBytes!: number;

  @IsOptional()
  @IsString()
  @Length(1, 128)
  teamId?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  teamQuotaBytes?: number | null;
}

export class TransferUserOwnershipDto {
  @IsString()
  targetUserId!: string;
}

export class ResetUserPasswordDto {
  @IsString()
  @Length(8, 256)
  password!: string;

  @IsOptional()
  @IsBoolean()
  temporary?: boolean;
}
