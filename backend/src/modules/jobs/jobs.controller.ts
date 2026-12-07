import { Controller, Get, Param, Query } from '@nestjs/common';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { JobsService } from './jobs.service';

@Controller('workspaces/:workspaceId/jobs')
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Get()
  @RequirePermissions(Permission.VIEW)
  async list(
    @Param('workspaceId') workspaceId: string,
    @Query('fileId') fileId?: string,
  ): Promise<unknown> {
    return this.jobsService.listByWorkspace(workspaceId, fileId);
  }
}