import type { Folder } from './types';

/** Hide only the synthetic root; a nested user folder named root remains visible. */
export function isWorkspaceRoot(folder: Folder): boolean {
  return !folder.parentId && (folder.path === '/' || folder.name.trim().toLowerCase() === 'root');
}

export function getFolderHierarchy(
  folders: Folder[],
  folderId: string | null,
  workspaceId?: string | null,
): Folder[] {
  const map = new Map(
    folders
      .filter((folder) => !workspaceId || folder.workspaceId === workspaceId)
      .map((folder) => [folder.id, folder]),
  );
  const visited = new Set<string>();
  const path: Folder[] = [];
  let current = folderId ? map.get(folderId) : undefined;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    path.unshift(current);
    current = current.parentId ? map.get(current.parentId) : undefined;
  }
  return path;
}
