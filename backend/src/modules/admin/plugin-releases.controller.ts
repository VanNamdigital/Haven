import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { AdminRoleGuard } from '@common/guards/admin-role.guard';
import { PluginReleasesService } from './plugin-releases.service';

@Controller('admin/plugin-releases')
@UseGuards(AdminRoleGuard)
@RequirePermissions(Permission.ADMIN_MANAGE)
export class PluginReleasesController {
  constructor(private readonly releases: PluginReleasesService) {}
  @Get() list(@CurrentUser() actor: { id: string; roles: string[] }): Promise<unknown> { return this.releases.list(actor); }
  @Post()
  @UseInterceptors(FileInterceptor('package', { limits: { fileSize: 64 * 1024 * 1024, files: 1, fields: 0 } }))
  upload(@CurrentUser() actor: { id: string; roles: string[] }, @UploadedFile() file: { buffer: Buffer; originalname: string }): Promise<unknown> { return this.releases.upload(actor, file); }
  @Post(':id/review')
  review(@CurrentUser() actor: { id: string; roles: string[] }, @Param('id', ParseUUIDPipe) id: string, @Body() body: { approved: boolean; note: string }): Promise<unknown> {
    return this.releases.reviewCandidate(actor, id, body.approved === true, body.note);
  }
  @Get(':id/package')
  async download(@CurrentUser() actor: { id: string; roles: string[] }, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    res.setHeader('Content-Type', 'application/gzip'); res.setHeader('Content-Disposition', `attachment; filename="${id}.tgz"`);
    res.send(await this.releases.download(actor, id));
  }
}
