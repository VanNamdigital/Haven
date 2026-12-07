import { IsOptional, IsString, Length } from 'class-validator';

export class CreateTagDto {
  @IsString()
  workspaceId!: string;

  @IsString()
  @Length(1, 128)
  name!: string;

  @IsOptional()
  @IsString()
  parentId?: string;
}

export class UpdateFileTagsDto {
  tagIds!: string[];
}

export class UpdateTagDto {
  @IsString()
  @Length(1, 128)
  name!: string;

  @IsOptional()
  @IsString()
  parentId?: string;
}