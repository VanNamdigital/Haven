import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
} from 'class-validator';
import { SOLUTION_PROFILE_KEYS, type SolutionProfileKey } from '@common/contracts/capability';
import type { PresetSchema, PresetStatus } from './preset-types';

const KEY_PATTERN = /^[a-z][a-z0-9_]{0,127}$/;

export class CreatePresetDto {
  @IsString()
  @Length(1, 128)
  @Matches(KEY_PATTERN, {
    message: 'key must start with a letter and contain only lowercase letters, digits, or underscores',
  })
  key!: string;

  @IsString()
  @Length(1, 255)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsString()
  @Length(1, 32)
  semver!: string;

  @IsObject()
  schema!: PresetSchema;
}

export class ClonePresetDto {
  @IsString()
  @Length(1, 128)
  @Matches(KEY_PATTERN)
  key!: string;

  @IsString()
  @Length(1, 255)
  name!: string;

  @IsOptional()
  @IsString()
  semver?: string;
}

export class UpdatePresetDto {
  @IsOptional()
  @IsString()
  @Length(1, 255)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  status?: PresetStatus;

  @IsOptional()
  @IsObject()
  schema?: PresetSchema;
}

export class ImportPresetDto {
  @IsObject()
  pack!: Record<string, unknown>;

  @IsOptional()
  @IsString()
  conflictStrategy?: 'RENAME' | 'NEW_VERSION';

  @IsOptional()
  @IsString()
  @Matches(KEY_PATTERN)
  newKey?: string;
}

export class BindPresetDto {
  @IsString()
  presetId!: string;

  @IsOptional()
  @IsObject()
  overrides?: Record<string, unknown>;

  @IsOptional()
  @IsIn(SOLUTION_PROFILE_KEYS)
  solutionProfile?: SolutionProfileKey;
}

export type PresetDto = {
  id: string;
  key: string;
  name: string;
  description: string;
  semver: string;
  status: PresetStatus;
  isSystem: boolean;
  clonedFromId: string | null;
  schema: PresetSchema;
  createdAt: string;
  updatedAt: string;
};
