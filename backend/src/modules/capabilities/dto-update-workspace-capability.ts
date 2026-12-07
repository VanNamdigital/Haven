import { IsEnum, IsObject, IsOptional } from 'class-validator';
import { CapabilityMode } from '@entities/enums';

export class UpdateWorkspaceCapabilityDto {
  @IsEnum(CapabilityMode)
  mode!: CapabilityMode;

  @IsOptional()
  @IsObject()
  configuration?: Record<string, unknown>;
}
