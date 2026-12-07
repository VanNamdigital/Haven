import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsString, Matches } from 'class-validator';
import { Response } from 'express';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { AdminRoleGuard } from '@common/guards/admin-role.guard';
import { PluginBuildsService } from './plugin-builds.service';
type Actor = { id: string; roles: string[] };
class BuildDto { @IsString() @Matches(/^[a-f0-9]{40}$/) revision!: string; }
@Controller('admin/plugin-builds') @UseGuards(AdminRoleGuard) @RequirePermissions(Permission.ADMIN_MANAGE)
export class PluginBuildsController {
  constructor(private readonly builds: PluginBuildsService) {}
  @Get() list(@CurrentUser() actor: Actor): Promise<unknown> { return this.builds.list(actor); }
  @Post('candidates/:id') request(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BuildDto): Promise<unknown> { return this.builds.request(actor, id, dto.revision); }
  @Post('claim') claim(@CurrentUser() actor: Actor): Promise<unknown> { return this.builds.claim(actor); }
  @Post(':id/artifact') @UseInterceptors(FileInterceptor('artifact', { limits: { fileSize: 64 * 1024 * 1024, files: 1, fields: 1, fieldSize: 8192 } }))
  finish(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Headers('x-build-lease') token: string, @UploadedFile() file: { buffer: Buffer }, @Body() body: { evidence: string }): Promise<unknown> { return this.builds.finish(actor, id, token, file, body.evidence ?? ''); }
  @Post(':id/fail') fail(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Headers('x-build-lease') token: string): Promise<void> { return this.builds.fail(actor, id, token); }
  @Get(':id/artifact') async download(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> { const bytes = await this.builds.download(actor, id); res.setHeader('Content-Type', 'application/gzip'); res.setHeader('Content-Disposition', `attachment; filename="haven-build-${id}.tgz"`); res.send(bytes); }
}
