import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as path from 'node:path';
import { JobType } from '@entities/index';
import { JobsService } from '@modules/jobs/jobs.service';
import { Readable } from 'node:stream';
import { Inject } from '@nestjs/common';
import { OBJECT_STORAGE_PORT, ObjectStoragePort } from '@platform/ports';
import { ModelConversionMetadata } from '@modules/files/file-service.types';
import { FILE_PREVIEW_SOURCE_PORT, FilePreviewSourcePort } from '@modules/files/ports/file-preview-source.port';
import { PdfDeliveryService } from '@platform/delivery/pdf-delivery.service';

@Injectable()
export class FilePreviewContentService {
  constructor(
    @Inject(OBJECT_STORAGE_PORT) private readonly storageService: ObjectStoragePort,
    private readonly jobsService: JobsService,
    @Inject(FILE_PREVIEW_SOURCE_PORT) private readonly files: FilePreviewSourcePort,
    private readonly delivery: PdfDeliveryService,
  ) {}

  async getReadyModelConversion(
      fileId: string,
      versionId: string,
    ): Promise<ModelConversionMetadata | null> {
      const metadata = await this.files.findMetadata(fileId);
      const conversion = metadata?.documentMetadata?.modelConversion as
        | ModelConversionMetadata
        | undefined;
  
      if (!conversion) {
        return null;
      }
  
      if (
        conversion.format !== 'xkt' ||
        conversion.versionId !== versionId ||
        !conversion.outputStorageKey ||
        !conversion.outputContentType ||
        !conversion.outputSize
      ) {
        return null;
      }
  
      await this.storageService.headProcessedObject(conversion.outputStorageKey);
      return conversion;
    }
  
  async getLatestModelConversionJob(workspaceId: string, fileId: string) {
      const jobs = await this.jobsService.listByWorkspace(workspaceId, fileId);
      return jobs.find((job) => job.type === JobType.MODEL_CONVERSION) ?? null;
    }
  
  async getProtectedModelContents(
      fileId: string,
      accessToken: string,
    ): Promise<{
      buffer: Buffer;
      fileName: string;
      mimeType: string;
      contentType: string;
      sizeBytes: string;
    }> {
      const result = await this.getProtectedModelStream(fileId, accessToken);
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
  
  async getProtectedModelStream(
      fileId: string,
      accessToken: string,
    ): Promise<{
      stream: Readable;
      fileName: string;
      mimeType: string;
      contentType: string;
      sizeBytes: string;
    }> {
      const token = this.files.verifyWopiAccessToken(fileId, accessToken);
      const file = await this.files.resolveFileWithVersion(fileId, token.workspaceId);
      await this.files.assertFileCleanForAction({ id: token.userId }, file, 'previewed');
      const version = await this.files.findVersion(file.id, token.versionId);
      if (!version) {
        throw new NotFoundException({
          message: 'Requested file version does not exist.',
          errorCode: 'FILE_VERSION_NOT_FOUND',
          suggestedAction: 'Open a fresh preview from the application.',
        });
      }
      this.files.assertVersionPromoted(version, 'previewed');
      if (await this.delivery.isRequired(file, version)) throw new ForbiddenException({ message: 'Model delivery is unavailable for protected PDFs.', errorCode: 'WATERMARK_ALTERNATE_DELIVERY_BLOCKED' });
      if (file.extension === 'xkt' && version) {
        return {
          stream: await this.storageService.getObjectStream(version.storageKey),
          fileName: file.name,
          mimeType: version.mimeType,
          contentType: version.mimeType,
          sizeBytes: version.sizeBytes,
        };
      }
      const conversion = await this.getReadyModelConversion(file.id, token.versionId);
  
      if (!conversion?.outputStorageKey) {
        throw new NotFoundException({
          message: 'Converted model file was not found.',
          errorCode: 'MODEL_CONVERSION_NOT_FOUND',
          suggestedAction: 'Wait for conversion to complete or re-upload the IFC file.',
        });
      }
  
      await this.storageService.headProcessedObject(conversion.outputStorageKey);
      const fileName = `${path.parse(file.name).name}.xkt`;
  
      return {
        stream: await this.storageService.getProcessedObjectStream(conversion.outputStorageKey),
        fileName,
        mimeType: conversion.outputContentType,
        contentType: conversion.outputContentType,
        sizeBytes: String(conversion.outputSize),
      };
    }
  
  async getProtectedThumbnailContents(
      fileId: string,
      accessToken: string,
    ): Promise<{
      buffer: Buffer;
      fileName: string;
      mimeType: string;
      contentType: string;
      sizeBytes: string;
    }> {
      const result = await this.getProtectedThumbnailStream(fileId, accessToken);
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
  
  async getProtectedThumbnailStream(
      fileId: string,
      accessToken: string,
    ): Promise<{
      stream: Readable;
      fileName: string;
      mimeType: string;
      contentType: string;
      sizeBytes: string;
    }> {
      const token = this.files.verifyWopiAccessToken(fileId, accessToken);
      const file = await this.files.resolveFileWithVersion(fileId, token.workspaceId);
      await this.files.assertFileCleanForAction({ id: token.userId }, file, 'previewed');
      const version = await this.files.findVersion(file.id, token.versionId);
      if (!version) {
        throw new NotFoundException({
          message: 'Requested file version does not exist.',
          errorCode: 'FILE_VERSION_NOT_FOUND',
          suggestedAction: 'Open a fresh preview from the application.',
        });
      }
      this.files.assertVersionPromoted(version, 'previewed');
      if (await this.delivery.isRequired(file, version)) throw new ForbiddenException({ message: 'Unwatermarked thumbnails are unavailable for protected PDFs.', errorCode: 'WATERMARK_ALTERNATE_DELIVERY_BLOCKED' });
      const metadata = await this.files.findMetadata(fileId);
      const processing = metadata?.documentMetadata?.processing as
        | { thumbnail?: { storageKey?: string; contentType?: string } }
        | undefined;
      const storageKey = processing?.thumbnail?.storageKey;
      if (!storageKey) {
        throw new NotFoundException({
          message: 'Thumbnail is not ready for this file.',
          errorCode: 'THUMBNAIL_NOT_READY',
          suggestedAction: 'Wait for processing jobs to complete.',
        });
      }
      const objectMetadata = await this.storageService.headProcessedObject(storageKey);
      const contentType =
        processing.thumbnail?.contentType ?? objectMetadata.contentType ?? 'image/svg+xml';
      return {
        stream: await this.storageService.getProcessedObjectStream(storageKey),
        fileName: `${path.parse(file.name).name}.thumbnail.svg`,
        mimeType: contentType,
        contentType,
        sizeBytes: String(objectMetadata.size),
      };
    }
}
