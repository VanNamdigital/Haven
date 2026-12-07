import { IsArray, IsEnum, IsOptional, IsString, Length } from 'class-validator';
import { Permission } from '@common/decorators/permissions.decorator';

export class UpsertWorkspaceCustomRoleDto {
  @IsString()
  @Length(1, 80)
  name!: string;

  @IsOptional()
  @IsString()
  @Length(0, 512)
  description?: string;

  @IsArray()
  @IsEnum(Permission, { each: true })
  permissions!: Permission[];
}
