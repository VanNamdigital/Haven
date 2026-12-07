import { t, useI18n } from '../lib/i18n';
import { cdeValueLabel } from '../lib/cdeLabels';
import React, { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { DownloadIcon, EyeIcon, FileTextIcon, GridIcon, RefreshIcon, XIcon } from './icons';
import { FileTypeIcon } from './FileTypeIcon';
import { CadPreview } from './CadPreview';
import type { FileItem, FileVersion, PreviewInfo, VersionComparisonResult } from '../lib/types';
import { api } from '../lib/api';
import { canSubmitVersionForApproval, formatBytes } from './FileManagerShared';
import { ArchivePreview, FramePreview, PdfPreview, PreviewFallback, TextPreview } from './FilePreviewParts';
import { GeometryDiffView } from './GeometryDiffView';

export function VersionsDialog({
  file,
  workspaceId,
  versions,
  loading,
  onClose,
  onPreview,
  onStartWorkflow,
  canStartWorkflow = true,
  canRollback = true,
  onCompare,
  comparing,
  onRollback,
}: {
  file: FileItem;
  workspaceId: string;
  versions: FileVersion[];
  loading: boolean;
  onClose: () => void;
  onPreview: (versionId: string) => void;
  onStartWorkflow: (versionId: string) => Promise<void>;
  /** Capability/profile and workspace permission have already been resolved by FileManager. */
  canStartWorkflow?: boolean;
  /** Version rollback mutates Drive Core and requires files to be ACTIVE. */
  canRollback?: boolean;
  onCompare: (leftVersionId: string, rightVersionId: string) => Promise<void>;
  comparing: boolean;
  onRollback: (versionId: string) => Promise<void>;
}): JSX.Element {
  const { locale } = useI18n();
  const [selectedVersionIds, setSelectedVersionIds] = useState<string[]>([]);

  useEffect(() => {
    setSelectedVersionIds((current) =>
      current.filter((id) =>
        versions.some((version) => version.id === id && version.comparisonEligible !== false),
      ),
    );
  }, [versions]);

  const toggleSelectedVersion = (versionId: string, checked: boolean) => {
    setSelectedVersionIds((current) => {
      if (!checked) return current.filter((id) => id !== versionId);
      if (current.includes(versionId)) return current;
      return [...current, versionId].slice(-2);
    });
  };

  const runCompare = () => {
    if (selectedVersionIds.length !== 2) return;
    const selected = versions
      .filter((version) => selectedVersionIds.includes(version.id))
      .sort((a, b) => a.versionNumber - b.versionNumber);
    if (selected.length !== 2) return;
    onCompare(selected[0].id, selected[1].id).catch(() => undefined);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4">
      <section className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
        <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3">
          <RefreshIcon size={16} className="text-slate-500" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-800">{t(locale, 'cde.versions0', file.name)}</p>
            <p className="text-xs text-slate-500">{workspaceId}</p>
          </div>
          <button
            type="button"
            onClick={runCompare}
            disabled={selectedVersionIds.length !== 2 || comparing}
            className={clsx(
              'dms-button-secondary',
              (selectedVersionIds.length !== 2 || comparing) && 'cursor-not-allowed opacity-50',
            )}
          >
            <FileTextIcon size={14} />
            {t(locale, comparing ? 'cde.comparing' : 'cde.compare')}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(locale, 'cde.closeVersions')}
            className="dms-icon-button"
          >
            <XIcon size={15} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-auto">
          {loading && <p className="px-4 py-6 text-sm text-slate-500">{t(locale, 'cde.loadingVersions')}</p>}
          {!loading && versions.length === 0 && (
            <p className="px-4 py-6 text-sm text-slate-500">{t(locale, 'cde.noVersionsFound')}</p>
          )}
          {!loading && versions.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {versions.map((version) => {
                const available =
                  version.availability === 'available' && version.comparisonEligible !== false;
                const workflowSubmittable = canSubmitVersionForApproval(version);
                const selected = selectedVersionIds.includes(version.id);
                return (
                  <li
                    key={version.id}
                    className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center"
                  >
                    <label
                      className={clsx(
                        'flex items-center gap-2 text-xs font-medium text-slate-500',
                        !available && 'cursor-not-allowed opacity-60',
                      )}
                      title={version.availabilityReason ?? t(locale, 'cde.selectVersionForComparison')}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={!available}
                        onChange={(event) =>
                          toggleSelectedVersion(version.id, event.target.checked)
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="sr-only">{t(locale, 'cde.selectVersion0', version.versionNumber)}</span>
                    </label>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-sm font-semibold text-slate-700">
                      v{version.versionNumber}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-800">
                        <span>
                          {version.isCurrent
                            ? t(locale, 'cde.currentVersion')
                            : t(locale, 'cde.version0', version.versionNumber)}
                        </span>
                        {version.availability && version.availability !== 'available' && (
                          <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
                            {cdeValueLabel(locale, version.availability)}
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {formatBytes(version.sizeBytes)} - {cdeValueLabel(locale, version.status ?? 'draft')} -{' '}
                        {new Date(version.createdAt).toLocaleString(locale)}
                        {version.comment ? ` - ${version.comment}` : ''}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] font-medium text-slate-500">
                        <span className="rounded bg-slate-50 px-1.5 py-0.5 ring-1 ring-slate-200">
                          {t(locale, 'cde.version0', version.versionNumber)}
                        </span>
                        <span className="rounded bg-slate-50 px-1.5 py-0.5 ring-1 ring-slate-200">
                          {cdeValueLabel(locale, version.storageState ?? 'final')}
                        </span>
                        {version.checksum && (
                          <span className="rounded bg-slate-50 px-1.5 py-0.5 ring-1 ring-slate-200">
                            {t(locale, 'cde.checksum0', version.checksum.slice(0, 10))}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                      <button
                        type="button"
                        onClick={() => onPreview(version.id)}
                        disabled={!available}
                        className={clsx(
                          'rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50',
                          !available && 'cursor-not-allowed opacity-50 hover:bg-white',
                        )}
                      >
                        {t(locale, 'files.preview')}
                      </button>
                      {canStartWorkflow && (
                        <button
                          type="button"
                          onClick={() => onStartWorkflow(version.id)}
                          disabled={!available || !workflowSubmittable}
                          className={clsx(
                            'rounded-lg border border-emerald-200 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50',
                            (!available || !workflowSubmittable) &&
                              'cursor-not-allowed opacity-50 hover:bg-white',
                          )}
                        >
                          {t(locale, 'cde.submitForApproval')}
                        </button>
                      )}
                      {!version.isCurrent && canRollback && (
                        <button
                          type="button"
                          onClick={() => onRollback(version.id)}
                          disabled={!available}
                          className={clsx(
                            'rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700',
                            !available && 'cursor-not-allowed opacity-50 hover:bg-blue-600',
                          )}
                        >
                          {t(locale, 'cde.rollBack')}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function formatDeltaBytes(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '0 B';
  return `${value > 0 ? '+' : '-'}${formatBytes(Math.abs(value))}`;
}

type VersionCompareSide = VersionComparisonResult['left'];

type ComparePreviewState = {
  loading: boolean;
  preview?: PreviewInfo;
  error?: string;
};

type TextDiffSummary = NonNullable<VersionComparisonResult['diff']['text']>;

function getCompareSideName(side: VersionCompareSide): string {
  return side.fileName ?? side.name ?? `Version ${side.versionNumber}`;
}

function isPdfPreview(preview?: PreviewInfo): boolean {
  if (!preview) return false;
  return preview.kind === 'pdf' || preview.extension.toLowerCase() === 'pdf';
}

function CompareVisualPreview({
  result,
  leftState,
  rightState,
  expanded = false,
}: {
  result: VersionComparisonResult;
  leftState: ComparePreviewState;
  rightState: ComparePreviewState;
  expanded?: boolean;
}): JSX.Element {
  const pdfMode =
    result.comparison.leftKind === 'pdf' ||
    result.comparison.rightKind === 'pdf' ||
    isPdfPreview(leftState.preview) ||
    isPdfPreview(rightState.preview);

  return (
    <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <EyeIcon size={15} className="text-slate-500" />
        <p className="text-sm font-semibold text-slate-800">
          {pdfMode ? 'PDF side-by-side preview' : 'Visual preview'}
        </p>
        <p className="text-xs text-slate-500">
          v{result.left.versionNumber} vs v{result.right.versionNumber}
        </p>
      </div>
      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <ComparePreviewPane
          label="Left"
          side={result.left}
          state={leftState}
          pdfMode={pdfMode}
          expanded={expanded}
        />
        <ComparePreviewPane
          label="Right"
          side={result.right}
          state={rightState}
          pdfMode={pdfMode}
          expanded={expanded}
        />
      </div>
    </div>
  );
}

function ComparePreviewPane({
  label,
  side,
  state,
  pdfMode = false,
  expanded = false,
}: {
  label: string;
  side: VersionCompareSide;
  state: ComparePreviewState;
  pdfMode?: boolean;
  expanded?: boolean;
}): JSX.Element {
  const name = getCompareSideName(side);
  const openUrl = state.preview?.openUrl || state.preview?.previewUrl;
  const downloadUrl = state.preview?.downloadUrl || openUrl;

  return (
    <section className="min-w-0 overflow-hidden rounded-md border border-slate-200 bg-white">
      <header className="flex min-h-[58px] items-center gap-2 border-b border-slate-100 px-3 py-2">
        {state.preview ? (
          <FileTypeIcon
            extension={state.preview.extension}
            mimeType={state.preview.mimeType}
            size={18}
          />
        ) : (
          <FileTextIcon size={18} className="text-slate-500" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-800">{name}</p>
          <p className="truncate text-xs text-slate-500">
            {label} - v{side.versionNumber} - {formatBytes(side.sizeBytes)}
          </p>
        </div>
        {openUrl && (
          <a
            href={openUrl}
            target="_blank"
            rel="noreferrer"
            className="dms-icon-button h-8 w-8"
            aria-label={`Open ${label} preview`}
            title="Open preview"
          >
            <EyeIcon size={14} />
          </a>
        )}
        {downloadUrl && state.preview?.permissions?.canDownload !== false && (
          <a
            href={downloadUrl}
            target="_blank"
            rel="noreferrer"
            className="dms-icon-button h-8 w-8"
            aria-label={`Download ${label} version`}
            title="Download version"
          >
            <DownloadIcon size={14} />
          </a>
        )}
      </header>
      <div
        className={clsx(
          'bg-white',
          pdfMode
            ? expanded
              ? 'h-[calc(100vh-260px)] min-h-[520px]'
              : 'h-[62vh] max-h-[720px] min-h-[480px]'
            : expanded
              ? 'h-[calc(100vh-300px)] min-h-[420px]'
              : 'h-[360px] min-h-[280px]',
        )}
      >
        {state.loading && (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            Loading preview...
          </div>
        )}
        {!state.loading && state.error && (
          <div className="flex h-full items-center justify-center p-4">
            <div className="max-w-sm rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {state.error}
            </div>
          </div>
        )}
        {!state.loading && state.preview && (
          <ComparePreviewContent preview={state.preview} compactPdf={pdfMode} />
        )}
      </div>
    </section>
  );
}

function ComparePreviewContent({
  preview,
  compactPdf = false,
}: {
  preview: PreviewInfo;
  compactPdf?: boolean;
}): JSX.Element {
  const unsupported = preview.kind === 'unsupported' || preview.previewStatus === 'unsupported';
  if (unsupported) {
    return (
      <PreviewFallback
        preview={preview}
        message={
          preview.previewUnsupportedReason || 'Inline preview is not available for this file.'
        }
      />
    );
  }

  if (preview.kind === 'image') {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50 p-2">
        <img
          src={preview.previewUrl}
          alt={preview.fileName}
          className="max-h-full max-w-full object-contain"
        />
      </div>
    );
  }

  if (preview.kind === 'pdf') {
    return <PdfPreview preview={preview} compact={compactPdf} />;
  }

  if (preview.kind === 'video') {
    return (
      <video
        src={preview.previewUrl}
        controls
        poster={preview.thumbnailUrl}
        className="h-full w-full bg-black object-contain"
      />
    );
  }

  if (preview.kind === 'audio') {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50 p-4">
        <audio controls className="w-full max-w-md">
          <source src={preview.previewUrl} type={preview.mimeType} />
        </audio>
      </div>
    );
  }

  if (preview.kind === 'text') {
    return <TextPreview preview={preview} />;
  }

  if (preview.kind === 'archive') {
    return <ArchivePreview preview={preview} />;
  }

  if (preview.kind === 'cad') {
    return <CadPreview preview={preview} />;
  }

  if (preview.kind === 'model') {
    return (
      <PreviewFallback
        preview={preview}
        message="Open the full preview viewer to inspect this 3D model version."
      />
    );
  }

  return (
    <FramePreview
      preview={preview}
      title={preview.fileName}
      sandbox={
        preview.kind === 'office'
          ? 'allow-scripts allow-same-origin allow-forms allow-popups allow-downloads'
          : undefined
      }
    />
  );
}

function TextDiffOverview({ text }: { text: TextDiffSummary }): JSX.Element {
  const maxLine = Math.max(text.leftLineCount, text.rightLineCount, 1);
  const markers = text.sample.slice(0, 48);

  return (
    <div className="rounded border border-slate-200 bg-white p-3">
      <div className="flex items-start gap-3">
        <div className="relative h-32 w-4 shrink-0 rounded bg-slate-100">
          {markers.map((line, index) => (
            <span
              key={`${line.type}-${line.lineNumber}-${index}`}
              className={clsx(
                'absolute left-0 h-1.5 w-4 rounded',
                line.type === 'added' ? 'bg-emerald-500' : 'bg-red-500',
              )}
              style={{ top: `${Math.min(96, Math.max(0, (line.lineNumber / maxLine) * 100))}%` }}
              title={`${line.type} line ${line.lineNumber}`}
            />
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-800">Change positions</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Marker height maps to the source line number so reviewers can jump to dense change areas
            quickly.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <VersionCompareMetric
              label="Added"
              value={String(text.addedLines)}
              tone={text.addedLines ? 'changed' : 'same'}
            />
            <VersionCompareMetric
              label="Removed"
              value={String(text.removedLines)}
              tone={text.removedLines ? 'changed' : 'same'}
            />
            <VersionCompareMetric
              label="Changed"
              value={String(text.changedLines)}
              tone={text.changedLines ? 'changed' : 'same'}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function TextDiffRows({ text }: { text: TextDiffSummary }): JSX.Element {
  if (text.sample.length === 0) {
    return <p className="px-3 py-4 text-sm text-slate-500">No line changes detected.</p>;
  }

  return (
    <ul className="max-h-80 divide-y divide-slate-100 overflow-auto text-xs">
      {text.sample.map((line, index) => (
        <li key={`${line.type}-${line.lineNumber}-${index}`} className="grid gap-0 md:grid-cols-2">
          <div
            className={clsx(
              'grid grid-cols-[4rem_1fr] gap-3 px-3 py-2',
              line.type === 'removed' ? 'bg-red-50 text-red-800' : 'bg-slate-50 text-slate-400',
            )}
          >
            <span className="font-mono">
              {line.type === 'removed' ? `-${line.lineNumber}` : ''}
            </span>
            <span className="min-w-0 break-words font-mono">
              {line.type === 'removed' ? line.text || ' ' : ''}
            </span>
          </div>
          <div
            className={clsx(
              'grid grid-cols-[4rem_1fr] gap-3 border-t border-slate-100 px-3 py-2 md:border-l md:border-t-0',
              line.type === 'added'
                ? 'bg-emerald-50 text-emerald-800'
                : 'bg-slate-50 text-slate-400',
            )}
          >
            <span className="font-mono">{line.type === 'added' ? `+${line.lineNumber}` : ''}</span>
            <span className="min-w-0 break-words font-mono">
              {line.type === 'added' ? line.text || ' ' : ''}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function VersionCompareMetric({
  label,
  value,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  tone?: 'neutral' | 'changed' | 'same';
}): JSX.Element {
  return (
    <div className="min-w-0 rounded border border-slate-200 bg-slate-50 px-3 py-2">
      <p className="text-[11px] font-medium uppercase text-slate-500">{label}</p>
      <p
        className={clsx(
          'mt-1 truncate text-sm font-semibold',
          tone === 'changed'
            ? 'text-amber-700'
            : tone === 'same'
              ? 'text-emerald-700'
              : 'text-slate-800',
        )}
      >
        {value}
      </p>
    </div>
  );
}

export function VersionCompareDialog({
  result: initialResult,
  onClose,
}: {
  result: VersionComparisonResult;
  onClose: () => void;
}): JSX.Element {
  const [result, setResult] = useState(initialResult);
  const [comparisonError, setComparisonError] = useState('');
  useEffect(() => { setResult(initialResult); setComparisonError(''); }, [initialResult]);
  useEffect(() => {
    if (result.diff.processing?.status !== 'PENDING' || comparisonError) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const route = result.scope === 'version' ? `/files/${result.left.fileId}/versions/compare` : '/files/compare';
        const params = result.scope === 'version' ? { workspaceId: result.workspaceId, leftVersionId: result.left.versionId, rightVersionId: result.right.versionId } : { workspaceId: result.workspaceId, leftFileId: result.left.fileId, rightFileId: result.right.fileId };
        const response = await api.get(route, { params });
        if (!cancelled) setResult(response.data as VersionComparisonResult);
      } catch (err) { if (!cancelled) setComparisonError(err instanceof Error ? err.message : 'Comparison request failed.'); }
    }, result.diff.processing.retryAfterMs ?? 2000);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [result, comparisonError]);
  const text = result.diff.text;
  const archive = result.diff.archive;
  const checksumLabel =
    result.diff.checksumChanged === null
      ? 'Not provided'
      : result.diff.checksumChanged
        ? 'Changed'
        : 'Same';
  const dialogTitle = result.scope === 'file' ? 'File compare' : 'Version compare';
  const dialogRef = useRef<HTMLElement | null>(null);
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [leftPreviewState, setLeftPreviewState] = useState<ComparePreviewState>({ loading: true });
  const [rightPreviewState, setRightPreviewState] = useState<ComparePreviewState>({
    loading: true,
  });

  useEffect(() => {
    const updateFullscreenState = () => {
      setFullscreenActive(document.fullscreenElement === dialogRef.current);
    };
    document.addEventListener('fullscreenchange', updateFullscreenState);
    return () => document.removeEventListener('fullscreenchange', updateFullscreenState);
  }, []);

  useEffect(() => {
    let disposed = false;

    const loadPreview = async (
      side: VersionCompareSide,
      setState: React.Dispatch<React.SetStateAction<ComparePreviewState>>,
    ) => {
      setState({ loading: true });
      try {
        const res = await api.get(`/files/${side.fileId}/preview`, {
          params: { workspaceId: result.workspaceId, versionId: side.versionId },
        });
        if (!disposed) {
          setState({ loading: false, preview: (res.data?.data ?? res.data) as PreviewInfo });
        }
      } catch (err) {
        if (!disposed) {
          setState({
            loading: false,
            error: err instanceof Error ? err.message : 'Preview could not be loaded.',
          });
        }
      }
    };

    loadPreview(result.left, setLeftPreviewState).catch(() => undefined);
    loadPreview(result.right, setRightPreviewState).catch(() => undefined);

    return () => {
      disposed = true;
    };
  }, [result]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement === dialogRef.current) {
      document.exitFullscreen?.().catch(() => undefined);
      return;
    }
    dialogRef.current?.requestFullscreen?.().catch(() => undefined);
  };

  return (
    <div
      className={clsx(
        'fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60',
        fullscreenActive ? 'p-0' : 'p-4',
      )}
    >
      <section
        ref={dialogRef}
        className={clsx(
          'flex w-full flex-col overflow-hidden bg-white shadow-2xl',
          fullscreenActive
            ? 'h-screen max-h-screen max-w-none rounded-none'
            : 'max-h-[92vh] max-w-[1440px] rounded-lg',
        )}
      >
        <header className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
          <FileTextIcon size={16} className="text-slate-500" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-800">
              {dialogTitle}
              {result.fileName ? ` - ${result.fileName}` : ''}
            </p>
            <p className="text-xs text-slate-500">{result.comparison.label}</p>
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            title={fullscreenActive ? 'Exit full screen' : 'Full screen compare'}
            className="dms-button-secondary h-8 px-2.5 text-xs"
          >
            <GridIcon size={14} />
            {fullscreenActive ? 'Exit full' : 'Full screen'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close compare"
            className="dms-icon-button"
          >
            <XIcon size={15} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-auto p-3">
          {result.diff.processing && <p role="status" className="mb-3 rounded bg-slate-50 p-3 text-sm">{result.diff.processing.status === 'PENDING' ? 'Preparing content comparison…' : result.diff.processing.message}</p>}
          {comparisonError && <div role="alert" className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{comparisonError}<button className="dms-button-secondary ml-3" onClick={() => setComparisonError('')}>Retry</button></div>}
          {result.diff.visual && <section className="mb-4 space-y-3 rounded border p-3">
            <p className="text-sm font-medium">Visual diff · {result.diff.visual.leftPages} → {result.diff.visual.rightPages} pages</p>
            {result.diff.visual.pages.map(page => <figure key={page.page}><figcaption className="text-xs text-slate-600">Page {page.page} · {(page.changedRatio * 100).toFixed(2)}% changed{page.added ? ' · Added' : page.removed ? ' · Removed' : ''}</figcaption><img src={page.overlay} alt={`Difference overlay, page ${page.page}`} className="mx-auto max-h-[600px] max-w-full border" /></figure>)}
          </section>}
          {result.diff.geometry && <GeometryDiffView geometry={result.diff.geometry} />}
          <CompareVisualPreview
            result={result}
            leftState={leftPreviewState}
            rightState={rightPreviewState}
            expanded={fullscreenActive}
          />

          <div className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            {result.comparison.reason}
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {[result.left, result.right].map((side, index) => (
              <div key={side.versionId} className="rounded border border-slate-200 px-3 py-2">
                <p className="text-[11px] font-medium uppercase text-slate-500">
                  {index === 0 ? 'Left' : 'Right'}
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-800">
                  v{side.versionNumber} {side.isCurrent ? '(current)' : ''}
                </p>
                <p className="mt-1 truncate text-xs text-slate-500">
                  {formatBytes(side.sizeBytes)} - {side.mimeType}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <VersionCompareMetric
              label="Size delta"
              value={formatDeltaBytes(result.diff.sizeBytes)}
              tone={result.diff.sizeBytes === 0 ? 'same' : 'changed'}
            />
            <VersionCompareMetric
              label="MIME"
              value={result.diff.mimeTypeChanged ? 'Changed' : 'Same'}
              tone={result.diff.mimeTypeChanged ? 'changed' : 'same'}
            />
            <VersionCompareMetric
              label="Checksum"
              value={checksumLabel}
              tone={
                result.diff.checksumChanged
                  ? 'changed'
                  : result.diff.checksumChanged === false
                    ? 'same'
                    : 'neutral'
              }
            />
            <VersionCompareMetric label="Mode" value={result.comparison.mode.replace(/_/g, ' ')} />
          </div>

          {result.diff.documentText && (
            <div className="mt-4 rounded border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
              Extracted text: {result.diff.documentText.leftExtractedTextLength} chars{' -> '}
              {result.diff.documentText.rightExtractedTextLength} chars
              {result.diff.documentText.missing.length > 0
                ? `; missing ${result.diff.documentText.missing.join(', ')} snapshot`
                : ''}
            </div>
          )}

          {text && (
            <div className="mt-4 grid gap-3 lg:grid-cols-[260px_1fr]">
              <TextDiffOverview text={text} />
              <div className="min-w-0 rounded border border-slate-200">
                <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                  <div className="px-3 py-2">Before</div>
                  <div className="border-l border-slate-200 px-3 py-2">After</div>
                </div>
                <TextDiffRows text={text} />
                <div className="grid gap-0 border-t border-slate-200 sm:grid-cols-3">
                  <VersionCompareMetric
                    label="Unchanged"
                    value={String(text.unchangedLines)}
                    tone="same"
                  />
                  <VersionCompareMetric label="Algorithm" value={text.algorithm} />
                  <VersionCompareMetric
                    label="Line counts"
                    value={`${text.leftLineCount} -> ${text.rightLineCount}`}
                  />
                </div>
                {text.truncated && (
                  <p className="border-t border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                    Text diff was limited to the first{' '}
                    {formatBytes(result.comparison.contentLimitBytes)} per version.
                  </p>
                )}
              </div>
            </div>
          )}

          {archive && (
            <div className="mt-4 grid gap-3 lg:grid-cols-3">
              <ArchiveDiffList
                title="Added entries"
                entries={archive.addedEntries.map((entry) => entry.name)}
                tone="added"
              />
              <ArchiveDiffList
                title="Removed entries"
                entries={archive.removedEntries.map((entry) => entry.name)}
                tone="removed"
              />
              <ArchiveDiffList
                title="Changed entries"
                entries={archive.changedEntries.map((entry) => entry.name)}
                tone="changed"
              />
              {archive.truncated && (
                <p className="lg:col-span-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                  Archive manifest was truncated; only the first entries are shown.
                </p>
              )}
            </div>
          )}

          {!text && !archive && (
            <div className="mt-4 rounded border border-slate-200 px-3 py-4 text-sm text-slate-600">
              {result.diff.note ??
                'Specialized content diff is not available for this file type yet.'}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function ArchiveDiffList({
  title,
  entries,
  tone,
}: {
  title: string;
  entries: string[];
  tone: 'added' | 'removed' | 'changed';
}): JSX.Element {
  return (
    <div className="min-w-0 rounded border border-slate-200">
      <div className="border-b border-slate-100 px-3 py-2">
        <p
          className={clsx(
            'text-sm font-semibold',
            tone === 'added'
              ? 'text-emerald-700'
              : tone === 'removed'
                ? 'text-red-700'
                : 'text-amber-700',
          )}
        >
          {title}
        </p>
      </div>
      {entries.length > 0 ? (
        <ul className="max-h-60 divide-y divide-slate-100 overflow-auto text-xs text-slate-600">
          {entries.map((entry) => (
            <li key={entry} className="break-all px-3 py-2 font-mono">
              {entry}
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-3 py-4 text-sm text-slate-500">No entries.</p>
      )}
    </div>
  );
}
