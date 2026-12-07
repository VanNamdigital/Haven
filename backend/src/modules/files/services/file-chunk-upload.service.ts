import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CompleteChunkUploadDto, InitChunkUploadDto } from '../dto-files';
import { FileSecurityService } from './file-security.service';
import { FileReservationService } from './file-reservation.service';
import { FileQueryService } from './file-query.service';
import { FileUploadService } from './file-upload.service';
import { OBJECT_STORAGE_PORT, ObjectStoragePort, AUDIT_SINK, AuditSink } from '@platform/ports';
import { ChunkUploadAccessToken, CompleteUploadResult } from '../file-service.types';

const MAX_CHUNKS = 1000;
const MAX_SINGLE_PART_BYTES = 100 * 1024 * 1024;

export type InitChunkUploadResult = {
  uploadId: string;
  objectKey: string;
  chunkSize: number;
  totalChunks: number;
  expiresInSeconds: number;
  chunkUploadUrl: string;
  chunkUploadHeaders: Record<string, string>;
};

@Injectable()
export class FileChunkUploadService {
  constructor(
    private readonly query: FileQueryService,
    private readonly security: FileSecurityService,
    private readonly reservation: FileReservationService,
    private readonly upload: FileUploadService,
    @Inject(OBJECT_STORAGE_PORT) private readonly storageService: ObjectStoragePort,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    private readonly configService: ConfigService,
  ) {}

  private expectedChunkCount(sizeBytes: number, chunkSize: number): number {
    return Math.max(1, Math.ceil(sizeBytes / chunkSize));
  }

  async initChunkUpload(
    actor: { id: string },
    body: InitChunkUploadDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<InitChunkUploadResult> {
    const workspace = await this.query.getWorkspace(body.workspaceId);
    await this.query.getFolder(body.workspaceId, body.folderId);

    const maxFileSize = this.configService.getOrThrow<number>('app.maxFileSizeBytes');
    if (body.sizeBytes > maxFileSize) {
      throw new BadRequestException({
        message: `File size exceeds the maximum allowed value of ${maxFileSize} bytes.`,
        errorCode: 'FILE_TOO_LARGE',
        suggestedAction: 'Upload a smaller file.',
      });
    }
    if (body.chunkSize > MAX_SINGLE_PART_BYTES) {
      throw new BadRequestException({
        message: `Chunk size must not exceed ${MAX_SINGLE_PART_BYTES} bytes to pass through the edge proxy.`,
        errorCode: 'CHUNK_TOO_LARGE',
        suggestedAction: 'Use chunks of 50MB or smaller.',
      });
    }
    if (body.totalChunks > MAX_CHUNKS) {
      throw new BadRequestException({
        message: `Too many chunks (max ${MAX_CHUNKS}).`,
        errorCode: 'TOO_MANY_CHUNKS',
        suggestedAction: 'Use a larger chunk size.',
      });
    }
    const expected = this.expectedChunkCount(body.sizeBytes, body.chunkSize);
    if (expected !== body.totalChunks) {
      throw new BadRequestException({
        message: `totalChunks ${body.totalChunks} does not match sizeBytes/chunkSize (expected ${expected}).`,
        errorCode: 'CHUNK_COUNT_MISMATCH',
        suggestedAction: 'Recompute totalChunks as ceil(sizeBytes / chunkSize).',
      });
    }

    const extension = this.security.normalizeExtension(body.fileName);
    this.security.validateTypeRestrictions(workspace, body.fileName, body.mimeType);
    const objectKey = `staging/${body.workspaceId}/${randomUUID()}${extension ? `.${extension}` : ''}`;
    const expiresInSeconds = this.configService.getOrThrow<number>('app.presignedUrlExpirySeconds');
    await this.reservation.reserveUploadQuota({
      actorId: actor.id,
      workspace,
      objectKey,
      sizeBytes: body.sizeBytes,
      expiresInSeconds,
    });

    const uploadId = await this.storageService.createTempMultipartUpload(
      objectKey,
      body.mimeType || 'application/octet-stream',
    );

    const apiPublicUrl = this.configService.getOrThrow<string>('app.apiPublicUrl');
    const chunkToken = this.security.createSignedRouteToken<ChunkUploadAccessToken>({
      objectKey,
      uploadId,
      workspaceId: body.workspaceId,
      userId: actor.id,
      contentType: body.mimeType,
      exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
    });

    await this.auditService.log({
      workspaceId: body.workspaceId,
      userId: actor.id,
      action: 'file.upload.chunk.init',
      resourceType: 'file',
      resourceId: objectKey,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        fileName: body.fileName,
        mimeType: body.mimeType,
        sizeBytes: body.sizeBytes,
        totalChunks: body.totalChunks,
        chunkSize: body.chunkSize,
        uploadId,
      },
    });

    return {
      uploadId,
      objectKey,
      chunkSize: body.chunkSize,
      totalChunks: body.totalChunks,
      expiresInSeconds,
      chunkUploadUrl: `${apiPublicUrl.replace(/\/$/, '')}/files/upload/chunk`,
      chunkUploadHeaders: { Authorization: `Bearer ${chunkToken}` },
    };
  }

