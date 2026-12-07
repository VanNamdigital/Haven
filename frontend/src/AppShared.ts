import type { TranslationKey } from './lib/i18n';
import type {
  FileItem,
  Folder,
  Notification,
  Workspace,
  WorkspaceRetentionPolicy,
  WorkspaceSharingPolicy,
} from './lib/types';

export type SidebarNavId =
  | 'home'
  | 'my-files'
  | 'recent'
  | 'favorites'
  | 'shared'
  | 'shared-by-me'
  | 'trash'
  | 'my-tasks'
  | 'kanban'
  | 'approval-inbox'
  | 'workflows'
  | 'reports'
  | 'information-management'
  | 'workspaces'
  | 'tags'
  | 'members'
  | 'audit'
  | 'admin-center'
  | 'settings'
  | 'workspace-settings'
  | 'storage-pools'
  | 'document-links'
  | 'transmittals'
  | 'workspace-documents'
  | 'drawings'
  | 'models';

export const EXPLORER_VIEWS = new Set<SidebarNavId>([
  'home',
  'my-files',
  'workspace-documents',
  'drawings',
  'models',
]);
export const FILE_VIEWS = new Set<SidebarNavId>([
  'home',
  'my-files',
  'workspace-documents',
  'drawings',
  'models',
  'recent',
  'favorites',
  'shared',
  'shared-by-me',
  'trash',
]);
export const WORK_MANAGEMENT_VIEWS = new Set<SidebarNavId>([
  'my-tasks',
  'kanban',
  'approval-inbox',
  'workflows',
  'reports',
  'transmittals',
  'information-management',
]);

export const NAV_LABELS: Record<SidebarNavId, string> = {
  home: 'Home',
  'my-files': 'My Files',
  recent: 'Recent',
  favorites: 'Favorites',
  shared: 'Shared with Me',
  'shared-by-me': 'Shared by Me',
  trash: 'Trash',
  'my-tasks': 'My Tasks',
  kanban: 'Kanban',
  'approval-inbox': 'Approval Inbox',
  workflows: 'Workflows',
  reports: 'Reports',
  'information-management': 'Information management',
  workspaces: 'Workspaces',
  tags: 'Tags',
  members: 'Members',
  audit: 'Audit Log',
  'admin-center': 'Admin Center',
  settings: 'Settings',
  'workspace-settings': 'Project Settings',
  'storage-pools': 'Storage Pools',
  'document-links': 'Document Links',
  transmittals: 'Transmittals',
  'workspace-documents': 'Documents',
  drawings: 'Drawings',
  models: 'Models',
};

export const NAV_LABEL_KEYS: Partial<Record<SidebarNavId, TranslationKey>> = {
  home: 'nav.home',
  'my-files': 'nav.myFiles',
  recent: 'nav.recent',
  favorites: 'nav.favorites',
  shared: 'nav.shared',
  'shared-by-me': 'nav.sharedByMe',
  trash: 'nav.trash',
  'my-tasks': 'nav.myTasks',
  kanban: 'nav.kanban',
  'approval-inbox': 'nav.approvalInbox',
  workflows: 'nav.workflows',
  reports: 'nav.reports',
  'information-management': 'nav.informationManagement',
  workspaces: 'nav.workspaces',
  tags: 'nav.tags',
  members: 'nav.members',
  audit: 'nav.audit',
  'admin-center': 'nav.adminCenter',
  settings: 'nav.settings',
  'workspace-settings': 'common.projectSettings',
  'storage-pools': 'nav.storagePools',
  'document-links': 'nav.documentLinks',
  transmittals: 'nav.transmittals',
  'workspace-documents': 'nav.workspaceDocuments',
  drawings: 'nav.drawings',
  models: 'nav.models',
};

const DEFAULT_SHARING_POLICY: WorkspaceSharingPolicy = {
  allowPublicLinks: true,
  allowExternalUsers: false,
  allowAnonymousLinks: true,
  requireLinkExpiry: false,
  requireLinkPassword: false,
  allowPublicDownload: true,
  allowPublicEdit: false,
  allowResharing: true,
  allowedExternalDomains: [],
  blockedFileExtensions: ['exe', 'bat', 'cmd', 'ps1', 'vbs', 'scr', 'msi'],
  maxLinkExpiryDays: null,
};

