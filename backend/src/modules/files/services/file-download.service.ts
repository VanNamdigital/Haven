import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { FileVersionEntity } from '@entities/index';
import { DownloadQueryDto } from '../dto-files';
import { Readable } from 'node:stream';
import { Inject } from '@nestjs/common';
import { OBJECT_STORAGE_PORT, ObjectStoragePort, AUDIT_SINK, AuditSink } from '@platform/ports';
import { RouteGrantResponse } from '../file-service.types';
import { FileQueryService } from './file-query.service';
import { FileSecurityService } from './file-security.service';
import { PdfDeliveryService } from '@platform/delivery/pdf-delivery.service';

@Injectable()
export class FileDownloadService {
  constructor(
    @Inject(OBJECT_STORAGE_PORT) private readonly storageService: ObjectStoragePort,
    private readonly query: FileQueryService,
    private readonly security: FileSecurityService,
    @InjectRepository(FileVersionEntity)
    private readonly versionRepository: Repository<FileVersionEntity>,
    private readonly configService: ConfigService,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    private readonly delivery: PdfDeliveryService,
  ) {}

  getInlineContentDisposition(fileName: string): string {
      return this.storageService.contentDisposition('inline', fileName);
    }
  
  getAttachmentContentDisposition(fileName: string): string {
      return this.storageService.contentDisposition('attachment', fileName);
    }
  
  async getDownloadUrl(
      actor: { id: string },
      fileId: string,
      query: DownloadQueryDto,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<{ downloadUrl: string; expiresInSeconds: number; fileName: string } & RouteGrantResponse> {
      const file = await this.query.resolveFileWithVersion(fileId, query.workspaceId);
      if (file.isDeleted) {
        throw new NotFoundException({
          message: 'Deleted files cannot be downloaded.',
          errorCode: 'FILE_IN_TRASH',
          suggestedAction: 'Restore the file before downloading it.',
        });
      }
      await this.security.assertFileCleanForAction(actor, file, 'downloaded', context);
  
      const versionId = query.versionId ?? file.currentVersionId;
      if (!versionId) {
        throw new NotFoundException({
          message: 'No downloadable version found for this file.',
          errorCode: 'FILE_VERSION_NOT_FOUND',
          suggestedAction: 'Upload a file version before requesting download.',
        });
      }
  
      const version = await this.versionRepository.findOne({
        where: {
          id: versionId,
          fileId: file.id,
        },
      });
  
      if (!version) {
        throw new NotFoundException({
          message: 'Requested file version does not exist.',
          errorCode: 'FILE_VERSION_NOT_FOUND',
          suggestedAction: 'Use an existing version ID and retry.',
        });
      }
      this.security.assertVersionPromoted(version, 'downloaded');
      await this.delivery.resolve(file, version, actor.id);
  
      const expiresInSeconds = this.configService.getOrThrow<number>('app.presignedUrlExpirySeconds');
      const downloadGrant = this.security.buildProtectedFileRouteGrant(
        file.id,
        query.workspaceId,
        version.id,
        actor.id,
        'download',
      );
      const downloadUrl = downloadGrant.url;
  
      await this.auditService.log({
        workspaceId: query.workspaceId,
        userId: actor.id,
        action: 'file.download.url.generate',
        resourceType: 'file',
        resourceId: file.id,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: {
          versionId: version.id,
        },
      });
  
      return { downloadUrl, expiresInSeconds, fileName: file.name, _routeGrants: [downloadGrant] };
    }
  
  async getProtectedFileContents(
      fileId: string,
      accessToken: string,
    ): Promise<{
      buffer: Buffer;
      fileName: string;
      mimeType: string;
      contentType: string;
      sizeBytes: string;
    }> {
      const result = await this.getProtectedFileStream(fileId, accessToken);
      const chunks: Buffer[] = [];
      for await (const chunk of result.stream) {
        chunks.push(chunk);
      }
      return {
        buffer: Buffer.concat(chunks),
        fileName: result.fileName,
        mimeType: result.mimeType,
        contentType: result.contentType,
        sizeBytes: result.sizeBytes,
      };
    }
  
  async getProtectedFileStream(
      fileId: string,
      accessToken: string,
      rangeHeader?: string,
    ): Promise<{
      stream: Readable;
      fileName: string;
      mimeType: string;
      contentType: string;
      sizeBytes: string;
      range?: { start: number; end: number; contentLength: number; contentRange: string };
    }> {
      const token = this.security.verifyWopiAccessToken(fileId, accessToken);
      const file = await this.query.resolveFileWithVersion(fileId, token.workspaceId);
      await this.security.assertFileCleanForAction({ id: token.userId }, file, 'downloaded');
      const version = await this.versionRepository.findOne({
        where: {
          id: token.versionId,
          fileId: file.id,
        },
      });
      if (!version) {
        throw new NotFoundException({
          message: 'Requested file version does not exist.',
          errorCode: 'FILE_VERSION_NOT_FOUND',
          suggestedAction: 'Open a fresh preview from the application.',
        });
      }
      this.security.assertVersionPromoted(version, 'downloaded');
  
      const object = await this.delivery.resolve(file, version, token.userId);
      const totalSize = Number(object.sizeBytes);
      const range = this.parseByteRange(rangeHeader, totalSize);
      const storageRange = range ? `bytes=${range.start}-${range.end}` : undefined;
  
      return {
        stream: object.processed
          ? await this.storageService.getProcessedObjectStream(object.storageKey, storageRange)
          : await this.storageService.getObjectStream(object.storageKey, storageRange),
        fileName: file.name,
        mimeType: object.processed ? 'application/pdf' : version.mimeType,
        contentType: object.processed ? 'application/pdf' : version.mimeType,
        sizeBytes: object.sizeBytes,
        range,
      };
    }
  
  parseByteRange(
      rangeHeader: string | undefined,
      totalSize: number,
    ): { start: number; end: number; contentLength: number; contentRange: string } | undefined {
      if (!rangeHeader || !Number.isFinite(totalSize) || totalSize <= 0) return undefined;
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match) return undefined;
      const [, startValue, endValue] = match;
      let start = startValue ? Number(startValue) : 0;
      let end = endValue ? Number(endValue) : totalSize - 1;
      if (!startValue && endValue) {
        const suffixLength = Number(endValue);
        start = Math.max(totalSize - suffixLength, 0);
        end = totalSize - 1;
      }
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end < start ||
        start >= totalSize
      ) {
        return undefined;
      }
      end = Math.min(end, totalSize - 1);
      return {
        start,
        end,
        contentLength: end - start + 1,
        contentRange: `bytes ${start}-${end}/${totalSize}`,
      };
    }
}
