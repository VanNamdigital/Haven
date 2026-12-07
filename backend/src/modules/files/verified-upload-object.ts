import path from 'node:path';

export function getVerifiedUploadObjectKey(workspaceId: string, objectKey: string): string {
  return `verified/${workspaceId}/${path.basename(objectKey)}`;
}
