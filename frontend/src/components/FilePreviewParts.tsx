import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  AlertTriangleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  MaximizeIcon,
  MinimizeIcon,
  RefreshIcon,
  SearchIcon,
  ShareIcon,
  XIcon,
} from './icons';
import { FileTypeIcon } from './FileTypeIcon';
import { CadPreview } from './CadPreview';
import { ModelWorkspace } from '../features/model-workspace/ModelWorkspace';
import type { FileItem, PreviewInfo } from '../lib/types';
import { api } from '../lib/api';
import { formatBytes } from './FileManagerShared';
import { useI18n } from '../lib/i18n';

type OfficePreviewProcessing = {
  office?: {
    viewerMode?: string;
    canEdit?: boolean;
    openEditorUrl?: string | null;
  };
};

function getPreviewOpenUrl(preview: PreviewInfo): string {
  if (preview.kind === 'office') {
    return preview.previewUrl;
  }
  return preview.openUrl || preview.previewUrl;
}

export function PreviewDialog({
  preview,
  sourceFile,
  onRetry,
  onPreviewUpdate,
  onClose,
  onShare,
  onOpenVersions,
}: {
  preview: PreviewInfo;
  sourceFile?: FileItem | null;
  onRetry?: () => Promise<void>;
  onPreviewUpdate?: (preview: PreviewInfo) => void;
  onClose: () => void;
  onShare?: () => void;
  onOpenVersions?: () => void;
}): JSX.Element {
  const { t, locale } = useI18n();
  const isModelPreview = preview.kind === 'model';
  const [mediaError, setMediaError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [openingInApp, setOpeningInApp] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const workspaceRef = useRef<HTMLElement | null>(null);
  const openUrl = getPreviewOpenUrl(preview);
  const downloadUrl = preview.downloadUrl || openUrl;
  const unsupported = preview.kind === 'unsupported' || preview.previewStatus === 'unsupported';
  useEffect(() => {
    setMediaError(false);
  }, [preview.previewUrl, preview.fileId, preview.versionId]);

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(document.fullscreenElement === workspaceRef.current);
    document.addEventListener('fullscreenchange', updateFullscreen);
    return () => document.removeEventListener('fullscreenchange', updateFullscreen);
  }, []);

  useEffect(() => {
    workspaceRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.fullscreenElement) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement === workspaceRef.current) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    void workspaceRef.current?.requestFullscreen?.().catch(() => undefined);
  };

  const retryPreview = async (): Promise<void> => {
    if (!onRetry || retrying) return;
    setRetrying(true);
    try {
      await onRetry();
      setMediaError(false);
    } finally {
      setRetrying(false);
    }
  };
  const openModelInApplication = async (): Promise<void> => {
    if (!isModelPreview || !onPreviewUpdate || !preview.workspaceId || openingInApp) return;
    setOpeningInApp(true);
    try {
      const res = await api.get(`/files/${preview.fileId}/preview`, {
        params: { workspaceId: preview.workspaceId, versionId: preview.versionId },
      });
      onPreviewUpdate((res.data?.data ?? res.data) as PreviewInfo);
      setMediaError(false);
    } catch {
      setMediaError(true);
    } finally {
      setOpeningInApp(false);
    }
  };

  return (
    <section ref={workspaceRef} tabIndex={-1} className="fixed inset-0 z-50 flex h-screen w-screen flex-col overflow-hidden bg-white" style={{ height: '100dvh', width: '100vw' }} aria-labelledby="file-workspace-title">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-2 sm:gap-3 sm:px-4">
        <button type="button" onClick={onClose} className="dms-focus flex h-9 shrink-0 items-center gap-1 rounded-md px-2 text-sm font-semibold text-slate-700 hover:bg-slate-100" aria-label={t(locale, 'common.back')}>
          <ChevronLeftIcon size={17} /><span className="hidden sm:inline">{t(locale, 'common.back')}</span>
        </button>
        <FileTypeIcon extension={preview.extension} mimeType={preview.mimeType} size={17} />
        <div className="min-w-0 flex-1">
          <h1 id="file-workspace-title" className="truncate text-sm font-semibold text-slate-900">{preview.fileName}</h1>
          <p className="hidden truncate text-[10px] text-slate-500 sm:block">{unsupported ? t(locale, 'viewer.unsupported') : preview.kind.toUpperCase()} · {formatBytes(preview.sizeBytes)}{preview.kind === 'office' ? (preview.permissions?.canEdit && ((preview.processing as OfficePreviewProcessing | undefined)?.office?.openEditorUrl) ? ` · ${t(locale, 'viewer.editMode')}` : ` · ${t(locale, 'viewer.viewOnly')}`) : ''}</p>
        </div>
        {onShare && <button type="button" onClick={onShare} className="dms-button-secondary h-8 px-2 text-xs sm:px-3"><ShareIcon size={14} /><span className="hidden md:inline">{t(locale, 'viewer.share')}</span></button>}
        {onOpenVersions && <button type="button" onClick={onOpenVersions} className="dms-button-secondary h-8 px-2 text-xs sm:px-3"><RefreshIcon size={13} /><span className="hidden md:inline">{t(locale, 'viewer.versionHistory')}</span></button>}
        {isModelPreview ? (
          <button type="button" onClick={openModelInApplication} disabled={openingInApp || !onPreviewUpdate} className="dms-button-secondary h-8 px-2 text-xs sm:px-3">
            {openingInApp ? t(locale, 'viewer.opening') : t(locale, 'viewer.app')}
          </button>
        ) : (
          <a href={openUrl} target="_blank" rel="noreferrer" className="dms-button-secondary h-8 px-2 text-xs sm:px-3"><span className="hidden md:inline">{t(locale, 'viewer.openInNewTab')}</span><span className="md:hidden">{t(locale, 'viewer.open')}</span></a>
        )}
        {preview.permissions?.canDownload !== false && <a href={downloadUrl} target="_blank" rel="noreferrer" className="dms-button-secondary h-8 w-8 justify-center px-0" aria-label={t(locale, 'viewer.download')}><DownloadIcon size={14} /></a>}
        <button type="button" onClick={toggleFullscreen} className="dms-button-secondary hidden h-8 w-8 justify-center px-0 sm:flex" aria-label={fullscreen ? t(locale, 'viewer.exitFullScreen') : t(locale, 'viewer.fullScreen')} title={fullscreen ? t(locale, 'viewer.exitFullScreen') : t(locale, 'viewer.fullScreen')}>
          {fullscreen ? <MinimizeIcon size={14} /> : <MaximizeIcon size={14} />}
        </button>
        <button type="button" onClick={onClose} aria-label={t(locale, 'viewer.close')} title={t(locale, 'viewer.close')} className="dms-icon-button h-8 w-8 shrink-0"><XIcon size={15} /></button>
      </header>
      <div className={clsx('flex min-h-0 flex-1 items-center justify-center overflow-hidden', isModelPreview ? 'bg-slate-950' : 'bg-slate-100')} role="region" aria-label="File viewer">
        {unsupported && <UnsupportedPreview preview={preview} />}
        {!unsupported && mediaError && (
          <PreviewFallback
            preview={preview}
            message={t(locale, 'viewer.unsupportedDesc')}
            onRetry={retryPreview}
            retrying={retrying}
          />
        )}
        {!unsupported && !mediaError && preview.kind === 'image' && (
          <img src={preview.previewUrl} alt={preview.fileName} className="max-h-full max-w-full object-contain" onError={() => setMediaError(true)} />
        )}
        {!unsupported && !mediaError && preview.kind === 'video' && (
          <video src={preview.previewUrl} controls preload="metadata" playsInline poster={preview.thumbnailUrl} className="h-full max-h-full w-full bg-black" onError={() => setMediaError(true)} onStalled={() => setMediaError(true)} />
        )}
        {!unsupported && !mediaError && preview.kind === 'audio' && <div className="w-full max-w-2xl px-6"><audio src={preview.previewUrl} controls className="w-full" onError={() => setMediaError(true)} /></div>}
        {!unsupported && preview.kind === 'pdf' && <PdfPreview preview={preview} onRetry={retryPreview} retrying={retrying} />}
        {!unsupported && preview.kind === 'text' && <TextPreview preview={preview} onRetry={retryPreview} retrying={retrying} />}
        {!unsupported && preview.kind === 'office' && <OfficePreview preview={preview} onRetry={retryPreview} retrying={retrying} />}
        {!unsupported && preview.kind === 'archive' && <ArchivePreview preview={preview} />}
        {!unsupported && preview.kind === 'cad' && <CadPreview preview={preview} onRetry={retryPreview} retrying={retrying} />}
        {!unsupported && isModelPreview && <ModelWorkspace preview={preview} sourceFile={sourceFile} onRetry={retryPreview} retrying={retrying} onPreviewUpdate={onPreviewUpdate} />}
      </div>
    </section>
  );
}

