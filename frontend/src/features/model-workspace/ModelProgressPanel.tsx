import { useCallback, useEffect, useMemo, useState } from 'react';
import { clsx } from 'clsx';
import { api } from '../../lib/api';
import { useToast } from '../../components/AppFeedback';
import {
  ActivityIcon,
  AlertTriangleIcon,
  CheckIcon,
  ClockIcon,
  PlusIcon,
  RefreshIcon,
  TargetIcon,
} from '../../components/icons';
import type {
  ModelObjectSelection,
  ModelObjectSet,
  ModelProgressEvent,
  ModelProgressHighlight,
  ModelProgressSnapshot,
  ModelProgressStatus,
} from './types';

const STATUS_META: Record<
  ModelProgressStatus,
  {
    label: string;
    storyLabel: string;
    color: [number, number, number];
    chipClassName: string;
    accentClassName: string;
    railClassName: string;
  }
> = {
  planned: {
    label: 'Future',
    storyLabel: 'Ghosted',
    color: [0.45, 0.52, 0.6],
    chipClassName: 'bg-slate-500/15 text-slate-200 ring-slate-500/40',
    accentClassName: 'border-slate-500/50 bg-slate-500/10 text-slate-200',
    railClassName: 'from-slate-600/70 to-slate-500/20',
  },
  in_progress: {
    label: 'Active',
    storyLabel: 'Building now',
    color: [0.12, 0.42, 0.95],
    chipClassName: 'bg-blue-500/15 text-blue-100 ring-blue-400/50',
    accentClassName: 'border-blue-400/60 bg-blue-500/10 text-blue-100',
    railClassName: 'from-blue-500/90 to-sky-400/35',
  },
  completed: {
    label: 'Built',
    storyLabel: 'Solid',
    color: [0.08, 0.68, 0.36],
    chipClassName: 'bg-emerald-500/15 text-emerald-100 ring-emerald-400/50',
    accentClassName: 'border-emerald-400/60 bg-emerald-500/10 text-emerald-100',
    railClassName: 'from-emerald-500/90 to-teal-400/35',
  },
  delayed: {
    label: 'Delayed',
    storyLabel: 'Late heat',
    color: [0.95, 0.62, 0.08],
    chipClassName: 'bg-amber-500/15 text-amber-100 ring-amber-400/50',
    accentClassName: 'border-amber-400/60 bg-amber-500/10 text-amber-100',
    railClassName: 'from-amber-500/90 to-orange-400/35',
  },
  blocked: {
    label: 'Blocked',
    storyLabel: 'Stopped',
    color: [0.9, 0.1, 0.16],
    chipClassName: 'bg-red-500/15 text-red-100 ring-red-400/50',
    accentClassName: 'border-red-400/60 bg-red-500/10 text-red-100',
    railClassName: 'from-red-500/90 to-rose-400/35',
  },
};

const DEFAULT_PLAN_DAYS = 14;

const STORY_MODES = [
  { id: 'story', label: 'Story' },
  { id: 'plan', label: 'Plan' },
  { id: 'field', label: 'Field' },
  { id: 'executive', label: 'Exec' },
] as const;

const LAYER_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'risk', label: 'Risk' },
  { id: 'complete', label: 'Built' },
] as const;

type StoryMode = (typeof STORY_MODES)[number]['id'];
type LayerFilter = (typeof LAYER_FILTERS)[number]['id'];

type TimelinePayload = {
  objectSets?: ModelObjectSet[];
  events?: ModelProgressEvent[];
  snapshots?: ModelProgressSnapshot[];
};

type BuildScene = {
  id: string;
  objectSet: ModelObjectSet;
  events: ModelProgressEvent[];
  latestEvent?: ModelProgressEvent;
  activeEvent?: ModelProgressEvent;
  status: ModelProgressStatus;
  title: string;
  startDate: string | null;
  endDate: string | null;
  effectiveDate: string | null;
  percentComplete: number;
  objectCount: number;
  durationDays: number | null;
};

type ModelProgressPanelProps = {
  workspaceId: string | null;
  fileId: string;
  fileVersionId?: string | null;
  selectedObject: ModelObjectSelection;
  onHighlightsChange: (highlights: ModelProgressHighlight[]) => void;
};

function unwrapPayload<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

