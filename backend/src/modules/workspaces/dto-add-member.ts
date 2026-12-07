import { IsEmail, IsEnum, IsOptional, IsString, ValidateIf } from 'class-validator';
import { WorkspaceRole } from '@common/guards/workspace-role.enum';

export class AddWorkspaceMemberDto {
  @IsEmail()
  email!: string;

  @IsEnum(WorkspaceRole)
  role!: WorkspaceRole;

  @ValidateIf((body: AddWorkspaceMemberDto) => body.role === WorkspaceRole.CUSTOM)
  @IsString()
  customRoleId?: string;

  @IsOptional()
  @IsString()
  guestExpiresAt?: string;
}