function UnsupportedPreview({ preview }: { preview: PreviewInfo }): JSX.Element {
  const { t, locale } = useI18n();
  return (
    <PreviewFallback
      preview={preview}
      message={preview.previewUnsupportedReason || t(locale, 'viewer.unsupportedDesc')}
    />
  );
}

export function PreviewFallback({
  preview,
  message,
  onRetry,
  retrying = false,
}: {
  preview: PreviewInfo;
  message: string;
  onRetry?: () => Promise<void>;
  retrying?: boolean;
}): JSX.Element {
  const { t, locale } = useI18n();
  const openUrl = getPreviewOpenUrl(preview);
  const downloadUrl = preview.downloadUrl || openUrl;
  const isModelPreview = preview.kind === 'model';
  return (
    <div className="flex h-full w-full items-center justify-center bg-white p-6">
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-slate-50 p-5 text-center">
        <AlertTriangleIcon size={24} className="mx-auto text-amber-600" />
        <h3 className="mt-3 text-sm font-semibold text-slate-900">
          {t(locale, 'viewer.unsupported')}
        </h3>
        <p className="mt-2 text-sm leading-6 text-slate-600">{message}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {!isModelPreview && (
            <a href={openUrl} target="_blank" rel="noreferrer" className="dms-button-primary h-9">
              {t(locale, 'viewer.openInNewTab')}
            </a>
          )}
          {preview.permissions?.canDownload !== false && (
            <a
              href={downloadUrl}
              target="_blank"
              rel="noreferrer"
              className="dms-button-secondary h-9"
            >
              {t(locale, 'viewer.download')}
            </a>
          )}
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={retrying}
              className="dms-button-secondary h-9"
            >
              {retrying ? t(locale, 'common.retrying') : t(locale, 'common.retry')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function FramePreview({
  preview,
  title,
  sandbox,
  onRetry,
  retrying,
}: {
  preview: PreviewInfo;
  title: string;
  sandbox?: string;
  onRetry?: () => Promise<void>;
  retrying?: boolean;
}): JSX.Element {
  const { t, locale } = useI18n();
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    const timer = window.setTimeout(() => setFailed(true), 15000);
    return () => window.clearTimeout(timer);
  }, [preview.previewUrl]);

  if (failed && !loaded) {
    return (
      <PreviewFallback
        preview={preview}
        message={t(locale, 'viewer.unsupportedDesc')}
        onRetry={onRetry}
        retrying={retrying}
      />
    );
  }

  return (
    <div className="relative h-full w-full bg-white">
      {!loaded && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-white text-sm text-slate-500">
          {t(locale, 'common.loading')}
        </div>
      )}
      <iframe
        title={title}
        src={preview.previewUrl}
        className="h-full w-full border-0 bg-white"
        sandbox={sandbox}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
    </div>
  );
}

