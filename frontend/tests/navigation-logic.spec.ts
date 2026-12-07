import { expect, test } from '@playwright/test';
import { getFolderHierarchy, isWorkspaceRoot } from '../src/lib/folderHierarchy';
import { readAppLocation, writeAppLocation } from '../src/lib/appLocation';
import { getPresetSolutionProfile } from '../src/features/presets/presetSolutionProfile';
import { emptyPresetSchema } from '../src/features/presets/presetTypes';

const root = { id: 'r', workspaceId: 'w', parentId: null, name: 'root', path: '/root' };
const discipline = {
  id: 'd',
  workspaceId: 'w',
  parentId: 'r',
  name: 'Kết cấu',
  path: '/root/Kết cấu',
};
const userRoot = {
  id: 'u',
  workspaceId: 'w',
  parentId: 'd',
  name: 'root',
  path: '/root/Kết cấu/root',
};

test('breadcrumb follows real parent IDs and hides only the technical root', () => {
  const path = getFolderHierarchy([userRoot, discipline, root], 'u', 'w');
  expect(path.map((folder) => folder.id)).toEqual(['r', 'd', 'u']);
  expect(path.filter((folder) => !isWorkspaceRoot(folder)).map((folder) => folder.name)).toEqual([
    'Kết cấu',
    'root',
  ]);
  expect(
    getFolderHierarchy([{ ...root, workspaceId: 'other' }, discipline], 'd', 'w').map(
      (folder) => folder.id,
    ),
  ).toEqual(['d']);
});
test('breadcrumb terminates on corrupted cycles and unknown folders', () => {
  expect(getFolderHierarchy([{ ...discipline, parentId: 'u' }, userRoot], 'u', 'w')).toHaveLength(
    2,
  );
  expect(getFolderHierarchy([root], 'missing', 'w')).toEqual([]);
});
test('navigation round trip retains workspace, screen, folder and unrelated URL data', () => {
  const location = { workspaceId: 'w', view: 'information-management' as const, folderId: null };
  const url = writeAppLocation(
    new URL('https://example.test/?lang=vi&folder=old#main-content'),
    location,
  );
  expect(readAppLocation(new URL(url, 'https://example.test').search)).toEqual(location);
  expect(url).toContain('lang=vi');
  expect(url).not.toContain('folder=');
  expect(url).toContain('#main-content');
  expect(readAppLocation('?view=unknown').view).toBe('my-files');
});
test('capability profile selection is driven by preset features, including custom CDE keys', () => {
  const schema = emptyPresetSchema();
  expect(getPresetSolutionProfile(schema)).toBe('simple_drive');
  schema.informationManagement = {
    enabled: true,
    revision: 2,
    deliveryPlanning: true,
    handover: true,
    workingState: 'wip',
    releaseStates: ['published'],
  };
  expect(getPresetSolutionProfile(schema)).toBe('construction_cde');
});