const DEFAULT_RETENTION_POLICY: WorkspaceRetentionPolicy = {
  trashRetentionDays: 30,
  legalHoldEnabled: false,
};

export const debugSidebar = import.meta.env?.DEV ?? false;

export function unwrapPayload<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

export function unwrapTextPayload(payload: unknown): string {
  if (typeof payload === 'string') {
    try {
      const parsed = JSON.parse(payload) as unknown;
      if (parsed && typeof parsed === 'object' && 'data' in (parsed as Record<string, unknown>)) {
        const data = (parsed as { data: unknown }).data;
        return typeof data === 'string' ? data : String(data ?? '');
      }
    } catch {
      return payload;
    }

    return payload;
  }

  return String(unwrapPayload<unknown>(payload) ?? '');
}

export function formatBytes(value: string | number | null | undefined): string {
  const bytes = Number(value ?? 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let i = 0;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i += 1;
  }
  return `${size.toFixed(1)} ${units[i]}`;
}

export function storagePercent(workspace: Workspace | null): number {
  if (!workspace) return 0;
  const used = Number(workspace.storageUsedBytes);
  const quota = Number(workspace.storageQuotaBytes);
  if (!Number.isFinite(used) || !Number.isFinite(quota) || quota <= 0) return 0;
  return Math.min(100, Math.round((used / quota) * 100));
}

export function getSharingPolicy(workspace: Workspace | null): WorkspaceSharingPolicy {
  return {
    ...DEFAULT_SHARING_POLICY,
    ...(workspace?.sharingPolicy ?? {}),
    allowedExternalDomains: workspace?.sharingPolicy?.allowedExternalDomains ?? DEFAULT_SHARING_POLICY.allowedExternalDomains,
    blockedFileExtensions: workspace?.sharingPolicy?.blockedFileExtensions ?? DEFAULT_SHARING_POLICY.blockedFileExtensions,
    maxLinkExpiryDays: workspace?.sharingPolicy?.maxLinkExpiryDays ?? DEFAULT_SHARING_POLICY.maxLinkExpiryDays,
  };
}

export function getRetentionPolicy(workspace: Workspace | null): WorkspaceRetentionPolicy {
  return {
    ...DEFAULT_RETENTION_POLICY,
    ...(workspace?.retentionPolicy ?? {}),
  };
}

