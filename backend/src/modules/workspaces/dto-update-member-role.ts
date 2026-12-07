import { IsEnum, IsOptional, IsString, ValidateIf } from 'class-validator';
import { WorkspaceRole } from '@common/guards/workspace-role.enum';

export class UpdateMemberRoleDto {
  @IsEnum(WorkspaceRole)
  role!: WorkspaceRole;

  @ValidateIf((body: UpdateMemberRoleDto) => body.role === WorkspaceRole.CUSTOM)
  @IsString()
  customRoleId?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
