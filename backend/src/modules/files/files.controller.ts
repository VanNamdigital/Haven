import {
  Body,
  Controller,
  ForbiddenException,
  Delete,
  Get,
  Logger,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { pipeline, type Readable } from 'node:stream';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { Public } from '@common/decorators/public.decorator';
import { RequireCapability } from '@common/decorators/capability.decorator';
import {
  BulkFileOperationDto,
  CompleteChunkUploadDto,
  CompleteUploadDto,
  CopyFileDto,
  CreateUploadUrlDto,
  DownloadQueryDto,
  InitChunkUploadDto,
  LockFileDto,
  MoveFileDto,
  NextSequenceQueryDto,
  RenameFileDto,
  UpdateLegalHoldDto,
  UpdateMetadataDto,
} from './dto-files';
import { FilesService } from './files.service';
import {
  bearerTokenFromAuthorizationHeader,
  parseCookieHeader,
  protectedFileRouteCookieName,
  type ProtectedFileRouteGrant,
} from './protected-file-route';

@ApiTags('Files')
@Controller('files')
@RequireCapability('files')
export class FilesController {
  private readonly logger = new Logger(FilesController.name);

  constructor(private readonly filesService: FilesService) {}

  private collectRouteGrants(value: unknown): ProtectedFileRouteGrant[] {
    if (!value || typeof value !== 'object') return [];
    if (Array.isArray(value)) return value.flatMap((item) => this.collectRouteGrants(item));
    const record = value as Record<string, unknown>;
    const own = Array.isArray(record._routeGrants) ? record._routeGrants as ProtectedFileRouteGrant[] : [];
    return [
      ...own,
      ...Object.entries(record)
        .filter(([key]) => key !== '_routeGrants')
        .flatMap(([, item]) => this.collectRouteGrants(item)),
    ];
  }

  private stripRouteGrants<T>(value: T): T {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((item) => this.stripRouteGrants(item)) as T;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return value;
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (key !== '_routeGrants') result[key] = this.stripRouteGrants(item);
    }
    return result as T;
  }

  private withRouteGrantCookies<T>(response: Response, payload: T): T {
    for (const grant of this.collectRouteGrants(payload)) {
      response.cookie(grant.cookieName, grant.accessToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: grant.expiresInSeconds * 1000,
        path: `/files/${grant.fileId}`,
      });
    }
    response.setHeader('Referrer-Policy', 'no-referrer');
    return this.stripRouteGrants(payload);
  }

  private readBearerAccessToken(request: Request, errorCode: string): string {
    const token = bearerTokenFromAuthorizationHeader(request.headers.authorization);
    if (!token) {
      throw new ForbiddenException({
        message: 'Route access token is required.',
        errorCode,
        suggestedAction: 'Request a fresh URL from the application.',
      });
    }
    return token;
  }

  private readFileRouteAccessToken(
    request: Request,
    fileId: string,
    route: string,
    mode: 'view' | 'edit' = 'view',
  ): string {
    const bearer = bearerTokenFromAuthorizationHeader(request.headers.authorization);
    if (bearer) return bearer;
    const queryToken = this.readQueryAccessToken(request);
    if (queryToken) return queryToken;
    const cookies = parseCookieHeader(request.headers.cookie);
    const cookie = cookies[protectedFileRouteCookieName(fileId, route, mode)];
    if (!cookie) {
      throw new ForbiddenException({
        message: 'Route access token is required.',
        errorCode: 'ROUTE_TOKEN_REQUIRED',
        suggestedAction: 'Request a fresh URL from the application.',
      });
    }
    return cookie;
  }

  private readQueryAccessToken(request: Request): string | null {
    const raw = (request.query as Record<string, unknown> | undefined)?.access_token;
    if (typeof raw === 'string' && raw.length > 0) return raw;
    if (Array.isArray(raw)) {
      const first = raw.find((value): value is string => typeof value === 'string' && value.length > 0);
      if (first) return first;
    }
    return null;
  }

  private setFileStreamHeaders(
    response: Response,
    file: {
      contentType: string;
      sizeBytes: string | number;
      fileName: string;
      range?: { contentLength: string | number; contentRange: string };
    },
    contentDisposition: string,
    options: { acceptRanges?: boolean } = {},
  ): void {
    response.setHeader('Content-Type', file.contentType);
    if (options.acceptRanges) {
      response.setHeader('Accept-Ranges', 'bytes');
    }
    response.setHeader('Content-Length', file.range?.contentLength ?? file.sizeBytes);
    if (file.range) {
      response.status(206);
      response.setHeader('Content-Range', file.range.contentRange);
    }
    response.setHeader('Content-Disposition', contentDisposition);
    response.setHeader('Cache-Control', 'private, max-age=300');
    response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    response.setHeader('Referrer-Policy', 'no-referrer');
  }

  private pipeFileStream(file: { stream: Readable }, response: Response): void {
    pipeline(file.stream, response, (error) => {
      if (!error) {
        return;
      }

      const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
      this.logger.error(`File stream failed: ${message}`);
      if (!response.headersSent) {
        response.status(500);
      }
      if (!response.writableEnded) {
        response.end();
      }
    });
  }

  @Post('upload/url')
  @RequirePermissions(Permission.UPLOAD)
  async createUploadUrl(
    @CurrentUser() user: { id: string },
    @Body() body: CreateUploadUrlDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.createUploadUrl(user, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Put('upload/content')
  @Public()
  async uploadContent(
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const accessToken = this.readBearerAccessToken(request, 'UPLOAD_TOKEN_REQUIRED');
    const contentTypeHeader = request.headers['content-type'];
    const contentType = Array.isArray(contentTypeHeader) ? contentTypeHeader[0] : contentTypeHeader;
    const contentLengthHeader = request.headers['content-length'];
    const contentLengthValue = Array.isArray(contentLengthHeader) ? contentLengthHeader[0] : contentLengthHeader;
    const contentLength = contentLengthValue ? Number(contentLengthValue) : undefined;

    await this.filesService.putProtectedUploadStream(accessToken, request, contentType, contentLength);
    response.status(204).send();
  }

  @Post('upload/complete')
  @RequirePermissions(Permission.UPLOAD)
  async completeUpload(
    @CurrentUser() user: { id: string },
    @Body() body: CompleteUploadDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.completeUpload(user, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('upload/chunk/init')
  @RequirePermissions(Permission.UPLOAD)
  async initChunkUpload(
    @CurrentUser() user: { id: string },
    @Body() body: InitChunkUploadDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.initChunkUpload(user, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Put('upload/chunk')
  @Public()
  async uploadChunk(
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const accessToken = this.readBearerAccessToken(request, 'CHUNK_TOKEN_REQUIRED');
    const rawIndex = (request.query as Record<string, unknown> | undefined)?.chunkIndex;
    const rawTotal = (request.query as Record<string, unknown> | undefined)?.totalChunks;
    const chunkIndex = Array.isArray(rawIndex) ? Number(rawIndex[0]) : Number(rawIndex);
    const totalChunks = Array.isArray(rawTotal) ? Number(rawTotal[0]) : Number(rawTotal);
    const chunks: Buffer[] = [];
    for await (const data of request) {
      chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(data as Uint8Array));
    }
    const buffer = Buffer.concat(chunks);
    const result = await this.filesService.putChunkPart(accessToken, chunkIndex, totalChunks, buffer);
    response.status(200).json(result);
  }

  @Post('upload/chunk/complete')
  @RequirePermissions(Permission.UPLOAD)
  async completeChunkUpload(
    @CurrentUser() user: { id: string },
    @Body() body: CompleteChunkUploadDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.completeChunkUpload(user, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('bulk')
  @RequirePermissions(Permission.VIEW)
  async bulk(
    @CurrentUser() user: { id: string },
    @Body() body: BulkFileOperationDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    const payload = await this.filesService.bulk(user, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return this.withRouteGrantCookies(response, payload);
  }

  @Get('compare')
  @RequirePermissions(Permission.VIEW)
  async compareFiles(
    @CurrentUser() user: { id: string },
    @Query('workspaceId') workspaceId: string,
    @Query('leftFileId') leftFileId: string,
    @Query('rightFileId') rightFileId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.compareFiles(user, workspaceId, leftFileId, rightFileId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('workspace/:workspaceId/next-sequence')
  @RequirePermissions(Permission.VIEW)
  async getNextSequence(
    @Param('workspaceId') workspaceId: string,
    @Query() query: NextSequenceQueryDto,
  ): Promise<unknown> {
    return this.filesService.getNextSequenceNumber({ workspaceId, ...query });
  }

  @Get('workspace/:workspaceId/folder/:folderId')
  @RequirePermissions(Permission.VIEW)
  async listFolder(
    @CurrentUser() actor: { id: string },
    @Param('workspaceId') workspaceId: string,
    @Param('folderId') folderId: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ): Promise<unknown> {
    const parsedTake = take ? Number(take) : undefined;
    const parsedSkip = skip ? Number(skip) : undefined;
    return this.filesService.listByFolder(workspaceId, folderId, {
      actorId: actor.id,
      take: Number.isFinite(parsedTake) ? parsedTake : undefined,
      skip: Number.isFinite(parsedSkip) ? parsedSkip : undefined,
    });
  }

  @Get(':fileId/download-url')
  @RequirePermissions(Permission.DOWNLOAD)
  async downloadUrl(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query() query: DownloadQueryDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    const payload = await this.filesService.getDownloadUrl(user, fileId, query, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return this.withRouteGrantCookies(response, payload);
  }

  @Get(':fileId/preview')
  @RequirePermissions(Permission.VIEW)
  async preview(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query() query: DownloadQueryDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    const payload = await this.filesService.getPreviewInfo(user, fileId, query, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return this.withRouteGrantCookies(response, payload);
  }

  @Get(':fileId/preview/status')
  @RequirePermissions(Permission.VIEW)
  async previewStatus(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query() query: DownloadQueryDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    const payload = await this.filesService.getPreviewStatus(user, fileId, query);
    return this.withRouteGrantCookies(response, payload);
  }

  @Post(':fileId/preview/retry')
  @RequirePermissions(Permission.VIEW)
  async retryPreview(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Body() body: DownloadQueryDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.retryPreview(user, fileId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get(':fileId/preview/open-tab-url')
  @RequirePermissions(Permission.VIEW)
  async previewOpenTabUrl(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query() query: DownloadQueryDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    const payload = await this.filesService.getPreviewOpenTabUrl(user, fileId, query, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return this.withRouteGrantCookies(response, payload);
  }

  @Get(':fileId/content')
  @Public()
  async content(
    @Param('fileId') fileId: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const accessToken = this.readFileRouteAccessToken(request, fileId, 'content');
    const rangeHeader = request.headers.range;
    const file = await this.filesService.getProtectedFileStream(fileId, accessToken, rangeHeader);

    this.setFileStreamHeaders(
      response,
      file,
      this.filesService.getInlineContentDisposition(file.fileName),
      { acceptRanges: true },
    );
    this.pipeFileStream(file, response);
  }

  @Get(':fileId/model-content')
  @Public()
  async modelContent(
    @Param('fileId') fileId: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const accessToken = this.readFileRouteAccessToken(request, fileId, 'model-content');
    const file = await this.filesService.getProtectedModelStream(fileId, accessToken);

    this.setFileStreamHeaders(
      response,
      file,
      this.filesService.getInlineContentDisposition(file.fileName),
    );
    this.pipeFileStream(file, response);
  }

  @Get(':fileId/thumbnail')
  @Public()
  async thumbnail(
    @Param('fileId') fileId: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const accessToken = this.readFileRouteAccessToken(request, fileId, 'thumbnail');
    const file = await this.filesService.getProtectedThumbnailStream(fileId, accessToken);

    this.setFileStreamHeaders(
      response,
      file,
      this.filesService.getInlineContentDisposition(file.fileName),
    );
    this.pipeFileStream(file, response);
  }

  @Get(':fileId/download')
  @Public()
  async download(
    @Param('fileId') fileId: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const accessToken = this.readFileRouteAccessToken(request, fileId, 'download');
    const rangeHeader = request.headers.range;
    const file = await this.filesService.getProtectedFileStream(fileId, accessToken, rangeHeader);

    this.setFileStreamHeaders(
      response,
      file,
      this.filesService.getAttachmentContentDisposition(file.fileName),
      { acceptRanges: true },
    );
    this.pipeFileStream(file, response);
  }

  @Get(':fileId/office-viewer')
  @Public()
  async officeViewer(
    @Param('fileId') fileId: string,
    @Query('mode') mode: 'view' | 'edit' | undefined,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const accessToken = this.readFileRouteAccessToken(
      request,
      fileId,
      'office-viewer',
      mode === 'edit' ? 'edit' : 'view',
    );
    response.setHeader('Cache-Control', 'no-store');
    response.redirect(this.filesService.getOfficeDocumentUrl(fileId, accessToken));
  }

  @Patch(':fileId/rename')
  @RequirePermissions(Permission.EDIT)
  async rename(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query('workspaceId') workspaceId: string,
    @Body() body: RenameFileDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.rename(user, workspaceId, fileId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':fileId/move')
  @RequirePermissions(Permission.EDIT)
  async move(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query('workspaceId') workspaceId: string,
    @Body() body: MoveFileDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.move(user, workspaceId, fileId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post(':fileId/copy')
  @RequirePermissions(Permission.EDIT)
  async copy(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query('workspaceId') workspaceId: string,
    @Body() body: CopyFileDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.copy(user, workspaceId, fileId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Delete(':fileId')
  @RequirePermissions(Permission.DELETE)
  async remove(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query('workspaceId') workspaceId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<{ ok: true }> {
    await this.filesService.softDelete(user, workspaceId, fileId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return { ok: true };
  }

  @Post(':fileId/restore')
  @RequirePermissions(Permission.EDIT)
  async restore(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query('workspaceId') workspaceId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.restore(user, workspaceId, fileId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':fileId/metadata')
  @RequirePermissions(Permission.EDIT)
  async metadata(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query('workspaceId') workspaceId: string,
    @Body() body: UpdateMetadataDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.updateMetadata(user, workspaceId, fileId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':fileId/lock')
  @RequirePermissions(Permission.EDIT)
  async lock(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query('workspaceId') workspaceId: string,
    @Body() body: LockFileDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.lock(user, workspaceId, fileId, body.lock, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':fileId/legal-hold')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async legalHold(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query('workspaceId') workspaceId: string,
    @Body() body: UpdateLegalHoldDto,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.updateLegalHold(user, workspaceId, fileId, body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get(':fileId/versions')
  @RequirePermissions(Permission.VIEW)
  async versions(
    @Param('fileId') fileId: string,
    @Query('workspaceId') workspaceId: string,
  ): Promise<unknown> {
    return this.filesService.listVersions(workspaceId, fileId);
  }

  @Post(':fileId/versions/:versionId/rollback')
  @RequirePermissions(Permission.VERSION_MANAGEMENT)
  async rollback(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Param('versionId') versionId: string,
    @Query('workspaceId') workspaceId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.rollbackVersion(user, workspaceId, fileId, versionId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post(':fileId/versions/:versionId/restore')
  @RequirePermissions(Permission.VERSION_MANAGEMENT)
  async restoreVersion(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Param('versionId') versionId: string,
    @Query('workspaceId') workspaceId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.rollbackVersion(user, workspaceId, fileId, versionId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get(':fileId/versions/compare')
  @RequirePermissions(Permission.VIEW)
  async compareVersions(
    @CurrentUser() user: { id: string },
    @Param('fileId') fileId: string,
    @Query('workspaceId') workspaceId: string,
    @Query('leftVersionId') leftVersionId: string,
    @Query('rightVersionId') rightVersionId: string,
    @Req() req: { ip?: string; headers: Record<string, string | undefined> },
  ): Promise<unknown> {
    return this.filesService.compareVersions(user, workspaceId, fileId, leftVersionId, rightVersionId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('workspace/:workspaceId/trash')
  @RequirePermissions(Permission.VIEW)
  async trash(@Param('workspaceId') workspaceId: string, @CurrentUser() actor: { id: string }): Promise<unknown> {
    return this.filesService.listTrash(workspaceId, { actorId: actor.id });
  }

  @Get('workspace/:workspaceId/trash/purge-preview')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async previewTrashPurge(
    @Param('workspaceId') workspaceId: string,
  ): Promise<unknown> {
    return this.filesService.previewTrashPurge(workspaceId, true);
  }

  @Post('workspace/:workspaceId/trash/purge')
  @RequirePermissions(Permission.WORKSPACE_ADMIN)
  async emptyTrash(
    @CurrentUser() user: { id: string },
    @Param('workspaceId') workspaceId: string,
  ): Promise<unknown> {
    return this.filesService.emptyTrash(user, workspaceId, true);
  }
}






