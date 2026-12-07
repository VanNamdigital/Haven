import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import type { MetadataFieldType } from '@entities/metadata-schema.entity';

const FIELD_KEY_PATTERN = /^[a-z][a-z0-9_]{0,127}$/;
const FIELD_TYPES: readonly MetadataFieldType[] = [
  'text',
  'number',
  'select',
  'multi_select',
  'date',
  'user',
  'file_ref',
  'checkbox',
];

export function isMetadataFieldType(value: string): value is MetadataFieldType {
  return (FIELD_TYPES as readonly string[]).includes(value);
}

export class CreateMetadataFieldDto {
  @IsString()
  @Length(1, 128)
  @Matches(FIELD_KEY_PATTERN, {
    message: 'fieldKey must start with a letter and contain only lowercase letters, digits, or underscores',
  })
  fieldKey!: string;

  @IsString()
  @Length(1, 255)
  fieldLabel!: string;

  @IsString()
  @Length(1, 32)
  fieldType!: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  searchable?: boolean;

  @IsOptional()
  @IsString()
  @Length(0, 512)
  aiHint?: string;
}

export class UpdateMetadataFieldDto {
  @IsOptional()
  @IsString()
  @Length(1, 255)
  fieldLabel?: string;

  @IsOptional()
  @IsString()
  @Length(1, 32)
  fieldType?: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  searchable?: boolean;

  @IsOptional()
  @IsString()
  @Length(0, 512)
  aiHint?: string;
}

export class SetFileMetadataDto {
  @IsObject()
  values!: Record<string, unknown>;
}

export type MetadataFieldDto = {
  id: string;
  fieldKey: string;
  fieldLabel: string;
  fieldType: MetadataFieldType;
  required: boolean;
  config: Record<string, unknown>;
  displayOrder: number;
  searchable: boolean;
  aiHint: string | null;
  source: string;
};

export type MetadataFieldValueDto = {
  fieldKey: string;
  value: unknown;
};

export type FileMetadataResponseDto = {
  fileId: string;
  values: MetadataFieldValueDto[];
  completeness: {
    requiredTotal: number;
    requiredFilled: number;
  };
};

export type MetadataViolationDto = {
  fieldKey: string;
  code: 'REQUIRED' | 'TYPE_MISMATCH' | 'VALIDATOR_FAILED';
  message: string;
};
