import type { ResourceReference } from '@common/contracts/resource-reference';

/**
 * Injection token for creating Drive-owned references that business modules
 * can persist. It intentionally exposes no storage key or binary operation.
 */
export const FILE_REFERENCE_PORT = Symbol('drive-core.file-reference-port');

export interface FileReferencePort {
  getFileReference(fileId: string): Promise<ResourceReference | null>;
  getFileVersionReference(fileVersionId: string): Promise<ResourceReference | null>;
}
