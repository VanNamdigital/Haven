import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateBucketCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectVersionsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListBucketsCommand,
  PutObjectCommand,
  GetBucketVersioningCommand,
  PutBucketVersioningCommand,
  ServerSideEncryption,
  S3Client,
  CopyObjectCommand,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import { Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import type {
  CompletedMultipartPart,
  MultipartUploadPart,
  ObjectStoragePort,
} from '@platform/ports';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

@Injectable()
export class StorageService implements OnModuleInit, ObjectStoragePort {
  private readonly client: S3Client;
  private readonly filesBucket: string;
  private readonly tempBucket: string;
  private readonly processedBucket: string;
  private readonly quarantineBucket: string;
  private readonly serverSideEncryption: ServerSideEncryption | undefined;
  private readonly enableBucketVersioning: boolean;
  private readonly manageBuckets: boolean;

  constructor(private readonly configService: ConfigService, @Optional() private readonly db?: DataSource) {
    const internalEndpoint = this.configService.getOrThrow<string>('app.minioEndpoint');

    this.client = this.createClient(internalEndpoint);
    const manageBuckets = this.configService.get<boolean | string>('MINIO_MANAGE_BUCKETS');
    this.manageBuckets = manageBuckets === true || manageBuckets === 'true' || (manageBuckets === undefined && this.configService.get<string>('app.nodeEnv') !== 'production');

    this.filesBucket = this.configService.getOrThrow<string>('app.minioBucketFiles');
    this.tempBucket = this.configService.getOrThrow<string>('app.minioBucketTemp');
    this.processedBucket = this.configService.getOrThrow<string>('app.minioBucketProcessed');
    this.quarantineBucket = this.configService.getOrThrow<string>('app.minioBucketQuarantine');
    this.serverSideEncryption =
      this.configService.get<string>('app.minioServerSideEncryption') === 'AES256' ? ServerSideEncryption.AES256 : undefined;
    this.enableBucketVersioning = this.configService.get<boolean>('app.minioEnableBucketVersioning') ?? true;
  }

  private createClient(endpoint: string): S3Client {
    return new S3Client({
      endpoint: `http${this.configService.get<boolean>('app.minioUseSsl') ? 's' : ''}://${endpoint}`,
      region: this.configService.getOrThrow<string>('app.minioRegion'),
      credentials: {
        accessKeyId: this.configService.getOrThrow<string>('app.minioAccessKey'),
        secretAccessKey: this.configService.getOrThrow<string>('app.minioSecretKey'),
      },
      forcePathStyle: true,
      maxAttempts: 3,
      requestHandler: new NodeHttpHandler({
        connectionTimeout: 5000,
        requestTimeout: 30000,
      }),
    });
  }

  async onModuleInit(): Promise<void> {
    await this.ensureBucket(this.filesBucket);
    await this.ensureBucket(this.tempBucket);
    await this.ensureBucket(this.processedBucket);
    await this.ensureBucket(this.quarantineBucket);
  }

  getFilesBucket(): string {
    return this.filesBucket;
  }

  async ensureBucket(bucket: string): Promise<void> {
    if (!this.manageBuckets) {
      await this.client.send(new HeadBucketCommand({ Bucket: bucket }));
      if (this.enableBucketVersioning && (await this.client.send(new GetBucketVersioningCommand({ Bucket: bucket }))).Status !== 'Enabled') throw new Error('Provision bucket versioning with the storage administrator before starting runtime.');
      return;
    }
    const listed = await this.client.send(new ListBucketsCommand({}));
    const exists = listed.Buckets?.some((item) => item.Name === bucket);
    if (exists) {
      await this.client.send(new HeadBucketCommand({ Bucket: bucket }));
      await this.ensureBucketVersioning(bucket);
      return;
    }

    await this.client.send(new CreateBucketCommand({ Bucket: bucket }));
    await this.ensureBucketVersioning(bucket);
  }

  private async ensureBucketVersioning(bucket: string): Promise<void> {
    if (!this.enableBucketVersioning) {
      return;
    }

    const current = await this.client.send(new GetBucketVersioningCommand({ Bucket: bucket }));
    if (current.Status === 'Enabled') {
      return;
    }

    await this.client.send(
      new PutBucketVersioningCommand({
        Bucket: bucket,
        VersioningConfiguration: {
          Status: 'Enabled',
        },
      }),
    );
  }

  async ping(): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.filesBucket }));
    await this.client.send(new HeadBucketCommand({ Bucket: this.tempBucket }));
    await this.client.send(new HeadBucketCommand({ Bucket: this.processedBucket }));
    await this.client.send(new HeadBucketCommand({ Bucket: this.quarantineBucket }));
  }

  private async putObjectInBucket(bucket: string, objectKey: string, buffer: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: objectKey,
        Body: buffer,
        ContentType: contentType,
        ServerSideEncryption: this.serverSideEncryption,
      }),
    );
  }

  private async putStreamInBucket(
    bucket: string,
    objectKey: string,
    stream: Readable,
    contentType: string,
    contentLength?: number,
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: objectKey,
        Body: stream,
        ContentType: contentType,
        ...(Number.isFinite(contentLength) ? { ContentLength: contentLength } : {}),
        ServerSideEncryption: this.serverSideEncryption,
      }),
    );
  }

  private async headObjectInBucket(bucket: string, objectKey: string): Promise<{ size: number; contentType: string | null }> {
    const metadata = await this.client.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: objectKey,
      }),
    );

    return {
      size: Number(metadata.ContentLength ?? 0),
      contentType: metadata.ContentType ?? null,
    };
  }

  private async readObjectInBucket(bucket: string, objectKey: string, range?: string): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: objectKey,
        ...(range ? { Range: range } : {}),
      }),
    );

    const chunks: Uint8Array[] = [];
    for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
    }

    return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  }

  private async writeObjectInBucketToFile(bucket: string, objectKey: string, filePath: string): Promise<void> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: objectKey,
      }),
    );

    await pipeline(response.Body as Readable, createWriteStream(filePath));
  }

  private async copyObjectBetweenBuckets(sourceBucket: string, sourceKey: string, destinationBucket: string, destinationKey: string): Promise<void> {
    await this.client.send(
      new CopyObjectCommand({
        Bucket: destinationBucket,
        Key: destinationKey,
        CopySource: `${sourceBucket}/${sourceKey}`,
        ServerSideEncryption: this.serverSideEncryption,
      }),
    );
  }

  private async deleteObjectFromBucket(bucket: string, objectKey: string): Promise<void> {
    const versioning = await this.client.send(new GetBucketVersioningCommand({ Bucket: bucket }));
    if (versioning.Status === 'Enabled' || versioning.Status === 'Suspended') {
      // DELETE without VersionId only creates a delete marker. Approved purge
      // must remove the exact key's versions; never delete neighboring prefixes.
      const objects: Array<{ Key: string; VersionId: string }> = [];
      let keyMarker: string | undefined; let versionMarker: string | undefined;
      let complete = false;
      for (let page = 0; page < 20; page++) {
        const result = await this.client.send(new ListObjectVersionsCommand({ Bucket: bucket, Prefix: objectKey, MaxKeys: 1000, KeyMarker: keyMarker, VersionIdMarker: versionMarker }));
        for (const item of [...(result.Versions ?? []), ...(result.DeleteMarkers ?? [])]) {
          if (item.Key === objectKey) {
            if (!item.VersionId) throw new Error('Storage version identity is unavailable.');
            objects.push({ Key: objectKey, VersionId: item.VersionId });
          }
        }
        if (!result.IsTruncated) { complete = true; break; }
        if (!result.NextKeyMarker || (result.NextKeyMarker === keyMarker && result.NextVersionIdMarker === versionMarker)) throw new Error('Storage version pagination did not advance.');
        keyMarker = result.NextKeyMarker; versionMarker = result.NextVersionIdMarker;
      }
      if (!complete) throw new Error('Object version inventory exceeds the bounded purge limit; reconcile before retrying.');
      for (let start = 0; start < objects.length; start += 1000) {
        const result = await this.client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects.slice(start, start + 1000), Quiet: true } }));
        if (result.Errors?.length) throw new Error('Storage retained one or more object versions; cleanup remains pending.');
      }
      const remaining = await this.client.send(new ListObjectVersionsCommand({ Bucket: bucket, Prefix: objectKey, MaxKeys: 1000 }));
      if ([...(remaining.Versions ?? []), ...(remaining.DeleteMarkers ?? [])].some(item => item.Key === objectKey)) throw new Error('Object versions remain after purge; cleanup must retry.');
      return;
    }
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: objectKey,
      }),
    );
  }

  async putObject(objectKey: string, buffer: Buffer, contentType: string): Promise<void> {
    await this.putObjectInBucket(this.filesBucket, objectKey, buffer, contentType);
  }

  async putTempObject(objectKey: string, buffer: Buffer, contentType: string): Promise<void> {
    await this.putObjectInBucket(this.tempBucket, objectKey, buffer, contentType);
  }

  async putTempObjectStream(objectKey: string, stream: Readable, contentType: string, contentLength?: number): Promise<void> {
    await this.putStreamInBucket(this.tempBucket, objectKey, stream, contentType, contentLength);
  }

  contentDisposition(disposition: 'inline' | 'attachment', filename: string): string {
    const asciiFilename = filename
      .replace(/[\\"]/g, '')
      .replace(/[^\x20-\x7E]/g, '_')
      .trim() || 'download';
    const encoded = encodeURIComponent(filename).replace(/['()*]/g, (char) =>
      `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
    );

    return `${disposition}; filename="${asciiFilename}"; filename*=UTF-8''${encoded}`;
  }

  async headObject(objectKey: string): Promise<{ size: number; contentType: string | null }> {
    return this.headObjectInBucket(this.filesBucket, objectKey);
  }

  async headTempObject(objectKey: string): Promise<{ size: number; contentType: string | null }> {
    return this.headObjectInBucket(this.tempBucket, objectKey);
  }

  async putProcessedObject(objectKey: string, buffer: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.processedBucket,
        Key: objectKey,
        Body: buffer,
        ContentType: contentType,
        ServerSideEncryption: this.serverSideEncryption,
      }),
    );
  }

  async readProcessedObject(objectKey: string): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.processedBucket,
        Key: objectKey,
      }),
    );

    const chunks: Uint8Array[] = [];
    for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
    }

    return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  }

  async headProcessedObject(objectKey: string): Promise<{ size: number; contentType: string | null }> {
    const metadata = await this.client.send(
      new HeadObjectCommand({
        Bucket: this.processedBucket,
        Key: objectKey,
      }),
    );

    return {
      size: Number(metadata.ContentLength ?? 0),
      contentType: metadata.ContentType ?? null,
    };
  }

  async readObjectRange(objectKey: string, range: string): Promise<Buffer> {
    return this.readObjectInBucket(this.filesBucket, objectKey, range);
  }

  async readTempObjectRange(objectKey: string, range: string): Promise<Buffer> {
    return this.readObjectInBucket(this.tempBucket, objectKey, range);
  }

  async readObject(objectKey: string): Promise<Buffer> {
    return this.readObjectInBucket(this.filesBucket, objectKey);
  }

  async writeObjectToFile(objectKey: string, filePath: string): Promise<void> {
    await this.writeObjectInBucketToFile(this.filesBucket, objectKey, filePath);
  }

  async writeTempObjectToFile(objectKey: string, filePath: string): Promise<void> {
    await this.writeObjectInBucketToFile(this.tempBucket, objectKey, filePath);
  }

  async streamObject(objectKey: string, onChunk: (chunk: Buffer) => Promise<void>): Promise<void> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.filesBucket,
        Key: objectKey,
      }),
    );

    for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
      await onChunk(Buffer.from(chunk));
    }
  }

  async streamTempObject(objectKey: string, onChunk: (chunk: Buffer) => Promise<void>): Promise<void> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.tempBucket,
        Key: objectKey,
      }),
    );

    for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
      await onChunk(Buffer.from(chunk));
    }
  }

  async getObjectStream(objectKey: string, range?: string): Promise<Readable> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.filesBucket,
        Key: objectKey,
        Range: range,
      }),
    );
    return response.Body as Readable;
  }

  async getProcessedObjectStream(objectKey: string, range?: string): Promise<Readable> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.processedBucket,
        Key: objectKey,
        Range: range,
      }),
    );
    return response.Body as Readable;
  }

  async copyObject(sourceKey: string, destinationKey: string): Promise<void> {
    await this.copyObjectBetweenBuckets(this.filesBucket, sourceKey, this.filesBucket, destinationKey);
  }

  async copyTempObject(sourceKey: string, destinationKey: string): Promise<void> {
    await this.copyObjectBetweenBuckets(this.tempBucket, sourceKey, this.tempBucket, destinationKey);
  }

  async deleteObject(objectKey: string): Promise<void> {
    await this.deleteObjectFromBucket(this.filesBucket, objectKey);
  }

  async deleteTempObject(objectKey: string): Promise<void> {
    await this.deleteObjectFromBucket(this.tempBucket, objectKey);
  }

  async promoteTempObject(sourceKey: string, destinationKey: string): Promise<void> {
    await this.copyObjectBetweenBuckets(this.tempBucket, sourceKey, this.filesBucket, destinationKey);
    await this.scheduleObjectCleanup('temp', sourceKey, 'legacy-promotion-source');
  }

  async scheduleObjectCleanup(area: 'temp' | 'original' | 'processed', objectKey: string, reason = 'upload-compensation', fileId?: string, delayMs = 60_000): Promise<void> {
    if (!this.db) throw new Error('Durable object cleanup requires the database.');
    if (!objectKey || objectKey.length > 512 || /[\x00-\x1f]/.test(objectKey)) throw new Error('Invalid cleanup object identity.');
    await this.db.query(`INSERT INTO object_cleanup_ledger(area,object_key,reason,file_id,next_attempt_at)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(area,object_key) DO UPDATE SET status='PENDING',completed_at=NULL,last_error=NULL,next_attempt_at=EXCLUDED.next_attempt_at
      WHERE object_cleanup_ledger.status='DONE'`, [area, objectKey, reason.slice(0, 128), fileId ?? null, new Date(Date.now() + delayMs)]);
  }
  async copyTempObjectToOriginal(sourceKey: string, destinationKey: string): Promise<void> {
    await this.copyObjectBetweenBuckets(this.tempBucket, sourceKey, this.filesBucket, destinationKey);
  }
  async copyObjectToQuarantine(sourceKey: string, destinationKey: string): Promise<void> {
    await this.copyObjectBetweenBuckets(this.filesBucket, sourceKey, this.quarantineBucket, destinationKey);
  }
  async copyTempObjectToQuarantine(sourceKey: string, destinationKey: string): Promise<void> {
    await this.copyObjectBetweenBuckets(this.tempBucket, sourceKey, this.quarantineBucket, destinationKey);
  }
  async headQuarantineObject(objectKey: string): Promise<{ size: number; contentType: string | null }> {
    return this.headObjectInBucket(this.quarantineBucket, objectKey);
  }

  async moveObjectToQuarantine(sourceKey: string, quarantineKey: string): Promise<void> {
    await this.copyObjectBetweenBuckets(this.filesBucket, sourceKey, this.quarantineBucket, quarantineKey);
    await this.scheduleObjectCleanup('original', sourceKey, 'legacy-quarantine-source');
  }

  async moveTempObjectToQuarantine(sourceKey: string, quarantineKey: string): Promise<void> {
    await this.copyObjectBetweenBuckets(this.tempBucket, sourceKey, this.quarantineBucket, quarantineKey);
    await this.scheduleObjectCleanup('temp', sourceKey, 'legacy-quarantine-source');
  }

  async deleteQuarantineObject(objectKey: string): Promise<void> {
    await this.deleteObjectFromBucket(this.quarantineBucket, objectKey);
  }

  async deleteProcessedObject(objectKey: string): Promise<void> {
    await this.deleteObjectFromBucket(this.processedBucket, objectKey);
  }

  async createTempMultipartUpload(objectKey: string, contentType: string): Promise<string> {
    const response = await this.client.send(
      new CreateMultipartUploadCommand({
        Bucket: this.tempBucket,
        Key: objectKey,
        ContentType: contentType,
        ServerSideEncryption: this.serverSideEncryption,
      }),
    );
    if (!response.UploadId) {
      throw new Error('Storage did not return a multipart upload id.');
    }
    return response.UploadId;
  }

  async uploadTempPart(
    objectKey: string,
    uploadId: string,
    partNumber: number,
    body: Buffer,
    contentLength?: number,
  ): Promise<MultipartUploadPart> {
    const response = await this.client.send(
      new UploadPartCommand({
        Bucket: this.tempBucket,
        Key: objectKey,
        UploadId: uploadId,
        PartNumber: partNumber,
        Body: body,
        ...(Number.isFinite(contentLength) ? { ContentLength: contentLength } : {}),
      }),
    );
    return { partNumber, etag: response.ETag ?? '', size: body.length };
  }

  async completeTempMultipartUpload(
    objectKey: string,
    uploadId: string,
    parts: CompletedMultipartPart[],
  ): Promise<void> {
    const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
    await this.client.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.tempBucket,
        Key: objectKey,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: sorted.map((part) => ({ ETag: part.etag, PartNumber: part.partNumber })),
        },
      }),
    );
  }

  async abortTempMultipartUpload(objectKey: string, uploadId: string): Promise<void> {
    await this.client.send(
      new AbortMultipartUploadCommand({
        Bucket: this.tempBucket,
        Key: objectKey,
        UploadId: uploadId,
      }),
    );
  }
}
