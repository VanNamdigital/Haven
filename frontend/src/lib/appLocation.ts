import { NAV_LABELS, type SidebarNavId } from '../AppShared';

export type AppLocation = {
  workspaceId: string | null;
  view: SidebarNavId | `plugin:${string}`;
  folderId: string | null;
};

export function readAppLocation(search: string): AppLocation {
  const params = new URLSearchParams(search);
  const view = params.get('view') ?? 'my-files';
  return {
    workspaceId: params.get('workspace'),
    view:
      Object.prototype.hasOwnProperty.call(NAV_LABELS, view) || /^plugin:[a-z0-9_-]+$/i.test(view)
        ? (view as AppLocation['view'])
        : 'my-files',
    folderId: params.get('folder'),
  };
}

export function writeAppLocation(url: URL, location: AppLocation): string {
  const result = new URL(url);
  for (const [key, value] of [
    ['workspace', location.workspaceId],
    ['view', location.view],
    ['folder', location.folderId],
  ] as const) {
    if (value) result.searchParams.set(key, value);
    else result.searchParams.delete(key);
  }
  return `${result.pathname}${result.search}${result.hash}`;
}
