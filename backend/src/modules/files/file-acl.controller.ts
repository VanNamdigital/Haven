import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { FileAclService } from './file-acl.service';
import { AddAclDto, UpdateAclDto } from './dto-files';
import { FileAclType, ShareResourceType } from '@entities/enums';

@ApiTags('File ACLs')
@Controller()
export class FileAclController {
  constructor(private readonly fileAclService: FileAclService) {}

  @Get('files/:fileId/acls')
  async listFileAcls(
    @Param('fileId') fileId: string,
    @Query('workspaceId') workspaceId: string,
  ) {
    const acls = await this.fileAclService.getAcls(ShareResourceType.FILE, fileId, workspaceId);
    return { data: acls };
  }

  @Get('folders/:folderId/acls')
  async listFolderAcls(
    @Param('folderId') folderId: string,
    @Query('workspaceId') workspaceId: string,
  ) {
    const acls = await this.fileAclService.getAcls(ShareResourceType.FOLDER, folderId, workspaceId);
    return { data: acls };
  }

  @RequirePermissions(Permission.EDIT)
  @Post('files/:fileId/acls')
  async addFileAcl(
    @Param('fileId') fileId: string,
    @Body() dto: AddAclDto,
    @CurrentUser() user: { id: string },
  ) {
    const entry = await this.fileAclService.addAcl({
      workspaceId: dto.workspaceId,
      resourceType: ShareResourceType.FILE,
      resourceId: fileId,
      principalType: dto.principalType,
      principalId: dto.principalId,
      permission: dto.permission,
      type: (dto.type as FileAclType) ?? FileAclType.ALLOW,
      inheritedFrom: dto.inheritedFrom ?? null,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      userId: user.id,
    });
    return { data: entry };
  }

  @RequirePermissions(Permission.EDIT)
  @Post('folders/:folderId/acls')
  async addFolderAcl(
    @Param('folderId') folderId: string,
    @Body() dto: AddAclDto,
    @CurrentUser() user: { id: string },
  ) {
    const entry = await this.fileAclService.addAcl({
      workspaceId: dto.workspaceId,
      resourceType: ShareResourceType.FOLDER,
      resourceId: folderId,
      principalType: dto.principalType,
      principalId: dto.principalId,
      permission: dto.permission,
      type: (dto.type as FileAclType) ?? FileAclType.ALLOW,
      inheritedFrom: dto.inheritedFrom ?? null,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      userId: user.id,
    });
    return { data: entry };
  }

  @RequirePermissions(Permission.EDIT)
  @Patch('acls/:id')
  async updateAcl(
    @Param('id') id: string,
    @Body() dto: UpdateAclDto,
    @CurrentUser() user: { id: string },
  ) {
    const entry = await this.fileAclService.updateAcl(
      id,
      {
        permission: dto.permission,
        type: dto.type,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
      },
      user.id,
    );
    return { data: entry };
  }

  @RequirePermissions(Permission.EDIT)
  @Delete('acls/:id')
  async removeAcl(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
  ) {
    await this.fileAclService.removeAcl(id, user.id);
    return { data: { id } };
  }
}
