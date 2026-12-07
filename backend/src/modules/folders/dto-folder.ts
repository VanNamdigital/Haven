import { IsOptional, IsString, Length, Matches } from 'class-validator';

const invalidNamePattern = /^[^\\/:*?"<>|]+$/;

export class CreateFolderDto {
  @IsString()
  @Length(1, 255)
  @Matches(invalidNamePattern)
  name!: string;

  @IsOptional()
  @IsString()
  parentId?: string;
}

export class RenameFolderDto {
  @IsString()
  @Length(1, 255)
  @Matches(invalidNamePattern)
  name!: string;
}

export class MoveFolderDto {
  @IsString()
  targetParentId!: string;
}

export class CopyFolderDto {
  @IsString()
  targetParentId!: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Matches(invalidNamePattern)
  name?: string;
}
