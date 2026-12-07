import { BadRequestException, NotFoundException } from '@nestjs/common';
import { FolderEntity } from '@entities/folder.entity';
import { FoldersService } from './folders.service';
import { describe, it, expect } from '@jest/globals';

function service(rows: Array<Partial<FolderEntity>>): FoldersService {
  const repository = {
    findOne: async ({ where }: { where: { id: string; workspaceId: string } }) =>
      rows.find((row) => row.id === where.id && row.workspaceId === where.workspaceId) ?? null,
  };
  return new FoldersService(
    repository as never,
    null as never,
    null as never,
    null as never,
    null as never,
    null as never,
    null as never,
    null as never,
    null as never,
  );
}

const root = { id: 'root', workspaceId: 'project', parentId: null, name: 'root', path: '/root' };
const discipline = {
  id: 'structure',
  workspaceId: 'project',
  parentId: 'root',
  name: 'Kết cấu',
  path: '/root/Kết cấu',
};
const detail = {
  id: 'detail',
  workspaceId: 'project',
  parentId: 'structure',
  name: 'Móng',
  path: '/root/Kết cấu/Móng',
};

describe('folder path for navigation restoration', () => {
  it('returns actual ancestors in order, including the root identity used for navigation', async () => {
    expect(await service([detail, root, discipline]).getFolderPath('project', 'detail')).toEqual([
      root,
      discipline,
      detail,
    ]);
  });
  it('does not cross workspace boundaries when a parent reference is invalid', async () => {
    await expect(
      service([detail, { ...discipline, workspaceId: 'other' }, root]).getFolderPath(
        'project',
        'detail',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
  it('rejects deleted folders and missing ancestors', async () => {
    await expect(
      service([{ ...detail, isDeleted: true }, root, discipline]).getFolderPath(
        'project',
        'detail',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service([detail]).getFolderPath('project', 'detail')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
  it('terminates on cyclic hierarchies', async () => {
    await expect(
      service([{ ...discipline, parentId: 'detail' }, detail]).getFolderPath('project', 'detail'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