export function PdfPreview({
  preview,
  onRetry,
  retrying,
  compact = false,
}: {
  preview: PreviewInfo;
  onRetry?: () => Promise<void>;
  retrying?: boolean;
  compact?: boolean;
}): JSX.Element {
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [search, setSearch] = useState('');
  const frameUrl = useMemo(() => {
    const hash = new URLSearchParams();
    hash.set('page', String(Math.max(1, page)));
    hash.set('zoom', String(zoom));
    if (search.trim()) hash.set('search', search.trim());
    return `${preview.previewUrl}#${hash.toString()}`;
  }, [page, preview.previewUrl, search, zoom]);

  return (
    <div className="flex h-full w-full flex-col bg-white">
      <div
        className={clsx(
          'flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2',
          compact && 'gap-1 px-2 py-1',
        )}
      >
        <button
          type="button"
          className="dms-icon-button h-8 w-8"
          onClick={() => setPage((value) => Math.max(1, value - 1))}
          aria-label="Previous PDF page"
        >
          <ChevronLeftIcon size={14} />
        </button>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          Page
          <input
            value={page}
            onChange={(event) => setPage(Math.max(1, Number(event.currentTarget.value) || 1))}
            className="dms-focus h-8 w-16 rounded-md border border-slate-200 bg-white px-2 text-sm"
            inputMode="numeric"
          />
        </label>
        <button
          type="button"
          className="dms-icon-button h-8 w-8"
          onClick={() => setPage((value) => value + 1)}
          aria-label="Next PDF page"
        >
          <ChevronRightIcon size={14} />
        </button>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          Zoom
          <select
            value={zoom}
            onChange={(event) => setZoom(Number(event.currentTarget.value))}
            className="dms-focus h-8 rounded-md border border-slate-200 bg-white px-2 text-sm"
          >
            <option value={75}>75%</option>
            <option value={100}>100%</option>
            <option value={125}>125%</option>
            <option value={150}>150%</option>
          </select>
        </label>
        {!compact && (
          <label className="ml-auto flex min-w-[220px] items-center gap-2 rounded-md border border-slate-200 bg-white px-2">
            <SearchIcon size={14} className="text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
              className="h-8 min-w-0 flex-1 text-sm outline-none"
              placeholder="Search PDF text"
              aria-label="Search PDF text"
            />
          </label>
        )}
        {!compact && preview.thumbnailUrl && (
          <a
            href={preview.thumbnailUrl}
            target="_blank"
            rel="noreferrer"
            className="dms-button-secondary h-8 px-3 text-xs"
          >
            Thumbnail
          </a>
        )}
      </div>
      <div className="min-h-0 flex-1">
        <FramePreview
          preview={{ ...preview, previewUrl: frameUrl }}
          title={preview.fileName}
          onRetry={onRetry}
          retrying={retrying}
        />
      </div>
    </div>
  );
}

