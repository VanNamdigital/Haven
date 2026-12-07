import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';

export function createUploadChecksum() {
  const digest = createHash('sha256');
  let byteLength = 0;
  return {
    update(chunk: Buffer): void {
      byteLength += chunk.length;
      digest.update(chunk);
    },
    finish(expectedSize: number): string {
      if (byteLength !== expectedSize) {
        throw new BadRequestException({
          message: 'Uploaded object changed or no longer matches its declared size.',
          errorCode: 'UPLOAD_SIZE_MISMATCH',
          suggestedAction: 'Restart the upload and submit completion again.',
        });
      }
      return digest.digest('hex');
    },
  };
}

export function isValidSha256(value: string): boolean {
  return /^[a-fA-F0-9]{64}$/.test(value);
}

export function doesChecksumMatch(expected: string | undefined, actual: string): boolean {
  return expected === undefined || expected.toLowerCase() === actual;
}
