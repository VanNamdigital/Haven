import { useCallback, useState } from 'react';
import { clsx } from 'clsx';
import type { FileItem, PreviewInfo } from '../../lib/types';
import { FileTypeIcon } from '../../components/FileTypeIcon';
import { ModelProgressPanel } from './ModelProgressPanel';
import { ModelViewerRuntime } from './ModelViewerRuntime';
import type {
  ModelObjectSelection,
  ModelProgressHighlight,
  ModelWorkspaceMode,
} from './types';

const MODES: Array<{ id: ModelWorkspaceMode; label: string; description: string }> = [
  { id: 'view', label: 'View / Inspect', description: 'Geometry, metadata, tree' },
  { id: 'coordinate', label: 'Coordinate', description: 'Issues and viewpoints' },
  { id: 'progress', label: 'Build Story', description: '4D sequence playback' },
];

type ModelWorkspaceProps = {
  preview: PreviewInfo;
  sourceFile?: FileItem | null;
  onRetry?: () => Promise<void>;
  retrying?: boolean;
  onPreviewUpdate?: (preview: PreviewInfo) => void;
};

export function ModelWorkspace({
  preview,
  sourceFile,
  onRetry,
  retrying,
  onPreviewUpdate,
}: ModelWorkspaceProps): JSX.Element {
  const [mode, setMode] = useState<ModelWorkspaceMode>('view');
  const [selectedObject, setSelectedObject] = useState<ModelObjectSelection>(null);
  const [progressHighlights, setProgressHighlights] = useState<ModelProgressHighlight[]>([]);
  const handleProgressHighlights = useCallback((highlights: ModelProgressHighlight[]) => {
    setProgressHighlights(highlights);
  }, []);

  const workspaceId = preview.workspaceId || sourceFile?.workspaceId || null;

  return (
    <div className="flex h-full w-full flex-col bg-slate-950">
      <header className="flex shrink-0 flex-col gap-3 border-b border-slate-800 bg-slate-950 px-3 py-2 text-slate-100 lg:flex-row lg:items-center">
        <div className="flex min-w-0 items-center gap-2">
          <FileTypeIcon extension={preview.extension} mimeType={preview.mimeType} size={18} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{preview.fileName}</p>
            <p className="truncate text-[11px] text-slate-500">
              {selectedObject ? selectedObject.name : preview.versionId}
            </p>
          </div>
        </div>
        <nav className="flex flex-1 flex-wrap gap-1 lg:justify-center" aria-label="Model workspace modes">
          {MODES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={clsx(
                'dms-focus min-w-[10rem] rounded-md border px-3 py-1.5 text-left transition-colors',
                mode === item.id
                  ? 'border-teal-300 bg-teal-500/15 text-teal-50'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800',
              )}
              aria-pressed={mode === item.id}
            >
              <span className="block text-xs font-semibold">{item.label}</span>
              <span className="block text-[11px] text-slate-500">{item.description}</span>
            </button>
          ))}
        </nav>
      </header>
      <div className="min-h-0 flex-1">
        <ModelViewerRuntime
          preview={preview}
          sourceFile={sourceFile}
          mode={mode}
          progressHighlights={mode === 'progress' ? progressHighlights : []}
          progressInspector={
            <ModelProgressPanel
              workspaceId={workspaceId}
              fileId={preview.fileId}
              fileVersionId={preview.versionId}
              selectedObject={selectedObject}
              onHighlightsChange={handleProgressHighlights}
            />
          }
          onRetry={onRetry}
          retrying={retrying}
          onPreviewUpdate={onPreviewUpdate}
          onObjectSelectionChange={setSelectedObject}
        />
      </div>
    </div>
  );
}
