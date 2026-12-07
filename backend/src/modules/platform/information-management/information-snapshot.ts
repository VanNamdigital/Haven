import { createHash } from 'node:crypto';
import type { FileEntity } from '@entities/file.entity';

export function canonicalJson(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value))
    return `[${value.map((item) => canonicalJson(item ?? null)).join(',')}]`;
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .filter((key) => object[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export function snapshotHash(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}

export function resourceSnapshot(
  file: FileEntity,
  metadata: Record<string, unknown>,
  bindingId: string | null,
) {
  return JSON.parse(
    canonicalJson({
      fileId: file.id,
      fileVersionId: file.currentVersionId,
      fileName: file.name,
      sizeBytes: String(file.sizeBytes),
      authorId: file.createdBy,
      lifecycleVersion: file.lifecycleVersion ?? 0,
      metadataVersion: file.metadataVersion ?? 0,
      stateKey: file.stateKey,
      presetBindingId: bindingId,
      metadata,
    }),
  ) as Record<string, unknown>;
}
