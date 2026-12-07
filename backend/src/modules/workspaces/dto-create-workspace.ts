import { IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, Length, Min } from 'class-validator';
import { SOLUTION_PROFILE_KEYS, type SolutionProfileKey } from '@common/contracts/capability';
import { WorkspaceType } from '@entities/enums';

export class CreateWorkspaceDto {
  @IsString()
  @Length(3, 120)
  name!: string;

  @IsEnum(WorkspaceType)
  type!: WorkspaceType;

  /**
   * A profile is a capability preset; it deliberately does not replace the
   * existing workspace relationship type above.
   */
  @IsOptional()
  @IsIn([...SOLUTION_PROFILE_KEYS])
  solutionProfile?: SolutionProfileKey;

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  description?: string;

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  avatarUrl?: string;

  @IsOptional()
  @IsString()
  @Length(3, 24)
  color?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  quotaLimitBytes?: number;

  @IsOptional()
  @IsBoolean()
  allowMemberInvite?: boolean;

  @IsOptional()
  @IsBoolean()
  allowPublicShareLink?: boolean;
}
