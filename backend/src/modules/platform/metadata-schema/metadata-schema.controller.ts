import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import {
  CreateMetadataFieldDto,
  FileMetadataResponseDto,
  MetadataFieldDto,
  SetFileMetadataDto,
  UpdateMetadataFieldDto,
} from './dto-metadata-schema';
import { MetadataSchemaService } from './metadata-schema.service';
import { MetadataValueService } from './metadata-value.service';

@ApiTags('Metadata Schema')
@Controller('workspaces/:workspaceId/metadata-schema')
@RequireCapability('metadata')
export class MetadataSchemaController {
  constructor(private readonly schemaService: MetadataSchemaService) {}

  @Get()
  @RequirePermissions(Permission.VIEW)
  async listFields(@Param('workspaceId') workspaceId: string): Promise<{ fields: MetadataFieldDto[] }> {
    return this.schemaService.listFields(workspaceId);
  }

  @Post()
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async createField(
    @Param('workspaceId') workspaceId: string,
    @Body() dto: CreateMetadataFieldDto,
  ): Promise<MetadataFieldDto> {
    return this.schemaService.createField(workspaceId, dto);
  }

  @Patch(':fieldId')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async updateField(
    @Param('workspaceId') workspaceId: string,
    @Param('fieldId') fieldId: string,
    @Body() dto: UpdateMetadataFieldDto,
  ): Promise<MetadataFieldDto> {
    return this.schemaService.updateField(workspaceId, fieldId, dto);
  }

  @Delete(':fieldId')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async deleteField(
    @Param('workspaceId') workspaceId: string,
    @Param('fieldId') fieldId: string,
  ): Promise<void> {
    await this.schemaService.deleteField(workspaceId, fieldId);
  }
}

@ApiTags('File Metadata')
@Controller('files')
@RequireCapability('metadata')
export class FileMetadataController {
  constructor(private readonly valueService: MetadataValueService) {}

  @Get(':fileId/metadata')
  @RequirePermissions(Permission.VIEW)
  async getFileMetadata(@Param('fileId') fileId: string): Promise<FileMetadataResponseDto> {
    return this.valueService.getFileMetadata(fileId);
  }

  @Put(':fileId/metadata')
  @RequirePermissions(Permission.EDIT)
  async setFileMetadata(
    @Param('fileId') fileId: string,
    @Body() dto: SetFileMetadataDto,
    @CurrentUser() user: { id: string },
  ): Promise<FileMetadataResponseDto> {
    return this.valueService.setFileMetadata(fileId, dto.values, user);
  }
}
