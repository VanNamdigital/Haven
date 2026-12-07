import type { Readable } from 'node:stream';

/**
 * Injection token for Drive Core access to object storage.
 *
 * The contract deliberately exposes storage operations, not S3/MinIO client
 * types, bucket names, or credentials. Bucket provisioning remains an
 * infrastructure concern owned by the concrete adapter.
 */
export const OBJECT_STORAGE_PORT = Symbol('platform.object-storage-port');

export type StoredObjectMetadata = Readonly<{
  size: number;
  contentType: string | null;
}>;

export type MultipartUploadPart = Readonly<{
  partNumber: number;
  etag: string;
  size?: number;
}>;

export type CompletedMultipartPart = Readonly<{
  partNumber: number;
  etag: string;
}>;

export type StorageChunkHandler = (chunk: Buffer) => Promise<void>;

/**
 * Current Drive object-storage vocabulary. The `temp`, `processed`, and
 * `quarantine` locations are logical lifecycle areas, not physical bucket
 * names, so callers remain independent of the storage transport.
 */
export interface ObjectStoragePort {
  scheduleObjectCleanup(area: 'temp' | 'original' | 'processed', objectKey: string, reason?: string, fileId?: string, delayMs?: number): Promise<void>;
  ping(): Promise<void>;
  contentDisposition(disposition: 'inline' | 'attachment', filename: string): string;
  putObject(objectKey: string, buffer: Buffer, contentType: string): Promise<void>;
  putTempObject(objectKey: string, buffer: Buffer, contentType: string): Promise<void>;
  putTempObjectStream(
    objectKey: string,
    stream: Readable,
    contentType: string,
    contentLength?: number,
  ): Promise<void>;
  headObject(objectKey: string): Promise<StoredObjectMetadata>;
  headTempObject(objectKey: string): Promise<StoredObjectMetadata>;
  putProcessedObject(objectKey: string, buffer: Buffer, contentType: string): Promise<void>;
  readProcessedObject(objectKey: string): Promise<Buffer>;
  headProcessedObject(objectKey: string): Promise<StoredObjectMetadata>;
  readObjectRange(objectKey: string, range: string): Promise<Buffer>;
  readTempObjectRange(objectKey: string, range: string): Promise<Buffer>;
  readObject(objectKey: string): Promise<Buffer>;
  writeObjectToFile(objectKey: string, filePath: string): Promise<void>;
  writeTempObjectToFile(objectKey: string, filePath: string): Promise<void>;
  streamObject(objectKey: string, onChunk: StorageChunkHandler): Promise<void>;
  streamTempObject(objectKey: string, onChunk: StorageChunkHandler): Promise<void>;
  getObjectStream(objectKey: string, range?: string): Promise<Readable>;
  getProcessedObjectStream(objectKey: string, range?: string): Promise<Readable>;
  copyObject(sourceKey: string, destinationKey: string): Promise<void>;
  copyTempObject(sourceKey: string, destinationKey: string): Promise<void>;
  deleteObject(objectKey: string): Promise<void>;
  deleteTempObject(objectKey: string): Promise<void>;
  promoteTempObject(sourceKey: string, destinationKey: string): Promise<void>;
  moveObjectToQuarantine(sourceKey: string, quarantineKey: string): Promise<void>;
  moveTempObjectToQuarantine(sourceKey: string, quarantineKey: string): Promise<void>;
  deleteQuarantineObject(objectKey: string): Promise<void>;
  deleteProcessedObject(objectKey: string): Promise<void>;
  createTempMultipartUpload(objectKey: string, contentType: string): Promise<string>;
  uploadTempPart(
    objectKey: string,
    uploadId: string,
    partNumber: number,
    body: Buffer,
    contentLength?: number,
  ): Promise<MultipartUploadPart>;
  completeTempMultipartUpload(
    objectKey: string,
    uploadId: string,
    parts: CompletedMultipartPart[],
  ): Promise<void>;
  abortTempMultipartUpload(objectKey: string, uploadId: string): Promise<void>;
}