export function TextPreview({
  preview,
  onRetry,
  retrying,
}: {
  preview: PreviewInfo;
  onRetry?: () => Promise<void>;
  retrying?: boolean;
}): JSX.Element {
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [lineNumber, setLineNumber] = useState('1');
  const [wrap, setWrap] = useState(true);

  useEffect(() => {
    let disposed = false;
    setLoading(true);
    setFailed(false);
    fetch(preview.previewUrl)
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      })
      .then((text) => {
        if (!disposed) setContent(text);
      })
      .catch(() => {
        if (!disposed) setFailed(true);
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, [preview.previewUrl]);

  const lines = useMemo(() => content.split(/\r?\n/), [content]);
  const activeLine = Math.min(Math.max(1, Number(lineNumber) || 1), Math.max(1, lines.length));
  const query = search.trim().toLowerCase();
  const matchingLines = useMemo(
    () =>
      query
        ? lines
            .map((line, index) => (line.toLowerCase().includes(query) ? index + 1 : null))
            .filter((item): item is number => Boolean(item))
        : [],
    [lines, query],
  );

  if (failed) {
    return (
      <FramePreview
        preview={preview}
        title={preview.fileName}
        onRetry={onRetry}
        retrying={retrying}
      />
    );
  }

  return (
    <div className="flex h-full w-full flex-col bg-white">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          Line
          <input
            value={lineNumber}
            onChange={(event) => setLineNumber(event.currentTarget.value.replace(/[^0-9]/g, ''))}
            className="dms-focus h-8 w-20 rounded-md border border-slate-200 bg-white px-2 text-sm"
            inputMode="numeric"
          />
        </label>
        <button
          type="button"
          className="dms-button-secondary h-8 px-3 text-xs"
          onClick={() => setWrap((value) => !value)}
        >
          {wrap ? 'Wrap on' : 'Wrap off'}
        </button>
        <label className="ml-auto flex min-w-[240px] items-center gap-2 rounded-md border border-slate-200 bg-white px-2">
          <SearchIcon size={14} className="text-slate-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            className="h-8 min-w-0 flex-1 text-sm outline-none"
            placeholder="Search text or code"
            aria-label="Search text or code"
          />
        </label>
        <span className="text-xs font-medium text-slate-500">
          {query ? `${matchingLines.length} matches` : `${lines.length} lines`}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-slate-950 text-slate-100">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            Loading text...
          </div>
        ) : (
          <pre
            className={clsx(
              'min-h-full p-4 text-xs leading-5',
              wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre',
            )}
          >
            {lines.map((line, index) => {
              const currentLine = index + 1;
              const isActive = currentLine === activeLine;
              const isMatch = Boolean(query && line.toLowerCase().includes(query));
              return (
                <div
                  key={`${currentLine}-${line.slice(0, 12)}`}
                  className={clsx(
                    'grid grid-cols-[64px_1fr] gap-3 rounded px-2',
                    isActive && 'bg-sky-900/60',
                    isMatch && !isActive && 'bg-amber-900/40',
                  )}
                >
                  <span className="select-none text-right text-slate-500">{currentLine}</span>
                  <code>{line || ' '}</code>
                </div>
              );
            })}
          </pre>
        )}
      </div>
    </div>
  );
}

