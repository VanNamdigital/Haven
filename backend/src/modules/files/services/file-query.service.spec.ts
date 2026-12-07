import { describe, expect, it } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { FileQueryService } from './file-query.service';

function makeService(currentMax: string | null = null) {
  const calls: Array<{ clause: string; parameters?: Record<string, unknown> }> = [];
  const query = {
    select() { return this; },
    where(clause: string, parameters?: Record<string, unknown>) { calls.push({ clause, parameters }); return this; },
    andWhere(clause: string, parameters?: Record<string, unknown>) { calls.push({ clause, parameters }); return this; },
    async getRawOne() { return { currentMax }; },
  };
  const folderRepository = {
    async findOne() { return { id: 'folder-1' }; },
  };
  const fileRepository = {
    createQueryBuilder() { return query; },
  };
  const service = new FileQueryService(
    {} as never,
    folderRepository as never,
    fileRepository as never,
    {} as never,
    {} as never,
  );
  return { service, calls };
}

describe('FileQueryService.getNextSequenceNumber', () => {
  it('returns the next padded number scoped to the requested folder', async () => {
    const { service, calls } = makeService('1');
    const result = await service.getNextSequenceNumber({
      workspaceId: 'workspace-1',
      folderId: 'folder-1',
      prefix: 'TEST-DSE-ZZ-00-DR-Z',
      extension: '.pdf',
    });

    expect(result).toEqual({
      nextSequence: '0002',
      currentMax: 1,
      suggestedFileName: 'TEST-DSE-ZZ-00-DR-Z-0002.pdf',
    });
    expect(calls).toContainEqual({ clause: 'file.folderId = :folderId', parameters: { folderId: 'folder-1' } });
    expect(calls).toContainEqual({ clause: 'file.name ~* :matcher', parameters: { matcher: '^TEST-DSE-ZZ-00-DR-Z-([0-9]{4,6})\\.pdf$' } });
  });

  it('starts at one when no matching name exists', async () => {
    const { service } = makeService(null);
    await expect(service.getNextSequenceNumber({
      workspaceId: 'workspace-1',
      prefix: 'TEST-DSE-ZZ-00-DR-Z',
      extension: 'pdf',
    })).resolves.toEqual({
      nextSequence: '0001',
      currentMax: 0,
      suggestedFileName: 'TEST-DSE-ZZ-00-DR-Z-0001.pdf',
    });
  });

  it('rejects when the configured sequence range is exhausted', async () => {
    const { service } = makeService('999999');
    await expect(service.getNextSequenceNumber({
      workspaceId: 'workspace-1',
      prefix: 'TEST-DSE-ZZ-00-DR-Z',
      extension: 'pdf',
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects invalid prefix and extension before querying files', async () => {
    const { service, calls } = makeService();
    await expect(service.getNextSequenceNumber({
      workspaceId: 'workspace-1',
      prefix: 'unsafe/name',
      extension: 'pdf',
    })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.getNextSequenceNumber({
      workspaceId: 'workspace-1',
      prefix: 'TEST-DSE',
      extension: '../pdf',
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(calls).toHaveLength(0);
  });
});