function toDateInputValue(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function addDays(value: Date, days: number): Date {
  const next = new Date(value);
  next.setDate(next.getDate() + days);
  return next;
}

function eventDateKey(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : '';
}

function formatDateLabel(value: string | null | undefined): string {
  if (!value) return 'No date';
  try {
    return new Date(`${value.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return value.slice(0, 10);
  }
}

function formatDateRange(startDate: string | null, endDate: string | null): string {
  if (!startDate && !endDate) return 'Unscheduled';
  if (startDate === endDate || !endDate) return formatDateLabel(startDate);
  return `${formatDateLabel(startDate)} - ${formatDateLabel(endDate)}`;
}

function dateMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = new Date(`${value.slice(0, 10)}T12:00:00.000Z`).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function safePercentInput(value: string): number {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? clampPercent(parsed) : 0;
}

function sceneStartDate(event: ModelProgressEvent | undefined): string | null {
  return eventDateKey(event?.plannedStart || event?.actualStart || event?.effectiveDate) || null;
}

function sceneEndDate(event: ModelProgressEvent | undefined): string | null {
  return eventDateKey(event?.plannedEnd || event?.actualEnd || event?.plannedStart || event?.effectiveDate) || null;
}

function sceneDurationDays(startDate: string | null, endDate: string | null): number | null {
  const startMs = dateMs(startDate);
  const endMs = dateMs(endDate);
  if (startMs === null || endMs === null) return null;
  return Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
}

function statusForSceneAtDate(scene: BuildScene, selectedDate: string): ModelProgressStatus {
  const selectedMs = dateMs(selectedDate);
  const startMs = dateMs(scene.startDate);
  const endMs = dateMs(scene.endDate);
  const activeStatus = scene.activeEvent?.status;

  if (activeStatus === 'blocked' || activeStatus === 'delayed') return activeStatus;
  if (selectedMs !== null && startMs !== null && selectedMs < startMs) return 'planned';
  if (selectedMs !== null && endMs !== null && selectedMs > endMs) {
    if (scene.percentComplete >= 100 || scene.latestEvent?.status === 'completed') return 'completed';
    if (scene.latestEvent?.status === 'blocked' || scene.latestEvent?.status === 'delayed') return scene.latestEvent.status;
    return 'delayed';
  }
  if (selectedMs !== null && startMs !== null && endMs !== null && selectedMs >= startMs && selectedMs <= endMs) {
    return activeStatus && activeStatus !== 'planned' ? activeStatus : 'in_progress';
  }
  return activeStatus ?? scene.latestEvent?.status ?? 'planned';
}

function sceneSortValue(scene: BuildScene): number {
  return dateMs(scene.startDate) ?? dateMs(scene.effectiveDate) ?? Number.MAX_SAFE_INTEGER;
}

export function ModelProgressPanel({
  workspaceId,
  fileId,
  fileVersionId,
  selectedObject,
  onHighlightsChange,
}: ModelProgressPanelProps): JSX.Element {
  const { showToast } = useToast();
  const today = useMemo(() => new Date(), []);
  const [objectSets, setObjectSets] = useState<ModelObjectSet[]>([]);
  const [events, setEvents] = useState<ModelProgressEvent[]>([]);
  const [snapshots, setSnapshots] = useState<ModelProgressSnapshot[]>([]);
  const [selectedSetId, setSelectedSetId] = useState('');
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [status, setStatus] = useState<ModelProgressStatus>('in_progress');
  const [effectiveDate, setEffectiveDate] = useState(() => toDateInputValue(today));
  const [planStart, setPlanStart] = useState(() => toDateInputValue(today));
  const [planEnd, setPlanEnd] = useState(() => toDateInputValue(addDays(today, DEFAULT_PLAN_DAYS)));
  const [percentComplete, setPercentComplete] = useState('0');
  const [note, setNote] = useState('');
  const [setName, setSetName] = useState('');
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [storyMode, setStoryMode] = useState<StoryMode>('story');
  const [layerFilter, setLayerFilter] = useState<LayerFilter>('all');
  const [guideInsight, setGuideInsight] = useState('Sequence guide is ready when build units exist.');

  const load = useCallback(async (): Promise<void> => {
    if (!workspaceId) return;
    setLoading(true);
    try {
      const response = await api.get('/model-progress/timeline', {
        params: {
          workspaceId,
          fileId,
          ...(fileVersionId ? { fileVersionId } : {}),
          limit: 500,
        },
      });
      const payload = unwrapPayload<TimelinePayload>(response.data);
      const nextObjectSets = payload.objectSets ?? [];
      setObjectSets(nextObjectSets);
      setEvents(payload.events ?? []);
      setSnapshots(payload.snapshots ?? []);
      setSelectedSetId((current) =>
        current && nextObjectSets.some((objectSet) => objectSet.id === current)
          ? current
          : nextObjectSets[0]?.id || '',
      );
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Build story unavailable',
        message: err instanceof Error ? err.message : 'Could not load model progress.',
      });
    } finally {
      setLoading(false);
    }
  }, [fileId, fileVersionId, showToast, workspaceId]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const timelineDates = useMemo(() => {
    const dates = new Set<string>();
    for (const event of events) {
      dates.add(eventDateKey(event.effectiveDate));
      dates.add(eventDateKey(event.plannedStart));
      dates.add(eventDateKey(event.plannedEnd));
      dates.add(eventDateKey(event.actualStart));
      dates.add(eventDateKey(event.actualEnd));
    }
    for (const snapshot of snapshots) dates.add(eventDateKey(snapshot.snapshotDate));
    const savedDates = Array.from(dates).filter(Boolean).sort();
    return savedDates.length > 0 ? savedDates : [effectiveDate, planStart, planEnd].filter(Boolean).sort();
  }, [effectiveDate, events, planEnd, planStart, snapshots]);

  const baseScenes = useMemo<BuildScene[]>(() => {
    return objectSets
      .map((objectSet) => {
        const setEvents = events
          .filter((event) => event.objectSetId === objectSet.id)
          .sort((left, right) => new Date(left.effectiveDate).getTime() - new Date(right.effectiveDate).getTime());
        const latestEvent = setEvents[setEvents.length - 1];
        const startDate = sceneStartDate(latestEvent);
        const endDate = sceneEndDate(latestEvent);
        return {
          id: objectSet.id,
          objectSet,
          events: setEvents,
          latestEvent,
          activeEvent: undefined,
          status: latestEvent?.status ?? 'planned',
          title: objectSet.name,
          startDate,
          endDate,
          effectiveDate: eventDateKey(latestEvent?.effectiveDate) || null,
          percentComplete: latestEvent?.status === 'completed' ? 100 : clampPercent(latestEvent?.percentComplete ?? 0),
          objectCount: objectSet.objectCount,
          durationDays: sceneDurationDays(startDate, endDate),
        };
      })
      .sort((left, right) => sceneSortValue(left) - sceneSortValue(right) || left.title.localeCompare(right.title));
  }, [events, objectSets]);

  useEffect(() => {
    if (activeSceneIndex >= baseScenes.length) {
      setActiveSceneIndex(Math.max(0, baseScenes.length - 1));
    }
  }, [activeSceneIndex, baseScenes.length]);

  const playheadScene = baseScenes[activeSceneIndex];
  const selectedTimelineDate =
    playheadScene?.startDate ?? playheadScene?.effectiveDate ?? timelineDates[activeSceneIndex] ?? effectiveDate;

  const scenes = useMemo<BuildScene[]>(() => {
    const selectedMs = dateMs(selectedTimelineDate) ?? Date.now();
    return baseScenes.map((scene) => {
      const activeEvent = scene.events.reduce<ModelProgressEvent | undefined>((current, event) => {
        const eventMs = new Date(event.effectiveDate).getTime();
        if (eventMs > selectedMs) return current;
        if (!current || new Date(current.effectiveDate).getTime() <= eventMs) return event;
        return current;
      }, undefined);
      const nextScene = {
        ...scene,
        activeEvent,
        effectiveDate: eventDateKey(activeEvent?.effectiveDate || scene.latestEvent?.effectiveDate) || null,
        percentComplete:
          scene.latestEvent?.status === 'completed'
            ? 100
            : clampPercent(activeEvent?.percentComplete ?? scene.latestEvent?.percentComplete ?? 0),
        status: activeEvent?.status ?? scene.latestEvent?.status ?? 'planned',
      };
      return {
        ...nextScene,
        status: statusForSceneAtDate(nextScene, selectedTimelineDate),
      };
    });
  }, [baseScenes, selectedTimelineDate]);

  const activeScene = scenes[activeSceneIndex];
  const selectedScene = scenes.find((scene) => scene.id === selectedSetId) ?? scenes[0];
  const selectedSceneId = selectedScene?.id;
  const selectedEditEvent = selectedScene?.latestEvent;
  const previousScene = activeSceneIndex > 0 ? scenes[activeSceneIndex - 1] : undefined;
  const nextScene = activeSceneIndex + 1 < scenes.length ? scenes[activeSceneIndex + 1] : undefined;

  useEffect(() => {
    const highlights: ModelProgressHighlight[] = scenes.map((scene) => {
      const sceneStatus = statusForSceneAtDate(scene, selectedTimelineDate);
      return {
        objectSetId: scene.objectSet.id,
        status: sceneStatus,
        objectIds: scene.objectSet.objectIds,
        color: STATUS_META[sceneStatus].color,
      };
    });
    onHighlightsChange(highlights);
  }, [onHighlightsChange, scenes, selectedTimelineDate]);

  useEffect(() => {
    if (!playing || scenes.length <= 1) return undefined;
    const timer = window.setInterval(() => {
      setActiveSceneIndex((current) => (current + 1 >= scenes.length ? 0 : current + 1));
    }, 1500);
    return () => window.clearInterval(timer);
  }, [playing, scenes.length]);

  useEffect(() => {
    if (!selectedSceneId) return;
    const latestEvent = selectedEditEvent;
    setStatus(latestEvent?.status ?? 'in_progress');
    setEffectiveDate(eventDateKey(latestEvent?.effectiveDate) || toDateInputValue(today));
    setPlanStart(sceneStartDate(latestEvent) || toDateInputValue(today));
    setPlanEnd(sceneEndDate(latestEvent) || toDateInputValue(addDays(today, DEFAULT_PLAN_DAYS)));
    setPercentComplete(String(latestEvent?.percentComplete ?? (latestEvent?.status === 'completed' ? 100 : 0)));
    setNote(latestEvent?.note ?? '');
  }, [selectedEditEvent, selectedSceneId, today]);

  const filteredScenes = useMemo(() => {
    if (layerFilter === 'all') return scenes;
    if (layerFilter === 'active') return scenes.filter((scene) => scene.status === 'in_progress');
    if (layerFilter === 'risk') return scenes.filter((scene) => scene.status === 'blocked' || scene.status === 'delayed');
    return scenes.filter((scene) => scene.status === 'completed');
  }, [layerFilter, scenes]);

  const summary = useMemo(() => {
    const totalObjects = objectSets.reduce((sum, objectSet) => sum + objectSet.objectCount, 0);
    const builtObjects = scenes.reduce(
      (sum, scene) => sum + (scene.status === 'completed' ? scene.objectSet.objectCount : 0),
      0,
    );
    const activeCount = scenes.filter((scene) => scene.status === 'in_progress').length;
    const riskCount = scenes.filter((scene) => scene.status === 'blocked' || scene.status === 'delayed').length;
    return {
      totalObjects,
      builtPercent: totalObjects > 0 ? Math.round((builtObjects / totalObjects) * 100) : 0,
      activeCount,
      riskCount,
    };
  }, [objectSets, scenes]);

  useEffect(() => {
    if (summary.riskCount > 0) {
      setGuideInsight(`${summary.riskCount} scene(s) need attention before the story can flow cleanly.`);
    } else if (activeScene) {
      setGuideInsight(`${activeScene.title} is the current construction focus.`);
    } else {
      setGuideInsight('Select model objects, create build units, then play the sequence.');
    }
  }, [activeScene, summary.riskCount]);

  const createObjectSet = async (): Promise<void> => {
    if (!workspaceId || !selectedObject) return;
    const buildUnitName = setName.trim() || selectedObject.name.trim() || selectedObject.id;
    try {
      const response = await api.post('/model-progress/object-sets', {
        workspaceId,
        fileId,
        ...(fileVersionId ? { fileVersionId } : {}),
        name: buildUnitName,
        objectIds: [selectedObject.id],
        filterJson: { source: 'viewer-selection', objectType: selectedObject.type },
      });
      const objectSet = unwrapPayload<ModelObjectSet>(response.data);
      setSetName('');
      setSelectedSetId(objectSet.id);
      await load();
      showToast({ tone: 'success', title: 'Build unit saved' });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Build unit failed',
        message: err instanceof Error ? err.message : 'Could not save build unit.',
      });
    }
  };

  const createProgressEvent = async (): Promise<void> => {
    if (!workspaceId || !selectedSetId) return;
    if (!planStart || !planEnd || !effectiveDate) {
      showToast({ tone: 'error', title: 'Missing dates', message: 'Start, finish, and review date are required.' });
      return;
    }
    if (new Date(planStart).getTime() > new Date(planEnd).getTime()) {
      showToast({ tone: 'error', title: 'Invalid sequence', message: 'Finish date must be after start date.' });
      return;
    }
    const numericPercent = safePercentInput(percentComplete);
    try {
      await api.post('/model-progress/events', {
        workspaceId,
        fileId,
        ...(fileVersionId ? { fileVersionId } : {}),
        objectSetId: selectedSetId,
        status,
        effectiveDate: `${effectiveDate}T00:00:00.000Z`,
        plannedStart: `${planStart}T00:00:00.000Z`,
        plannedEnd: `${planEnd}T00:00:00.000Z`,
        percentComplete: numericPercent,
        note: note.trim() || undefined,
      });
      await load();
      showToast({ tone: 'success', title: 'Build story updated', message: STATUS_META[status].label });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Update failed',
        message: err instanceof Error ? err.message : 'Could not update progress.',
      });
    }
  };

  const generateSnapshot = async (): Promise<void> => {
    if (!workspaceId) return;
    try {
      await api.post('/model-progress/snapshots/generate', {
        workspaceId,
        fileId,
        ...(fileVersionId ? { fileVersionId } : {}),
        snapshotDate: `${selectedTimelineDate}T00:00:00.000Z`,
      });
      await load();
      showToast({ tone: 'success', title: 'Story snapshot saved' });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Snapshot failed',
        message: err instanceof Error ? err.message : 'Could not save snapshot.',
      });
    }
  };

  const latestSnapshot = snapshots[snapshots.length - 1];

  if (!workspaceId) {
    return <p className="text-sm text-slate-400">Workspace context is unavailable.</p>;
  }

  return (
    <div className="space-y-3 text-sm text-slate-100">
      <header className="overflow-hidden rounded-lg border border-slate-700 bg-slate-950">
        <div className="border-b border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-orange-300">Build Story</p>
              <h2 className="mt-1 truncate text-base font-semibold text-slate-50">
                {activeScene?.title ?? 'No build units yet'}
              </h2>
              <p className="mt-1 text-xs text-slate-400">{formatDateRange(activeScene?.startDate ?? null, activeScene?.endDate ?? null)}</p>
            </div>
            <button
              type="button"
              className="dms-focus inline-flex h-8 items-center gap-1 rounded-md border border-slate-700 px-2 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => load()}
              disabled={loading}
            >
              <RefreshIcon size={13} className={clsx(loading && 'animate-spin')} />
              Refresh
            </button>
          </div>

          <div className="mt-3 grid grid-cols-4 overflow-hidden rounded-md border border-slate-700 bg-slate-950/60">
            {STORY_MODES.map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setStoryMode(mode.id)}
                className={clsx(
                  'dms-focus h-9 border-r border-slate-800 px-2 text-xs font-semibold transition-colors last:border-r-0',
                  storyMode === mode.id ? 'bg-orange-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800',
                )}
                aria-pressed={storyMode === mode.id}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-3">
          <StoryStage
            scene={activeScene}
            previousScene={previousScene}
            nextScene={nextScene}
            playing={playing}
            onTogglePlay={() => setPlaying((value) => !value)}
            onSnapshot={generateSnapshot}
          />
        </div>
      </header>

      <div className="grid grid-cols-4 gap-2">
        <Metric label="Built" value={`${summary.builtPercent}%`} />
        <Metric label="Active" value={String(summary.activeCount)} />
        <Metric label="Risk" value={String(summary.riskCount)} tone={summary.riskCount > 0 ? 'risk' : 'normal'} />
        <Metric label="Units" value={String(objectSets.length)} />
      </div>

      {storyMode !== 'executive' && (
        <section className="rounded-lg border border-slate-700 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Construction Reel</p>
              <p className="mt-1 text-[11px] text-slate-500">{formatDateLabel(selectedTimelineDate)}</p>
            </div>
            <div className="flex rounded-md border border-slate-700 bg-slate-950 p-0.5">
              {LAYER_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setLayerFilter(filter.id)}
                  className={clsx(
                    'dms-focus h-7 rounded px-2 text-[11px] font-semibold transition-colors',
                    layerFilter === filter.id ? 'bg-slate-100 text-slate-950' : 'text-slate-400 hover:text-slate-100',
                  )}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={Math.max(0, scenes.length - 1)}
            step={1}
            value={Math.min(activeSceneIndex, Math.max(0, scenes.length - 1))}
            onChange={(event) => setActiveSceneIndex(Number(event.currentTarget.value))}
            className="mt-3 w-full accent-orange-400"
            aria-label="Build story scene"
          />

          <div className="mt-3 flex snap-x gap-2 overflow-x-auto pb-1">
            {filteredScenes.length === 0 && (
              <p className="w-full rounded-md border border-dashed border-slate-700 px-3 py-4 text-xs text-slate-500">
                No build units match this view.
              </p>
            )}
            {filteredScenes.map((scene) => {
              const sceneIndex = scenes.findIndex((item) => item.id === scene.id);
              return (
                <SceneCard
                  key={scene.id}
                  scene={scene}
                  index={sceneIndex}
                  selected={scene.id === activeScene?.id}
                  edited={scene.id === selectedSetId}
                  onSelect={() => {
                    setActiveSceneIndex(Math.max(0, sceneIndex));
                    setSelectedSetId(scene.id);
                  }}
                />
              );
            })}
          </div>
        </section>
      )}

      <section className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <NowPanel
          scene={activeScene}
          previousScene={previousScene}
          nextScene={nextScene}
          selectedTimelineDate={selectedTimelineDate}
        />
        <GuidePanel
          activeScene={activeScene}
          summaryRiskCount={summary.riskCount}
          guideInsight={guideInsight}
          onInsight={setGuideInsight}
        />
      </section>

      {(storyMode === 'plan' || storyMode === 'field') && (
        <section className="rounded-lg border border-slate-700 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              {storyMode === 'field' ? 'Field update' : 'Sequence builder'}
            </p>
            {selectedObject && <span className="max-w-44 truncate text-[11px] text-slate-500">{selectedObject.name}</span>}
          </div>

          {storyMode === 'plan' && (
            <div className="mt-3 grid gap-2">
              <div className="flex gap-2">
                <input
                  value={setName}
                  onChange={(event) => setSetName(event.currentTarget.value)}
                  className="dms-focus h-9 min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100 placeholder:text-slate-500"
                  placeholder={selectedObject?.name ?? 'Select model object'}
                />
                <button
                  type="button"
                  onClick={createObjectSet}
                  disabled={!selectedObject}
                  className="dms-focus inline-flex h-9 items-center gap-1 rounded-md border border-orange-400/60 px-3 text-xs font-semibold text-orange-100 transition-colors hover:bg-orange-500/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <PlusIcon size={13} />
                  Unit
                </button>
              </div>
              <select
                value={selectedSetId}
                onChange={(event) => setSelectedSetId(event.currentTarget.value)}
                className="dms-focus h-9 w-full rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
              >
                {scenes.map((scene) => (
                  <option key={scene.id} value={scene.id}>
                    {scene.title} ({scene.objectCount})
                  </option>
                ))}
                {scenes.length === 0 && <option value="">No build units</option>}
              </select>
            </div>
          )}

          <div className="mt-3 grid gap-2">
            <div className="grid grid-cols-2 gap-2">
              <LabeledInput label="Start">
                <input
                  type="date"
                  value={planStart}
                  onChange={(event) => setPlanStart(event.currentTarget.value)}
                  className="dms-focus h-9 w-full rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
                />
              </LabeledInput>
              <LabeledInput label="Finish">
                <input
                  type="date"
                  value={planEnd}
                  onChange={(event) => setPlanEnd(event.currentTarget.value)}
                  className="dms-focus h-9 w-full rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
                />
              </LabeledInput>
            </div>

            <div className="grid grid-cols-[1fr_5rem] gap-2">
              <LabeledInput label="Status">
                <select
                  value={status}
                  onChange={(event) => {
                    const nextStatus = event.currentTarget.value as ModelProgressStatus;
                    setStatus(nextStatus);
                    if (nextStatus === 'completed') setPercentComplete('100');
                  }}
                  className="dms-focus h-9 w-full rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
                >
                  {Object.entries(STATUS_META).map(([value, meta]) => (
                    <option key={value} value={value}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </LabeledInput>
              <LabeledInput label="%">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={percentComplete}
                  onChange={(event) => setPercentComplete(event.currentTarget.value)}
                  className="dms-focus h-9 w-full rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
                />
              </LabeledInput>
            </div>

            <div className="grid grid-cols-[1fr_auto] gap-2">
              <LabeledInput label="Review">
                <input
                  type="date"
                  value={effectiveDate}
                  onChange={(event) => setEffectiveDate(event.currentTarget.value)}
                  className="dms-focus h-9 w-full rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
                />
              </LabeledInput>
              <button
                type="button"
                onClick={createProgressEvent}
                disabled={!selectedSetId}
                className="dms-focus mt-5 inline-flex h-9 items-center justify-center gap-1 rounded-md border border-emerald-500/60 px-3 text-xs font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckIcon size={13} />
                Save
              </button>
            </div>

            <input
              value={note}
              onChange={(event) => setNote(event.currentTarget.value)}
              className="dms-focus h-9 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100 placeholder:text-slate-500"
              placeholder="Progress note"
            />
          </div>
        </section>
      )}

      {storyMode === 'executive' && (
        <section className="rounded-lg border border-slate-700 bg-slate-950/60 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Executive pulse</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Metric label="Objects" value={String(summary.totalObjects)} />
            <Metric label="Scenes" value={String(scenes.length)} />
            <Metric label="Snapshot" value={latestSnapshot ? `${latestSnapshot.completedPercent.toFixed(0)}%` : '-'} />
          </div>
          {latestSnapshot && (
            <p className="mt-3 text-xs text-slate-400">
              Last saved view: {latestSnapshot.objectCount} objects at {formatDateLabel(latestSnapshot.snapshotDate)}.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function StoryStage({
  scene,
  previousScene,
  nextScene,
  playing,
  onTogglePlay,
  onSnapshot,
}: {
  scene?: BuildScene;
  previousScene?: BuildScene;
  nextScene?: BuildScene;
  playing: boolean;
  onTogglePlay: () => void;
  onSnapshot: () => void;
}): JSX.Element {
  const meta = STATUS_META[scene?.status ?? 'planned'];
  const progress = clampPercent(scene?.percentComplete ?? 0);

  return (
    <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1.1fr)_minmax(180px,0.9fr)]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={clsx('rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', meta.chipClassName)}>
              {meta.label}
            </span>
            <span className="truncate text-[11px] text-slate-500">{meta.storyLabel}</span>
          </div>
          <p className="mt-3 truncate text-lg font-semibold text-slate-50">{scene?.title ?? 'Create first build unit'}</p>
          <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <ClockIcon size={12} />
              {formatDateRange(scene?.startDate ?? null, scene?.endDate ?? null)}
            </span>
            <span>{scene?.durationDays ? `${scene.durationDays} days` : 'No duration'}</span>
            <span>{scene?.objectCount ?? 0} objects</span>
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              className="dms-focus inline-flex h-9 flex-1 items-center justify-center rounded-md bg-orange-400 px-3 text-xs font-semibold text-slate-950 transition-colors hover:bg-orange-300"
            >
              {playing ? 'Pause story' : 'Play story'}
            </button>
            <button
              type="button"
              onClick={onSnapshot}
              className="dms-focus inline-flex h-9 items-center justify-center rounded-md border border-slate-700 px-3 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800"
            >
              Snapshot
            </button>
          </div>
        </div>

        <div className="rounded-md border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex h-28 items-end gap-2">
            {[previousScene, scene, nextScene].map((item, index) => {
              const itemMeta = STATUS_META[item?.status ?? 'planned'];
              const height = index === 1 ? 'h-24' : 'h-16';
              return (
                <div key={`${item?.id ?? 'empty'}-${index}`} className="flex min-w-0 flex-1 flex-col items-center gap-2">
                  <div
                    className={clsx(
                      'w-full rounded-t-md bg-gradient-to-t transition-colors motion-reduce:transition-none',
                      height,
                      itemMeta.railClassName,
                    )}
                    title={item?.title ?? 'No scene'}
                  />
                  <span className="max-w-full truncate text-[10px] font-semibold text-slate-400">
                    {index === 0 ? 'Before' : index === 1 ? 'Now' : 'Next'}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-orange-400" style={{ width: `${progress}%` }} />
          </div>
        </div>
      </div>
    </div>
  );
}

function SceneCard({
  scene,
  index,
  selected,
  edited,
  onSelect,
}: {
  scene: BuildScene;
  index: number;
  selected: boolean;
  edited: boolean;
  onSelect: () => void;
}): JSX.Element {
  const meta = STATUS_META[scene.status];
  const progress = clampPercent(scene.percentComplete);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={clsx(
        'dms-focus min-h-[10.5rem] w-48 shrink-0 snap-start rounded-lg border p-3 text-left transition-colors hover:border-slate-500 hover:bg-slate-900',
        selected ? 'border-orange-400 bg-orange-500/10' : 'border-slate-800 bg-slate-950',
        edited && !selected && 'border-sky-500/60',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
          {String(index + 1).padStart(2, '0')}
        </span>
        <span className={clsx('rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1', meta.chipClassName)}>
          {meta.label}
        </span>
      </div>
      <p className="mt-3 line-clamp-2 min-h-[2rem] text-xs font-semibold text-slate-100">{scene.title}</p>
      <p className="mt-2 text-[11px] text-slate-500">{formatDateRange(scene.startDate, scene.endDate)}</p>
      <div className="mt-3 flex items-center gap-3">
        <ProgressRing value={progress} />
        <div className="min-w-0 text-[11px] text-slate-400">
          <p>{scene.objectCount} objects</p>
          <p className="truncate">{scene.durationDays ? `${scene.durationDays} day scene` : 'No duration'}</p>
        </div>
      </div>
      <div className={clsx('mt-3 h-1.5 overflow-hidden rounded-full bg-slate-800')}>
        <div className={clsx('h-full rounded-full bg-gradient-to-r', meta.railClassName)} style={{ width: `${progress}%` }} />
      </div>
    </button>
  );
}

function NowPanel({
  scene,
  previousScene,
  nextScene,
  selectedTimelineDate,
}: {
  scene?: BuildScene;
  previousScene?: BuildScene;
  nextScene?: BuildScene;
  selectedTimelineDate: string;
}): JSX.Element {
  const meta = STATUS_META[scene?.status ?? 'planned'];

  return (
    <section className="rounded-lg border border-slate-700 bg-slate-950/60 p-3">
      <div className="flex items-center gap-2">
        <TargetIcon size={14} className="text-orange-300" />
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Now</p>
      </div>
      <p className="mt-3 truncate text-sm font-semibold text-slate-50">{scene?.title ?? 'No active scene'}</p>
      <dl className="mt-3 grid gap-2 text-xs">
        <InfoRow label="When" value={`${formatDateRange(scene?.startDate ?? null, scene?.endDate ?? null)} (${formatDateLabel(selectedTimelineDate)})`} />
        <InfoRow label="Depends on" value={previousScene?.title ?? 'Project start'} />
        <InfoRow label="Next" value={nextScene?.title ?? 'Handover'} />
        <InfoRow label="Objects" value={String(scene?.objectCount ?? 0)} />
      </dl>
      <div className={clsx('mt-3 rounded-md border px-3 py-2 text-xs', meta.accentClassName)}>
        {meta.storyLabel}: {scene?.percentComplete ?? 0}% complete.
      </div>
    </section>
  );
}

function GuidePanel({
  activeScene,
  summaryRiskCount,
  guideInsight,
  onInsight,
}: {
  activeScene?: BuildScene;
  summaryRiskCount: number;
  guideInsight: string;
  onInsight: (value: string) => void;
}): JSX.Element {
  const checks = [
    {
      label: 'Explain',
      value: activeScene
        ? `${activeScene.title} is ${STATUS_META[activeScene.status].label.toLowerCase()} with ${activeScene.percentComplete}% progress.`
        : 'Create build units before sequence explanation.',
    },
    {
      label: 'Risks',
      value:
        summaryRiskCount > 0
          ? `${summaryRiskCount} scene(s) are delayed or blocked. Review red and amber highlights in the model.`
          : 'No delayed or blocked scenes in current story state.',
    },
    {
      label: 'Next',
      value: activeScene ? `Next field update should confirm ${activeScene.title} progress and blockers.` : 'No next action yet.',
    },
  ];

  return (
    <section className="rounded-lg border border-slate-700 bg-slate-950/60 p-3">
      <div className="flex items-center gap-2">
        <ActivityIcon size={14} className="text-sky-300" />
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">AI guide</p>
      </div>
      <p className="mt-3 rounded-md border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-slate-300">
        {guideInsight}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {checks.map((check) => (
          <button
            key={check.label}
            type="button"
            onClick={() => onInsight(check.value)}
            className="dms-focus h-8 rounded-md border border-slate-700 px-2 text-[11px] font-semibold text-slate-300 transition-colors hover:bg-slate-800"
          >
            {check.label}
          </button>
        ))}
      </div>
      {summaryRiskCount > 0 && (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-400/50 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
          <AlertTriangleIcon size={14} className="mt-0.5 shrink-0" />
          <span>Risk heat is active in model colors.</span>
        </div>
      )}
    </section>
  );
}

function ProgressRing({ value }: { value: number }): JSX.Element {
  const percent = clampPercent(value);
  return (
    <div
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full"
      style={{ background: `conic-gradient(#fb923c ${percent * 3.6}deg, #1e293b 0deg)` }}
      aria-label={`${percent}% complete`}
    >
      <div className="grid h-8 w-8 place-items-center rounded-full bg-slate-950 text-[10px] font-semibold text-slate-100">
        {percent}
      </div>
    </div>
  );
}

function Metric({ label, value, tone = 'normal' }: { label: string; value: string; tone?: 'normal' | 'risk' }): JSX.Element {
  return (
    <div className={clsx('rounded-lg border px-2 py-2', tone === 'risk' ? 'border-amber-400/50 bg-amber-500/10' : 'border-slate-700 bg-slate-950/60')}>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-slate-100">{value}</p>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
      <dt className="text-slate-500">{label}</dt>
      <dd className="truncate text-slate-200">{value}</dd>
    </div>
  );
}

function LabeledInput({ label, children }: { label: string; children: JSX.Element }): JSX.Element {
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
