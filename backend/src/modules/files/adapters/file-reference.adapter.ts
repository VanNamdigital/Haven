import { Inject, Injectable } from '@nestjs/common';
import type { ResourceReference } from '@common/contracts/resource-reference';
import type { FileReadPort, FileReferencePort } from '../ports';
import { FILE_READ_PORT } from '../ports';

/**
 * Compatibility adapter for business capabilities that need to persist a
 * Drive reference. It exposes no storage key, file bytes, or ORM entity.
 */
@Injectable()
export class FileReferenceAdapter implements FileReferencePort {
  constructor(
    @Inject(FILE_READ_PORT)
    private readonly fileReadPort: FileReadPort,
  ) {}

  async getFileReference(fileId: string): Promise<ResourceReference | null> {
    const file = await this.fileReadPort.findFile(fileId);
    return file
      ? {
          workspaceId: file.workspaceId,
          resourceType: 'FILE' as const,
          resourceId: file.id,
        }
      : null;
  }

  async getFileVersionReference(fileVersionId: string): Promise<ResourceReference | null> {
    const version = await this.fileReadPort.findFileVersion(fileVersionId);
    return version
      ? {
          workspaceId: version.workspaceId,
          resourceType: 'FILE_VERSION' as const,
          resourceId: version.id,
        }
      : null;
  }
}
