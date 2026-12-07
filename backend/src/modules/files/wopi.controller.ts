import { BadRequestException, Controller, Get, HttpException, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { FileLockOperation } from '@common/file-edit-locks.service';
import { Public } from '@common/decorators/public.decorator';
import { Request, Response } from 'express';
import { FilesService } from './files.service';

@Controller('wopi/files')
export class WopiController {
  constructor(private readonly filesService: FilesService) {}

  @Public()
  @Get(':fileId')
  async checkFileInfo(
    @Param('fileId') fileId: string,
    @Query('access_token') accessToken: string,
  ): Promise<Record<string, unknown>> {
    return this.filesService.getWopiFileInfo(fileId, accessToken);
  }

  @Public()
  @Get(':fileId/contents')
  async contents(
    @Param('fileId') fileId: string,
    @Query('access_token') accessToken: string,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.filesService.getWopiFileContents(fileId, accessToken);

    response.setHeader('Content-Type', file.mimeType);
    response.setHeader('Content-Length', file.sizeBytes);
    response.setHeader('Content-Disposition', this.filesService.getInlineContentDisposition(file.fileName));
    response.setHeader('Cache-Control', 'no-store');
    response.end(file.buffer);
  }

  @Public()
  @Post(':fileId')
  async lock(
    @Param('fileId') fileId: string,
    @Query('access_token') accessToken: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const operation = request.header('X-WOPI-Override');
    if (!['LOCK', 'REFRESH_LOCK', 'UNLOCK', 'GET_LOCK'].includes(operation ?? '')) throw new BadRequestException('Unsupported WOPI operation.');
    const result = await this.filesService.processWopiLock(fileId, accessToken, operation as FileLockOperation, request.header('X-WOPI-Lock'), request.header('X-WOPI-OldLock'));
    response.setHeader('X-WOPI-Lock', result.lock);
    response.setHeader('Cache-Control', 'no-store');
    response.status(result.status).end();
  }

  @Public()
  @Post(':fileId/contents')
  async putContents(
    @Param('fileId') fileId: string,
    @Query('access_token') accessToken: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const contentLengthHeader = request.headers['content-length'];
    const contentLengthValue = Array.isArray(contentLengthHeader) ? contentLengthHeader[0] : contentLengthHeader;
    const contentLength = contentLengthValue ? Number(contentLengthValue) : undefined;

    try {
      const result = await this.filesService.putWopiFileContents(fileId, accessToken, request, contentLength, request.header('X-WOPI-Lock'));
      response.setHeader('X-WOPI-ItemVersion', String(result.versionId));
      response.setHeader('Cache-Control', 'no-store');
      response.status(200).json(result);
    } catch (error) {
      const details = error instanceof HttpException ? error.getResponse() : undefined;
      if (error instanceof HttpException && error.getStatus() === 409 && typeof details === 'object' && details && 'lock' in details) {
        response.setHeader('X-WOPI-Lock', String(details.lock));
        response.status(409).end();
        return;
      }
      throw error;
    }
  }
}
