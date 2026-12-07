import React from 'react';
import ReactDOM from 'react-dom/client';
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { DialogProvider, ToastProvider } from '../../src/components/AppFeedback';
import { FileManager } from '../../src/components/FileManager';
import { api } from '../../src/lib/api';
import type { FileItem, Folder, PreviewInfo, VersionComparisonResult } from '../../src/lib/types';
import '../../src/styles/app.css';

const workspaceId = 'workspace-compare-demo';
const now = '2026-05-25T04:00:00.000Z';

const files: FileItem[] = [
  {
    id: 'file-left',
    workspaceId,
    folderId: 'root',
    name: 'myfile-v1.txt',
    extension: 'txt',
    mimeType: 'text/plain',
    sizeBytes: '31',
    updatedAt: now,
    lockedBy: null,
    antivirusScanStatus: 'clean',
  },
  {
    id: 'file-pending',
    workspaceId,
    folderId: 'root',
    name: 'unsafe-upload.pdf',
    extension: 'pdf',
    mimeType: 'application/pdf',
    sizeBytes: '2048',
    updatedAt: now,
    lockedBy: null,
    antivirusScanStatus: 'pending',
    antivirusScanResult: 'Waiting for ClamAV scan.',
  },
  {
    id: 'file-right',
    workspaceId,
    folderId: 'root',
    name: 'myfile-v2.txt',
    extension: 'txt',
    mimeType: 'text/plain',
    sizeBytes: '43',
    updatedAt: now,
    lockedBy: null,
    antivirusScanStatus: 'clean',
  },
];

const additionalFiles: FileItem[] = [
  {
    id: 'file-image',
    workspaceId,
    folderId: 'root',
    name: 'site-photo.png',
    extension: 'png',
    mimeType: 'image/png',
    sizeBytes: '8192',
    updatedAt: now,
    lockedBy: null,
    antivirusScanStatus: 'clean',
  },
  {
    id: 'file-extra',
    workspaceId,
    folderId: 'root',
    name: 'closeout-notes.md',
    extension: 'md',
    mimeType: 'text/markdown',
    sizeBytes: '512',
    updatedAt: now,
    lockedBy: null,
    antivirusScanStatus: 'clean',
  },
];

const folders: Folder[] = [
  {
    id: 'folder-design',
    workspaceId,
    parentId: 'root',
    name: 'Design Reviews',
    path: '/Design Reviews',
  },
];

const comparison: VersionComparisonResult = {
  scope: 'file',
  workspaceId,
  comparison: {
    mode: 'text_line',
    label: 'Text line diff',
    compatible: true,
    leftKind: 'text',
    rightKind: 'text',
    reason: 'Both files are text-like, so line-level comparison and preview are available.',
    contentLimitBytes: 1024 * 1024,
  },
  left: {
    fileId: 'file-left',
    name: 'myfile-v1.txt',
    versionId: 'version-left',
    versionNumber: 1,
    sizeBytes: '31',
    mimeType: 'text/plain',
    checksum: 'left-checksum',
    extension: 'txt',
    extractedTextLength: 31,
  },
  right: {
    fileId: 'file-right',
    name: 'myfile-v2.txt',
    versionId: 'version-right',
    versionNumber: 2,
    sizeBytes: '43',
    mimeType: 'text/plain',
    checksum: 'right-checksum',
    extension: 'txt',
    extractedTextLength: 43,
  },
  diff: {
    nameChanged: true,
    sizeBytes: 12,
    mimeTypeChanged: false,
    checksumChanged: true,
    metadataChanged: true,
    extensionChanged: false,
    extractedTextLengthDelta: 12,
    contentRead: {
      leftBytes: 31,
      rightBytes: 43,
      limitBytes: 1024 * 1024,
    },
    text: {
      algorithm: 'lcs',
      leftLineCount: 3,
      rightLineCount: 4,
      unchangedLines: 2,
      addedLines: 2,
      removedLines: 1,
      changedLines: 1,
      truncated: false,
      sample: [
        { type: 'removed', lineNumber: 2, text: 'alpha before' },
        { type: 'added', lineNumber: 2, text: 'alpha after' },
        { type: 'added', lineNumber: 4, text: 'new approval note' },
      ],
    },
  },
};

function previewFor(fileId: string): PreviewInfo {
  const isLeft = fileId === 'file-left';
  const text = isLeft
    ? 'contract title\nalpha before\nshared footer'
    : 'contract title\nalpha after\nshared footer\nnew approval note';
  const source = files.find((file) => file.id === fileId) ?? files[0];

  return {
    fileId,
    fileName: source.name,
    mimeType: source.mimeType,
    extension: source.extension,
    sizeBytes: source.sizeBytes,
    workspaceId,
    antivirusScanStatus: 'clean',
    kind: 'text',
    previewStatus: 'supported',
    previewUrl: `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`,
    openUrl: `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`,
    downloadUrl: `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`,
    expiresInSeconds: 900,
    versionId: isLeft ? 'version-left' : 'version-right',
    permissions: {
      canEdit: false,
      canDownload: true,
    },
  };
}

function response<T>(config: InternalAxiosRequestConfig, data: T): AxiosResponse<T> {
  return {
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  };
}

const adapter: AxiosAdapter = async (config) => {
  const url = config.url ?? '';

  if (url === '/files/compare') {
    return response(config, comparison);
  }

  const previewMatch = url.match(/^\/files\/([^/]+)\/preview$/);
  if (previewMatch) {
    return response(config, previewFor(previewMatch[1]));
  }

  throw new Error(`Unhandled harness API request: ${url}`);
};

api.defaults.adapter = adapter;

function FileManagerHarness(): JSX.Element {
  const [visibleFiles, setVisibleFiles] = React.useState(files);
  const [loadingMoreFiles, setLoadingMoreFiles] = React.useState(false);

  const loadMoreFiles = () => {
    setLoadingMoreFiles(true);
    window.setTimeout(() => {
      setVisibleFiles([...files, ...additionalFiles]);
      setLoadingMoreFiles(false);
    }, 25);
  };

  return (
    <FileManager
      workspaceId={workspaceId}
      folders={folders}
      files={visibleFiles}
      currentFolderId="root"
      loading={false}
      loadingMoreFiles={loadingMoreFiles}
      error={null}
      searchQuery=""
      serverFileTotal={files.length + additionalFiles.length}
      canUpload={false}
      canCreateFolder={false}
      canEditFile={false}
      canShareFile
      canDeleteFile={false}
      onFolderNavigate={() => undefined}
      onLoadMoreFiles={loadMoreFiles}
      onRefresh={() => undefined}
    />
  );
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ToastProvider>
      <DialogProvider>
        <div className="h-screen bg-slate-100 p-4">
          <FileManagerHarness />
        </div>
      </DialogProvider>
    </ToastProvider>
  </React.StrictMode>,
);
