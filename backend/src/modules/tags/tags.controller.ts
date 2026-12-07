import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { CreateTagDto, UpdateFileTagsDto, UpdateTagDto } from './dto-tags';
import { TagsService } from './tags.service';

@Controller('tags')
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Post()
  @RequirePermissions(Permission.EDIT)
  async create(@CurrentUser() user: { id: string }, @Body() body: CreateTagDto): Promise<unknown> {
    return this.tagsService.create(user, body);
  }

  @Get('workspace/:workspaceId')
  @RequirePermissions(Permission.VIEW)
  async list(@Param('workspaceId') workspaceId: string): Promise<unknown> {
    return this.tagsService.list(workspaceId);
  }

  @Patch('workspace/:workspaceId/file/:fileId')
  @RequirePermissions(Permission.EDIT)
  async setFileTags(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Param('fileId') fileId: string,
    @Body() body: UpdateFileTagsDto,
  ): Promise<unknown> {
    return this.tagsService.setFileTags(user, workspaceId, fileId, body);
  }

  @Patch(':id')
  @RequirePermissions(Permission.EDIT)
  async update(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: UpdateTagDto,
  ): Promise<unknown> {
    return this.tagsService.update(user, id, body);
  }

  @Delete(':id')
  @RequirePermissions(Permission.EDIT)
  async delete(@CurrentUser() user: { id: string }, @Param('id') id: string): Promise<void> {
    return this.tagsService.delete(user, id);
  }
}