function OfficePreview({
  preview,
  onRetry,
  retrying,
}: {
  preview: PreviewInfo;
  onRetry?: () => Promise<void>;
  retrying?: boolean;
}): JSX.Element {
  const { t, locale } = useI18n();
  const office = (preview.processing as OfficePreviewProcessing | undefined)?.office;
  const openEditorUrl = typeof office?.openEditorUrl === 'string' ? office.openEditorUrl : null;
  const canEdit = office?.canEdit === true || preview.permissions?.canEdit === true;

  const editorPreview = openEditorUrl
    ? { ...preview, previewUrl: openEditorUrl }
    : preview;

  return (
    <div className="flex h-full w-full flex-col bg-white">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-slate-200 bg-slate-50 px-3">
        <p className="truncate text-xs font-medium text-slate-600">{canEdit && openEditorUrl ? t(locale, 'viewer.editMode') : t(locale, 'viewer.viewOnly')}</p>
        <span className="ml-auto rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600">WOPI</span>
      </div>
      <div className="relative min-h-0 flex-1">
        <FramePreview
          preview={editorPreview}
          title={preview.fileName}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
          onRetry={onRetry}
          retrying={retrying}
        />
      </div>
    </div>
  );
}

export function ArchivePreview({ preview }: { preview: PreviewInfo }): JSX.Element {
  const processing = preview.processing as
    | {
        archive?: {
          status?: string;
          entries?: Array<{ name: string; compressedSize?: number; uncompressedSize?: number }>;
        };
      }
    | undefined;
  const entries = processing?.archive?.entries ?? [];

  return (
    <div className="h-full w-full overflow-auto bg-white p-4">
      <div className="mx-auto max-w-4xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">Archive contents</p>
            <p className="text-xs text-slate-500">
              {processing?.archive?.status ?? 'processing'} - {entries.length} entries indexed
            </p>
          </div>
          {preview.thumbnailUrl && (
            <img
              src={preview.thumbnailUrl}
              alt=""
              className="h-14 w-24 rounded border border-slate-200 object-cover"
            />
          )}
        </div>
        {entries.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            Archive index is not ready or this archive format is not supported yet.
          </p>
        ) : (
          <div className="mt-4 overflow-hidden rounded-lg border border-slate-200">
            {entries.slice(0, 200).map((entry) => (
              <div
                key={entry.name}
                className="grid grid-cols-[1fr_auto] gap-3 border-b border-slate-100 px-3 py-2 text-sm last:border-b-0"
              >
                <span className="truncate font-medium text-slate-700">{entry.name}</span>
                <span className="text-xs tabular-nums text-slate-500">
                  {formatBytes(entry.uncompressedSize ?? 0)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
