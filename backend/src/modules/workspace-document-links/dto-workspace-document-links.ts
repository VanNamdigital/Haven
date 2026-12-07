import { IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateWorkspaceDocumentLinkDto {
  @IsUUID()
  fileId!: string;

  @IsOptional()
  @IsUUID()
  fileVersionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  linkType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  label?: string;

  @IsOptional()
  @IsObject()
  metadataJson?: Record<string, unknown>;
}