  async putChunkPart(
    accessToken: string,
    chunkIndex: number,
    totalChunks: number,
    buffer: Buffer,
  ): Promise<{ partNumber: number; etag: string; size: number }> {
    const token = this.security.verifySignedRouteToken<ChunkUploadAccessToken>(
      accessToken,
      'INVALID_CHUNK_TOKEN',
    );
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= totalChunks) {
      throw new BadRequestException({
        message: 'chunkIndex out of range.',
        errorCode: 'CHUNK_INDEX_OUT_OF_RANGE',
        suggestedAction: 'Send chunks with 0 <= chunkIndex < totalChunks.',
      });
    }
    if (buffer.length > MAX_SINGLE_PART_BYTES) {
      throw new BadRequestException({
        message: `Chunk body exceeds ${MAX_SINGLE_PART_BYTES} bytes.`,
        errorCode: 'CHUNK_TOO_LARGE',
        suggestedAction: 'Split the file into smaller chunks.',
      });
    }
    await this.reservation.assertUploadWritable({
      objectKey: token.objectKey,
      workspaceId: token.workspaceId,
      actorId: token.userId,
    });
    const part = await this.storageService.uploadTempPart(
      token.objectKey,
      token.uploadId,
      chunkIndex + 1,
      buffer,
      buffer.length,
    );
    return { partNumber: part.partNumber, etag: part.etag, size: buffer.length };
  }

  async completeChunkUpload(
    actor: { id: string },
    body: CompleteChunkUploadDto,
    context?: { ipAddress?: string; userAgent?: string },
  ): Promise<CompleteUploadResult> {
    await this.query.getWorkspace(body.workspaceId);
    await this.query.getFolder(body.workspaceId, body.folderId);

    const objectMetadata = await this.storageService.headTempObject(body.objectKey).catch(() => null);
    if (!objectMetadata) {
      try {
        const parts = (body.partEtags ?? []).map((etag, index) => ({
          partNumber: index + 1,
          etag,
        }));
        await this.storageService.completeTempMultipartUpload(
          body.objectKey,
          body.uploadId,
          parts,
        );
      } catch {
        throw new BadRequestException({
          message: 'Could not assemble uploaded chunks. Some parts are missing or the upload expired.',
          errorCode: 'CHUNK_ASSEMBLY_FAILED',
          suggestedAction: 'Re-upload the missing chunks and complete again.',
        });
      }
    }

    const assembled = await this.storageService.headTempObject(body.objectKey).catch(() => null);
    if (!assembled || assembled.size !== body.sizeBytes) {
      await this.storageService.abortTempMultipartUpload(body.objectKey, body.uploadId).catch(() => undefined);
      throw new BadRequestException({
        message: 'Assembled object size does not match the declared size.',
        errorCode: 'UPLOAD_SIZE_MISMATCH',
        suggestedAction: 'Re-upload the file and submit completion again.',
      });
    }

    await this.auditService.log({
      workspaceId: body.workspaceId,
      userId: actor.id,
      action: 'file.upload.chunk.complete',
      resourceType: 'file',
      resourceId: body.objectKey,
      ipAddress: context?.ipAddress,
      userAgent: context?.userAgent,
      details: {
        fileName: body.fileName,
        sizeBytes: body.sizeBytes,
        totalChunks: body.totalChunks,
        uploadId: body.uploadId,
      },
    });

    return this.upload.completeUpload(
      actor,
      {
        workspaceId: body.workspaceId,
        folderId: body.folderId,
        fileName: body.fileName,
        objectKey: body.objectKey,
        mimeType: body.mimeType,
        sizeBytes: body.sizeBytes,
        createVersion: body.createVersion,
        versionComment: body.versionComment,
        checksum: body.checksum,
      },
      context,
    );
  }
}