export function toFileItem(raw: Record<string, unknown>): FileItem {
  const antivirusScanStatus = raw.antivirusScanStatus ?? raw.antivirus_scan_status;
  const antivirusScanResult = raw.antivirusScanResult ?? raw.antivirus_scan_result;
  const antivirusScanEngine = raw.antivirusScanEngine ?? raw.antivirus_scan_engine;
  const antivirusScannedAt = raw.antivirusScannedAt ?? raw.antivirus_scanned_at;
  const currentVersionId = raw.currentVersionId ?? raw.current_version_id;
  const stateKey = raw.stateKey ?? raw.state_key;
  const purgeRequestedAt = raw.purgeRequestedAt ?? raw.purge_requested_at;
  const versionNumber = raw.versionNumber ?? raw.version_number ?? raw.currentVersionNumber ?? raw.current_version_number;
  const parsedVersionNumber = Number(versionNumber);
  const id = raw.id ?? raw.fileId ?? raw.file_id ?? '';
  const name = raw.name ?? raw.fileName ?? raw.file_name ?? '';
  const sizeBytes = raw.sizeBytes ?? raw.size_bytes ?? raw.size ?? '0';
  const workspaceId = raw.workspaceId ?? raw.workspace_id ?? '';
  const folderId = raw.folderId ?? raw.folder_id ?? '';
  const updatedAt = raw.updatedAt ?? raw.updated_at ?? raw.createdAt ?? raw.created_at ?? new Date().toISOString();
  const mimeType = raw.mimeType ?? raw.mime_type ?? raw.contentType ?? raw.content_type ?? 'application/octet-stream';
  const extension = raw.extension ?? raw.fileExtension ?? raw.file_extension ?? '';

  return {
    id: String(id),
    workspaceId: String(workspaceId ?? ''),
    folderId: String(folderId ?? ''),
    name: String(name ?? ''),
    extension: String(extension ?? ''),
    mimeType: String(mimeType ?? 'application/octet-stream'),
    sizeBytes: String(sizeBytes ?? '0'),
    currentVersionId: currentVersionId ? String(currentVersionId) : null,
    currentVersionNumber: Number.isFinite(parsedVersionNumber) ? parsedVersionNumber : null,
    versionNumber: Number.isFinite(parsedVersionNumber) ? parsedVersionNumber : null,
    updatedAt: String(updatedAt ?? new Date().toISOString()),
    lockedBy: raw.lockedBy ?? raw.locked_by ? String(raw.lockedBy ?? raw.locked_by) : null,
    stateKey: typeof stateKey === 'string' ? stateKey : null,
    state_key: typeof stateKey === 'string' ? stateKey : null,
    isDeleted: raw.isDeleted === true || raw.is_deleted === true,
    purgeRequestedAt: typeof purgeRequestedAt === 'string' ? purgeRequestedAt : null,
    purge_requested_at: typeof purgeRequestedAt === 'string' ? purgeRequestedAt : null,
    antivirusScanStatus: ['pending', 'scanning', 'clean', 'infected', 'error', 'deferred', 'skipped', 'unsupported', 'timeout'].includes(
      String(antivirusScanStatus),
    )
      ? (String(antivirusScanStatus) as FileItem['antivirusScanStatus'])
      : undefined,
    ocrMatch: raw.ocrMatch
      ? (typeof raw.ocrMatch === 'object' && raw.ocrMatch !== null
          ? { text: String((raw.ocrMatch as Record<string, unknown>).text ?? ''), context: String((raw.ocrMatch as Record<string, unknown>).context ?? ''), score: Number((raw.ocrMatch as Record<string, unknown>).score ?? 0) }
          : undefined)
      : undefined,
    antivirusScanResult: antivirusScanResult ? String(antivirusScanResult) : null,
    antivirusScanEngine: antivirusScanEngine ? String(antivirusScanEngine) : null,
    antivirusScannedAt: antivirusScannedAt ? String(antivirusScannedAt) : null,
  };
}

export function toFolder(raw: Record<string, unknown>): Folder {
  return {
    id: String(raw.id ?? raw.fileId ?? raw.file_id ?? ''),
    workspaceId: String(raw.workspaceId ?? raw.workspace_id ?? ''),
    parentId: raw.parentId ?? raw.parent_id ? String(raw.parentId ?? raw.parent_id) : null,
    name: String(raw.name ?? raw.fileName ?? raw.file_name ?? ''),
    path: String(raw.path ?? ''),
    isDeleted: raw.isDeleted === true || raw.is_deleted === true,
  };
}

export function asFileList(payload: unknown): Record<string, unknown>[] {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  if (typeof payload === 'object') {
    const raw = payload as Record<string, unknown>;
    if (Array.isArray(raw.items)) return raw.items as Record<string, unknown>[];
    if (Array.isArray(raw.hits)) return raw.hits as Record<string, unknown>[];
    if (Array.isArray(raw.data)) return raw.data as Record<string, unknown>[];
    if (Array.isArray(raw.files)) return raw.files as Record<string, unknown>[];
  }
  return [];
}

export function asFolderList(payload: unknown): Record<string, unknown>[] {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  if (typeof payload === 'object') {
    const raw = payload as Record<string, unknown>;
    if (Array.isArray(raw.items)) return raw.items as Record<string, unknown>[];
    if (Array.isArray(raw.data)) return raw.data as Record<string, unknown>[];
    if (Array.isArray(raw.folders)) return raw.folders as Record<string, unknown>[];
  }
  return [];
}

export function isEventNotification(notification: Notification): boolean {
  return !(
    notification.type.startsWith('security.') ||
    notification.type.includes('login') ||
    notification.type.includes('session')
  );
}
