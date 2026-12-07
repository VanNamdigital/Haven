import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { clsx } from 'clsx';
import type {
  DistanceMeasurement as XeokitDistanceMeasurement,
  DistanceMeasurementsMouseControl as XeokitDistanceMeasurementsMouseControl,
  DistanceMeasurementsPlugin as XeokitDistanceMeasurementsPlugin,
  SectionPlanesPlugin as XeokitSectionPlanesPlugin,
  Viewer as XeokitViewer,
  XeokitMetaObject,
  XeokitSectionPlane,
} from '@xeokit/xeokit-sdk/dist/xeokit-sdk.es.js';
import type { FileItem, PreviewInfo } from '../../lib/types';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useDialog, useToast } from '../../components/AppFeedback';
import { useCapabilityContext } from '../../capabilities/CapabilityContext';
import { isCapabilityWritable } from '../../capabilities/capabilityTypes';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  EyeIcon,
  EyeOffIcon,
  FileTextIcon,
  GridIcon,
  HomeIcon,
  ListIcon,
  MaximizeIcon,
  MinimizeIcon,
  RefreshIcon,
  TargetIcon,
  XIcon,
} from '../../components/icons';
import type { ModelObjectSelection, ModelProgressHighlight, ModelWorkspaceMode } from './types';

function formatBytes(value: string | number): string {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let i = 0;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i++;
  }
  return `${size.toFixed(1)} ${units[i]}`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

type ModelConversionProcessing = {
  modelConversion?: {
    status?: string;
    format?: string;
    sourceFormat?: string;
    sourceSchema?: { raw?: string; family?: string; supported?: boolean } | null;
    outputSize?: number;
    completedAt?: string;
    message?: string;
    error?: string;
    objectTree?: ModelObjectTreeNode[];
    properties?: Record<string, Record<string, unknown>>;
  };
};

const RETRYABLE_CONVERSION_STATUSES = new Set([
  'failed',
  'error',
  'cancelled',
  'timeout',
  'stopped',
]);

type ModelObjectTreeNode = {
  id: string;
  name?: string;
  type?: string;
  children?: ModelObjectTreeNode[];
};

type ObjectPropertyRow = {
  group: string;
  name: string;
  value: string;
};

type XeokitBoundedSceneObject = {
  aabb?: ArrayLike<number>;
  type?: string;
};

type XeokitBoundedScene = XeokitViewer['scene'] & {
  aabb?: ArrayLike<number>;
  objects?: Record<string, XeokitBoundedSceneObject>;
};

type SectionAxis = 'x' | 'y' | 'z';
const DEFAULT_MODEL_BACKGROUND = 'blue';
const DEFAULT_SECTION_AXIS: SectionAxis = 'z';
const DEFAULT_SECTION_OFFSET = 50;
const DEFAULT_SECTION_CONTROL_VISIBLE = true;
const DEFAULT_HOVER_HIGHLIGHT = true;
const DEFAULT_MODEL_TREE_VISIBLE = false;

type SectionPlaneOverrides = {
  active?: boolean;
  axis?: SectionAxis;
  inverted?: boolean;
  offset?: number;
  direction?: number[];
  position?: number[];
  controlVisible?: boolean;
};

const SECTION_AXES: SectionAxis[] = ['x', 'y', 'z'];
const SECTION_AXIS_INDEX: Record<SectionAxis, number> = { x: 0, y: 1, z: 2 };
const MODEL_BACKGROUNDS = [
  { id: 'white', label: 'White', title: 'White background', css: '#ffffff', rgb: [1, 1, 1] },
  { id: 'blue', label: 'Blue', title: 'Blue background', css: '#dbeafe', rgb: [0.86, 0.92, 1] },
  { id: 'black', label: 'Black', title: 'Black background', css: '#020617', rgb: [0.01, 0.02, 0.09] },
] as const;
type ModelBackgroundId = (typeof MODEL_BACKGROUNDS)[number]['id'];

function getModelBackground(id: ModelBackgroundId) {
  return MODEL_BACKGROUNDS.find((background) => background.id === id) ?? MODEL_BACKGROUNDS[1];
}

function applyModelBackground(
  viewer: XeokitViewer | null,
  canvasId: string,
  background: (typeof MODEL_BACKGROUNDS)[number],
): void {
  const canvas = document.getElementById(canvasId) as HTMLCanvasElement | null;
  if (canvas) {
    canvas.style.backgroundColor = background.css;
  }
  if (viewer?.scene?.canvas) {
    viewer.scene.canvas.backgroundColorFromAmbientLight = false;
    viewer.scene.canvas.backgroundColor = [...background.rgb];
    if (viewer.scene.canvas.canvas) {
      viewer.scene.canvas.canvas.style.backgroundColor = background.css;
    }
  }
}

function formatModelDistance(distance: number): string {
  if (!Number.isFinite(distance)) return 'Distance unavailable';
  const unit = Math.abs(distance) >= 1000 ? 'm' : 'mm';
  const value = unit === 'm' ? distance / 1000 : distance;
  return `${value.toLocaleString(undefined, {
    maximumFractionDigits: unit === 'm' ? 3 : 1,
  })} ${unit}`;
}

function toAabbArray(aabb?: ArrayLike<number> | null): number[] | null {
  if (!aabb || aabb.length < 6) return null;
  return Array.from(aabb)
    .slice(0, 6)
    .map((value) => Number(value));
}

function aabbDiagonal(aabb: number[] | null): number {
  if (!aabb) return 0;
  return Math.hypot(
    (aabb[3] ?? 0) - (aabb[0] ?? 0),
    (aabb[4] ?? 0) - (aabb[1] ?? 0),
    (aabb[5] ?? 0) - (aabb[2] ?? 0),
  );
}

function aabbCenter(aabb: number[]): number[] {
  return [
    ((aabb[0] ?? 0) + (aabb[3] ?? 0)) / 2,
    ((aabb[1] ?? 0) + (aabb[4] ?? 0)) / 2,
    ((aabb[2] ?? 0) + (aabb[5] ?? 0)) / 2,
  ];
}

function expandAabb(aabb: number[], factor: number): number[] {
  const center = aabbCenter(aabb);
  return [
    center[0] + ((aabb[0] ?? 0) - center[0]) * factor,
    center[1] + ((aabb[1] ?? 0) - center[1]) * factor,
    center[2] + ((aabb[2] ?? 0) - center[2]) * factor,
    center[0] + ((aabb[3] ?? 0) - center[0]) * factor,
    center[1] + ((aabb[4] ?? 0) - center[1]) * factor,
    center[2] + ((aabb[5] ?? 0) - center[2]) * factor,
  ];
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function calculateSectionDirection(axis: SectionAxis, inverted: boolean): number[] {
  const dir = [0, 0, 0];
  dir[SECTION_AXIS_INDEX[axis]] = inverted ? -1 : 1;
  return dir;
}

function calculateSectionPosition(aabb: number[], axis: SectionAxis, offset: number): number[] {
  const center = aabbCenter(aabb);
  const axisIndex = SECTION_AXIS_INDEX[axis];
  const min = aabb[axisIndex] ?? 0;
  const max = aabb[axisIndex + 3] ?? min;
  center[axisIndex] = min + ((max - min) * clampNumber(offset, 0, 100)) / 100;
  return center;
}

function projectSectionOffset(aabb: number[], axis: SectionAxis, pos: ArrayLike<number>): number {
  const axisIndex = SECTION_AXIS_INDEX[axis];
  const min = aabb[axisIndex] ?? 0;
  const max = aabb[axisIndex + 3] ?? min;
  const range = max - min;
  if (Math.abs(range) < 0.000001) return 50;
  const rawPosition = Number(pos[axisIndex]);
  const position = Number.isFinite(rawPosition) ? rawPosition : min;
  return clampNumber(((position - min) / range) * 100, 0, 100);
}

function nearestSectionAxis(dir?: ArrayLike<number> | null): {
  axis: SectionAxis;
  inverted: boolean;
} {
  if (!dir || dir.length < 3) return { axis: 'z', inverted: false };
  const values = [Number(dir[0]) || 0, Number(dir[1]) || 0, Number(dir[2]) || 0];
  let axis: SectionAxis = 'x';
  let axisIndex = 0;
  for (const candidate of SECTION_AXES) {
    const candidateIndex = SECTION_AXIS_INDEX[candidate];
    if (Math.abs(values[candidateIndex]) > Math.abs(values[axisIndex])) {
      axis = candidate;
      axisIndex = candidateIndex;
    }
  }
  return { axis, inverted: values[axisIndex] < 0 };
}

function chooseModelHomeAabb(viewer: XeokitViewer): number[] | null {
  const scene = viewer.scene as XeokitBoundedScene;
  const sceneAabb = toAabbArray(scene.aabb);
  const sceneDiagonal = aabbDiagonal(sceneAabb);
  if (!sceneAabb || sceneDiagonal <= 0) return null;

  const objects = scene.objects ?? {};
  const sceneCenter = aabbCenter(sceneAabb);
  const rows = Object.keys(objects)
    .map((id) => {
      const aabb = toAabbArray(objects[id]?.aabb);
      const center = aabb ? aabbCenter(aabb) : null;
      const diagonal = aabbDiagonal(aabb);
      const height = aabb ? Math.abs((aabb[4] ?? 0) - (aabb[1] ?? 0)) : 0;
      return {
        id,
        type: viewer.metaScene?.metaObjects?.[id]?.type ?? objects[id]?.type ?? 'unknown',
        aabb,
        center,
        diagonal,
        height,
        verticalRatio: diagonal > 0 ? height / diagonal : 0,
        centerDistance: center
          ? Math.hypot(
              center[0] - sceneCenter[0],
              center[1] - sceneCenter[1],
              center[2] - sceneCenter[2],
            )
          : 0,
      };
    })
    .filter((row) => row.aabb && row.diagonal > 0 && Number.isFinite(row.diagonal));

  const candidates = rows.filter(
    (row) =>
      row.height >= Math.max(sceneDiagonal * 0.01, 10) &&
      row.diagonal >= Math.max(sceneDiagonal * 0.015, 10) &&
      row.verticalRatio >= 0.25 &&
      sceneDiagonal / row.diagonal >= 8,
  );
  if (candidates.length === 0) return null;

  candidates.sort((left, right) => {
    const leftScore =
      left.diagonal / sceneDiagonal + left.verticalRatio - left.centerDistance / sceneDiagonal;
    const rightScore =
      right.diagonal / sceneDiagonal + right.verticalRatio - right.centerDistance / sceneDiagonal;
    return rightScore - leftScore;
  });

  return candidates[0]?.aabb ? expandAabb(candidates[0].aabb, 1.25) : null;
}

function formatObjectPropertyValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function buildObjectPropertyRows(
  selectedObject: { id: string; name: string; type: string } | null,
  modelProperties: Record<string, unknown> | null,
  metaObject?: XeokitMetaObject,
): ObjectPropertyRow[] {
  if (!selectedObject) return [];
  const rows: ObjectPropertyRow[] = [
    { group: 'Object', name: 'Name', value: selectedObject.name },
    { group: 'Object', name: 'Type', value: selectedObject.type },
    { group: 'Object', name: 'ID', value: selectedObject.id },
  ];
  if (metaObject?.originalSystemId) {
    rows.push({ group: 'Object', name: 'Original system ID', value: metaObject.originalSystemId });
  }

  if (modelProperties) {
    for (const [key, value] of Object.entries(modelProperties)) {
      rows.push({ group: 'Metadata', name: key, value: formatObjectPropertyValue(value) });
    }
  }

  for (const propertySet of metaObject?.propertySets ?? []) {
    const group = propertySet.name || propertySet.type || 'Property set';
    for (const property of propertySet.properties ?? []) {
      rows.push({
        group,
        name: property.name || String(property.type ?? 'Property'),
        value: formatObjectPropertyValue(property.value),
      });
    }
  }

  return rows;
}

function countModelTreeNodes(nodes: ModelObjectTreeNode[]): number {
  return nodes.reduce(
    (total, node) => total + 1 + countModelTreeNodes(node.children ?? []),
    0,
  );
}

function collectModelTreeIds(nodes: ModelObjectTreeNode[], ids = new Set<string>()): Set<string> {
  for (const node of nodes) {
    if ((node.children?.length ?? 0) > 0) {
      ids.add(node.id);
      collectModelTreeIds(node.children ?? [], ids);
    }
  }
  return ids;
}

function buildMetaObjectTreeNode(
  metaObject: XeokitMetaObject,
  seen: Set<string>,
  depth = 0,
): ModelObjectTreeNode | null {
  if (!metaObject.id || seen.has(metaObject.id) || depth > 40) return null;
  seen.add(metaObject.id);
  const children = (metaObject.children ?? [])
    .map((child) => buildMetaObjectTreeNode(child, seen, depth + 1))
    .filter((child): child is ModelObjectTreeNode => Boolean(child));
  return {
    id: metaObject.id,
    name: metaObject.name || metaObject.id,
    type: metaObject.type || 'Object',
    ...(children.length > 0 ? { children } : {}),
  };
}

function buildRuntimeModelTree(viewer: XeokitViewer): ModelObjectTreeNode[] {
  const metaObjects = Object.values(viewer.metaScene?.metaObjects ?? {});
  if (metaObjects.length > 0) {
    const seen = new Set<string>();
    const roots = metaObjects
      .filter((metaObject) => !metaObject.parent)
      .map((metaObject) => buildMetaObjectTreeNode(metaObject, seen))
      .filter((node): node is ModelObjectTreeNode => Boolean(node));
    for (const metaObject of metaObjects) {
      if (metaObject.id && !seen.has(metaObject.id)) {
        const node = buildMetaObjectTreeNode(metaObject, seen);
        if (node) roots.push(node);
      }
    }
    if (roots.length > 0) return roots;
  }

  const scene = viewer.scene as XeokitBoundedScene;
  const grouped = new Map<string, ModelObjectTreeNode[]>();
  for (const id of Object.keys(scene.objects ?? {})) {
    const metaObject = viewer.metaScene?.metaObjects?.[id];
    const type = metaObject?.type ?? scene.objects?.[id]?.type ?? 'Object';
    const group = grouped.get(type) ?? [];
    group.push({
      id,
      name: metaObject?.name ?? id,
      type,
    });
    grouped.set(type, group);
  }

  return Array.from(grouped.entries())
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([type, children]) => ({
      id: `type:${type}`,
      name: type,
      type: `${children.length} object${children.length === 1 ? '' : 's'}`,
      children,
    }));
}

export function ModelViewerRuntime({
  preview,
  sourceFile,
  mode,
  progressHighlights = [],
  progressInspector,
  onRetry,
  retrying,
  onPreviewUpdate,
  onObjectSelectionChange,
}: {
  preview: PreviewInfo;
  sourceFile?: FileItem | null;
  mode: ModelWorkspaceMode;
  progressHighlights?: ModelProgressHighlight[];
  progressInspector?: React.ReactNode;
  onRetry?: () => Promise<void>;
  retrying?: boolean;
  onPreviewUpdate?: (preview: PreviewInfo) => void;
  onObjectSelectionChange?: (selection: ModelObjectSelection) => void;
}): JSX.Element {
  const { t, locale } = useI18n();
  const dialog = useDialog();
  const { showToast } = useToast();
  const capabilityContext = useCapabilityContext();
  const canCreateIssues = isCapabilityWritable(capabilityContext.capabilities, 'issues');
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasIdRef = useRef(`dms-model-canvas-${generatedId}`);
  const navCanvasIdRef = useRef(`dms-model-nav-${generatedId}`);
  const sectionOverviewCanvasIdRef = useRef(`dms-model-section-overview-${generatedId}`);
  const viewerRef = useRef<XeokitViewer | null>(null);
  const sectionPlanesPluginRef = useRef<XeokitSectionPlanesPlugin | null>(null);
  const distanceMeasurementsPluginRef = useRef<XeokitDistanceMeasurementsPlugin | null>(null);
  const distanceMeasurementsControlRef = useRef<XeokitDistanceMeasurementsMouseControl | null>(null);
  const sectionPlaneRef = useRef<XeokitSectionPlane | null>(null);
  const sectionPlaneCleanupRef = useRef<(() => void) | null>(null);
  const distanceMeasurementCleanupRef = useRef<(() => void) | null>(null);
  const sectionSyncFrameRef = useRef<number | null>(null);
  const applySectionPlaneRef = useRef<(overrides?: SectionPlaneOverrides) => void>(() => undefined);
  const sectionDirectionRef = useRef<number[]>(calculateSectionDirection('z', false));
  const sectionPositionRef = useRef<number[] | null>(null);
  const modelAabbRef = useRef<number[] | null>(null);
  const homeAabbRef = useRef<number[] | null>(null);
  const selectedObjectRef = useRef<string | null>(null);
  const hoverObjectRef = useRef<string | null>(null);
  const hoverHighlightRef = useRef(DEFAULT_HOVER_HIGHLIGHT);
  const backgroundPresetRef = useRef<ModelBackgroundId>(DEFAULT_MODEL_BACKGROUND);
  const measurePointsRef = useRef<number[][]>([]);
  const measureModeRef = useRef(false);
  const [selectedObject, setSelectedObject] = useState<{
    id: string;
    name: string;
    type: string;
  } | null>(null);
  const [hiddenObjects, setHiddenObjects] = useState<string[]>([]);
  const [isolated, setIsolated] = useState(false);
  const [xrayMode, setXrayMode] = useState(false);
  const [wireframeMode, setWireframeMode] = useState(false);
  const [hoverObject, setHoverObject] = useState<{ id: string; name: string } | null>(null);
  const [hoverHighlight, setHoverHighlight] = useState(DEFAULT_HOVER_HIGHLIGHT);
  const [backgroundPreset, setBackgroundPreset] = useState<ModelBackgroundId>(
    DEFAULT_MODEL_BACKGROUND,
  );
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurement, setMeasurement] = useState<string | null>(null);
  const [modelTreeVisible, setModelTreeVisible] = useState(DEFAULT_MODEL_TREE_VISIBLE);
  const [collapsedTreeIds, setCollapsedTreeIds] = useState<Set<string>>(() => new Set<string>());
  const [runtimeTreeItems, setRuntimeTreeItems] = useState<ModelObjectTreeNode[]>([]);
  const [sectionActive, setSectionActive] = useState(false);
  const [sectionAxis, setSectionAxis] = useState<SectionAxis>(DEFAULT_SECTION_AXIS);
  const [sectionInverted, setSectionInverted] = useState(false);
  const [sectionOffset, setSectionOffset] = useState(DEFAULT_SECTION_OFFSET);
  const [sectionControlVisible, setSectionControlVisible] = useState(
    DEFAULT_SECTION_CONTROL_VISIBLE,
  );
  const [status, setStatus] = useState('Loading converted model...');
  const [error, setError] = useState<string | null>(null);
  const processing = preview.processing as ModelConversionProcessing | undefined;
  const conversion = processing?.modelConversion;
  const conversionStatus =
    conversion?.status ?? (preview.extension === 'xkt' ? 'ready' : 'pending');
  const normalizedConversionStatus = conversionStatus.toLowerCase();
  const modelReady = normalizedConversionStatus === 'ready';
  const conversionFailed = normalizedConversionStatus === 'failed';
  const canRetryConversion =
    !modelReady &&
    Boolean(onRetry) &&
    RETRYABLE_CONVERSION_STATUSES.has(normalizedConversionStatus);
  const modelProperties =
    selectedObject?.id && conversion?.properties ? conversion.properties[selectedObject.id] : null;

  useEffect(() => {
    onObjectSelectionChange?.(selectedObject);
  }, [onObjectSelectionChange, selectedObject]);

  useEffect(() => {
    measureModeRef.current = measureMode;
  }, [measureMode]);

  useEffect(() => {
    if (!modelReady) return undefined;
    const scene = viewerRef.current?.scene as
      | (XeokitViewer['scene'] & {
          setObjectsColorized?: (ids: string[], colorize: number[] | null) => void;
        })
      | undefined;
    if (!scene?.setObjectsColorized) return undefined;

    const touched = new Set<string>();
    for (const highlight of progressHighlights) {
      const objectIds = highlight.objectIds.filter(Boolean);
      if (objectIds.length === 0) continue;
      objectIds.forEach((id) => touched.add(id));
      scene.setObjectsColorized(objectIds, highlight.color);
    }

    return () => {
      const objectIds = Array.from(touched);
      if (objectIds.length > 0) {
        scene.setObjectsColorized?.(objectIds, null);
      }
    };
  }, [modelReady, progressHighlights]);

  useEffect(() => {
    if (mode === 'view') return;
    setModelTreeVisible(true);
  }, [mode]);

  useEffect(() => {
    hoverHighlightRef.current = hoverHighlight;
    if (!hoverHighlight) {
      const viewer = viewerRef.current;
      const objectId = hoverObjectRef.current;
      if (viewer?.scene && objectId && objectId !== selectedObjectRef.current) {
        viewer.scene.setObjectsHighlighted?.([objectId], false);
      }
      hoverObjectRef.current = null;
      setHoverObject(null);
    }
  }, [hoverHighlight]);

  useEffect(() => {
    backgroundPresetRef.current = backgroundPreset;
    applyModelBackground(viewerRef.current, canvasIdRef.current, getModelBackground(backgroundPreset));
  }, [backgroundPreset]);

  useEffect(() => {
    const updateFullscreenState = () => {
      setFullscreenActive(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener('fullscreenchange', updateFullscreenState);
    return () => document.removeEventListener('fullscreenchange', updateFullscreenState);
  }, []);

  useEffect(() => {
    if (modelReady || conversionFailed || !onPreviewUpdate || !preview.workspaceId) {
      return undefined;
    }

    let disposed = false;
    let refreshing = false;
    const refreshPreview = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const res = await api.get(`/files/${preview.fileId}/preview`, {
          params: { workspaceId: preview.workspaceId, versionId: preview.versionId },
        });
        if (!disposed) {
          onPreviewUpdate((res.data?.data ?? res.data) as PreviewInfo);
        }
      } catch {
        // Keep the current conversion status visible; retry visibility follows status.
      } finally {
        refreshing = false;
      }
    };

    const firstPoll = window.setTimeout(() => void refreshPreview(), 2000);
    const interval = window.setInterval(() => void refreshPreview(), 5000);

    return () => {
      disposed = true;
      window.clearTimeout(firstPoll);
      window.clearInterval(interval);
    };
  }, [
    conversionFailed,
    modelReady,
    onPreviewUpdate,
    preview.fileId,
    preview.versionId,
    preview.workspaceId,
  ]);

  const clearHoverObject = useCallback(() => {
    const viewer = viewerRef.current;
    const objectId = hoverObjectRef.current;
    if (viewer?.scene && objectId && objectId !== selectedObjectRef.current) {
      viewer.scene.setObjectsHighlighted?.([objectId], false);
    }
    hoverObjectRef.current = null;
    setHoverObject(null);
  }, []);

  const setHoverTarget = useCallback((objectId: string | null) => {
    const viewer = viewerRef.current;
    if (!viewer?.scene) return;
    const scene = viewer.scene as XeokitBoundedScene;
    const previousId = hoverObjectRef.current;
    if (previousId && previousId !== selectedObjectRef.current && previousId !== objectId) {
      viewer.scene.setObjectsHighlighted?.([previousId], false);
    }

    if (
      !hoverHighlightRef.current ||
      !objectId ||
      objectId === selectedObjectRef.current ||
      !scene.objects?.[objectId]
    ) {
      hoverObjectRef.current = null;
      setHoverObject(null);
      return;
    }

    hoverObjectRef.current = objectId;
    viewer.scene.setObjectsHighlighted?.([objectId], true);
    const metaObject = viewer.metaScene?.metaObjects?.[objectId];
    setHoverObject({ id: objectId, name: metaObject?.name ?? objectId });
  }, []);

  const selectObject = useCallback((objectId: string | null, options?: { flyTo?: boolean }) => {
    const viewer = viewerRef.current;
    if (!viewer?.scene) return;
    const scene = viewer.scene as XeokitBoundedScene;
    const previousId = selectedObjectRef.current;
    if (previousId) {
      viewer.scene.setObjectsHighlighted?.([previousId], false);
    }
    if (hoverObjectRef.current && hoverObjectRef.current !== objectId) {
      viewer.scene.setObjectsHighlighted?.([hoverObjectRef.current], false);
    }
    hoverObjectRef.current = null;
    setHoverObject(null);

    const modelObject = objectId ? scene.objects?.[objectId] : null;
    if (!objectId || !modelObject) {
      selectedObjectRef.current = null;
      setSelectedObject(null);
      return;
    }

    selectedObjectRef.current = objectId;
    viewer.scene.setObjectsHighlighted?.([objectId], true);
    const metaObject = viewer.metaScene?.metaObjects?.[objectId];
    setSelectedObject({
      id: objectId,
      name: metaObject?.name ?? objectId,
      type: metaObject?.type ?? modelObject.type ?? 'Object',
    });

    if (options?.flyTo) {
      const objectAabb = toAabbArray(modelObject.aabb);
      if (objectAabb && aabbDiagonal(objectAabb) > 0) {
        viewer.cameraFlight.flyTo({ aabb: expandAabb(objectAabb, 1.6), fit: true, fitFOV: 35 });
      }
    }
  }, []);

  const resetObjectState = useCallback(() => {
    const viewer = viewerRef.current;
    const selectedId = selectedObjectRef.current;
    if (viewer?.scene && selectedId) {
      viewer.scene.setObjectsHighlighted?.([selectedId], false);
      viewer.scene.setObjectsXRayed?.([selectedId], false);
    }
    setSelectedObject(null);
    selectedObjectRef.current = null;
    hoverObjectRef.current = null;
    setHoverObject(null);
    setHiddenObjects([]);
    setIsolated(false);
    setXrayMode(false);
    setWireframeMode(false);
    setHoverHighlight(DEFAULT_HOVER_HIGHLIGHT);
    hoverHighlightRef.current = DEFAULT_HOVER_HIGHLIGHT;
    setBackgroundPreset(DEFAULT_MODEL_BACKGROUND);
    backgroundPresetRef.current = DEFAULT_MODEL_BACKGROUND;
    setFullscreenActive(false);
    setMeasureMode(false);
    measureModeRef.current = false;
    setMeasurement(null);
    setModelTreeVisible(DEFAULT_MODEL_TREE_VISIBLE);
    measurePointsRef.current = [];
    sectionDirectionRef.current = calculateSectionDirection(DEFAULT_SECTION_AXIS, false);
    sectionPositionRef.current = null;
    setSectionActive(false);
    setSectionAxis(DEFAULT_SECTION_AXIS);
    setSectionInverted(false);
    setSectionOffset(DEFAULT_SECTION_OFFSET);
    setSectionControlVisible(DEFAULT_SECTION_CONTROL_VISIBLE);
    distanceMeasurementsControlRef.current?.deactivate();
    distanceMeasurementsPluginRef.current?.clear();
    setRuntimeTreeItems([]);
    setCollapsedTreeIds(new Set<string>());
  }, []);

  const getModelAabb = useCallback((): number[] | null => {
    const viewer = viewerRef.current;
    if (!viewer) return modelAabbRef.current;
    return modelAabbRef.current ?? toAabbArray((viewer.scene as XeokitBoundedScene).aabb);
  }, []);

  const syncSectionStateFromPlane = useCallback(() => {
    const plane = sectionPlaneRef.current;
    const aabb = getModelAabb();
    if (!plane || !aabb) return;
    const nearest = nearestSectionAxis(plane.dir);
    sectionDirectionRef.current = Array.from(plane.dir)
      .slice(0, 3)
      .map((value) => Number(value));
    sectionPositionRef.current = Array.from(plane.pos)
      .slice(0, 3)
      .map((value) => Number(value));
    setSectionAxis((current) => (current === nearest.axis ? current : nearest.axis));
    setSectionInverted((current) => (current === nearest.inverted ? current : nearest.inverted));
    setSectionOffset((current) => {
      const next = projectSectionOffset(aabb, nearest.axis, plane.pos);
      return Math.abs(current - next) < 0.25 ? current : next;
    });
  }, [getModelAabb]);

  const scheduleSectionStateSync = useCallback(() => {
    if (sectionSyncFrameRef.current !== null) {
      window.cancelAnimationFrame(sectionSyncFrameRef.current);
    }
    sectionSyncFrameRef.current = window.requestAnimationFrame(() => {
      sectionSyncFrameRef.current = null;
      syncSectionStateFromPlane();
    });
  }, [syncSectionStateFromPlane]);

  const bindSectionPlaneState = useCallback(
    (plane: XeokitSectionPlane) => {
      sectionPlaneCleanupRef.current?.();
      const posSub = plane.on?.('pos', scheduleSectionStateSync) ?? null;
      const dirSub =
        plane.on?.('dir', () => {
          sectionDirectionRef.current = Array.from(plane.dir)
            .slice(0, 3)
            .map((value) => Number(value));
          scheduleSectionStateSync();
        }) ?? null;
      sectionPlaneCleanupRef.current = () => {
        plane.off?.(posSub);
        plane.off?.(dirSub);
        sectionPlaneCleanupRef.current = null;
      };
    },
    [scheduleSectionStateSync],
  );

  const applySectionPlane = useCallback(
    (overrides?: SectionPlaneOverrides) => {
      const viewer = viewerRef.current;
      const plugin = sectionPlanesPluginRef.current;
      const aabb = getModelAabb();
      if (!viewer || !plugin || !aabb || !modelReady) return;

      const nextActive = overrides?.active ?? sectionActive;
      const nextAxis = overrides?.axis ?? sectionAxis;
      const nextInverted = overrides?.inverted ?? sectionInverted;
      const nextOffset = overrides?.offset ?? sectionOffset;
      const nextControlVisible = overrides?.controlVisible ?? sectionControlVisible;
      const nextDirection =
        overrides?.direction ??
        sectionDirectionRef.current ??
        calculateSectionDirection(nextAxis, nextInverted);
      const placementChanged =
        overrides?.axis !== undefined ||
        overrides?.offset !== undefined ||
        overrides?.inverted !== undefined ||
        overrides?.position !== undefined;
      const nextPosition =
        overrides?.position ??
        (placementChanged || !sectionPositionRef.current
          ? calculateSectionPosition(aabb, nextAxis, nextOffset)
          : sectionPositionRef.current);

      let plane = sectionPlaneRef.current;
      if (!plane) {
        plane = plugin.createSectionPlane({
          id: `dms-section-${preview.fileId}`,
          pos: nextPosition,
          dir: nextDirection,
          active: nextActive,
        });
        sectionPlaneRef.current = plane;
        bindSectionPlaneState(plane);
      }

      plane.pos = nextPosition;
      plane.dir = nextDirection;
      plane.active = nextActive;
      sectionPositionRef.current = [...nextPosition];
      sectionDirectionRef.current = [...nextDirection];
      if (nextActive && nextControlVisible) {
        plugin.showControl(plane.id);
      } else {
        plugin.hideControl();
      }
    },
    [
      bindSectionPlaneState,
      getModelAabb,
      modelReady,
      preview.fileId,
      sectionActive,
      sectionAxis,
      sectionControlVisible,
      sectionInverted,
      sectionOffset,
    ],
  );

  useEffect(() => {
    applySectionPlaneRef.current = applySectionPlane;
  }, [applySectionPlane]);

  useEffect(() => {
    applySectionPlane();
  }, [applySectionPlane]);

  useEffect(() => {
    if (modelReady) {
      return;
    }
    setStatus(
      conversionFailed
        ? (conversion?.error ?? conversion?.message ?? 'Model conversion failed.')
        : (conversion?.message ?? 'Model conversion is queued.'),
    );
    setError(null);
  }, [conversion?.error, conversion?.message, conversionFailed, modelReady]);

  useEffect(() => {
    if (!modelReady) {
      return undefined;
    }

    let disposed = false;
    let xktModel: {
      on?: (event: string, callback: () => void) => void;
      destroy?: () => void;
    } | null = null;
    let inputHandle: string | null = null;
    let canvasElement: HTMLCanvasElement | null = null;
    let pointerMoveHandler: ((event: PointerEvent) => void) | null = null;
    let pointerLeaveHandler: (() => void) | null = null;

    const loadModel = async () => {
      setStatus('Preparing model...');
      setError(null);
      resetObjectState();
      setRuntimeTreeItems([]);

      try {
        const {
          Viewer,
          XKTLoaderPlugin,
          NavCubePlugin,
          SectionPlanesPlugin,
          FastNavPlugin,
          DistanceMeasurementsPlugin,
          DistanceMeasurementsMouseControl,
        } = await import('@xeokit/xeokit-sdk/dist/xeokit-sdk.es.js');
        const viewer = new Viewer({
          canvasId: canvasIdRef.current,
          transparent: false,
          backgroundColor: [...getModelBackground(backgroundPresetRef.current).rgb],
          backgroundColorFromAmbientLight: false,
          readableGeometryEnabled: true,
          units: 'millimeters',
          saoEnabled: false,
          antialias: false,
          dtxEnabled: true,
          logarithmicDepthBufferEnabled: true,
          numCachedSectionPlanes: 1,
        });
        viewerRef.current = viewer;
        applyModelBackground(viewer, canvasIdRef.current, getModelBackground(backgroundPresetRef.current));
        homeAabbRef.current = null;
        modelAabbRef.current = null;
        sectionPlaneRef.current = null;
        sectionPositionRef.current = null;

        viewer.camera.eye = [-18, 14, 18];
        viewer.camera.look = [0, 0, 0];
        viewer.camera.up = [0, 1, 0];
        viewer.cameraFlight.duration = 0.4;

        new FastNavPlugin(viewer, {
          hideEdges: true,
          hideSAO: true,
          hidePBR: true,
          hideColorTexture: false,
          hideTransparentObjects: false,
          scaleCanvasResolution: true,
          defaultScaleCanvasResolutionFactor: 1,
          scaleCanvasResolutionFactor: 0.65,
          delayBeforeRestore: true,
          delayBeforeRestoreSeconds: 0.35,
        });

        new NavCubePlugin(viewer, {
          canvasId: navCanvasIdRef.current,
          visible: true,
          cameraFly: true,
          cameraFitFOV: 45,
          fitVisible: true,
        });

        sectionPlanesPluginRef.current = new SectionPlanesPlugin(viewer, {
          overviewCanvasId: sectionOverviewCanvasIdRef.current,
          overviewVisible: true,
        });

        const distanceMeasurements = new DistanceMeasurementsPlugin(viewer, {
          container: containerRef.current ?? undefined,
          defaultColor: '#0f6cbd',
          defaultAxisVisible: false,
          defaultLabelsOnWires: true,
          labelMinAxisLength: 8,
          zIndex: 80,
        });
        const distanceMeasurementsControl = new DistanceMeasurementsMouseControl(
          distanceMeasurements,
          {
            snapping: true,
          },
        );
        distanceMeasurementsPluginRef.current = distanceMeasurements;
        distanceMeasurementsControlRef.current = distanceMeasurementsControl;
        const measurementStartSub = distanceMeasurements.on?.('measurementStart', () => {
          setMeasurement('Select second point');
        });
        const measurementEndSub = distanceMeasurements.on?.(
          'measurementEnd',
          (distanceMeasurement: XeokitDistanceMeasurement) => {
            setMeasurement(formatModelDistance(distanceMeasurement.length));
          },
        );
        const measurementCancelSub = distanceMeasurements.on?.('measurementCancel', () => {
          setMeasurement(measureModeRef.current ? 'Select first point' : null);
        });
        distanceMeasurementCleanupRef.current = () => {
          distanceMeasurements.off?.(measurementStartSub);
          distanceMeasurements.off?.(measurementEndSub);
          distanceMeasurements.off?.(measurementCancelSub);
          distanceMeasurementCleanupRef.current = null;
        };
        if (measureModeRef.current) {
          distanceMeasurementsPluginRef.current?.clear();
          distanceMeasurementsControl.activate();
        }

        setStatus('Loading XKT...');
        const xktLoader = new XKTLoaderPlugin(viewer);

        xktModel = xktLoader.load({
          id: preview.fileId,
          src: preview.previewUrl,
          edges: false,
          reuseGeometries: true,
        }) as typeof xktModel;

        xktModel?.on?.('loaded', () => {
          if (disposed) return;
          setStatus('');
          modelAabbRef.current = toAabbArray((viewer.scene as XeokitBoundedScene).aabb);
          homeAabbRef.current = chooseModelHomeAabb(viewer);
          setRuntimeTreeItems(buildRuntimeModelTree(viewer));
          viewer.cameraFlight.jumpTo(
            homeAabbRef.current
              ? { aabb: homeAabbRef.current, fit: true, fitFOV: 45 }
              : { fit: true, fitFOV: 35 },
          );
          applySectionPlaneRef.current?.();
        });
        xktModel?.on?.('error', () => {
          if (disposed) return;
          setStatus('');
          setError('Converted model failed to load.');
        });

        const onMouseClicked = (coords: number[]) => {
          const hit = viewer.scene.pick?.({ canvasPos: coords, pickSurface: true });
          if (measureModeRef.current) {
            if (!hit?.worldPos) {
              setMeasurement('Pick a model surface');
              return;
            }
            const worldPos = Array.from(hit.worldPos)
              .slice(0, 3)
              .map((value) => Number(value));
            const nextPoints = [...measurePointsRef.current, worldPos].slice(-2);
            measurePointsRef.current = nextPoints;
            if (nextPoints.length === 2) {
              const [a, b] = nextPoints;
              const dx = (a[0] ?? 0) - (b[0] ?? 0);
              const dy = (a[1] ?? 0) - (b[1] ?? 0);
              const dz = (a[2] ?? 0) - (b[2] ?? 0);
              setMeasurement(formatModelDistance(Math.sqrt(dx * dx + dy * dy + dz * dz)));
            } else {
              setMeasurement('Select second point');
            }
            return;
          }
          const objectId = hit?.entity?.id ?? null;
          const modelObjectId =
            objectId && (viewer.scene as XeokitBoundedScene).objects?.[objectId] ? objectId : null;
          selectObject(modelObjectId);
        };
        inputHandle = viewer.scene.input?.on?.('mouseclicked', onMouseClicked) ?? null;
        canvasElement = document.getElementById(canvasIdRef.current) as HTMLCanvasElement | null;
        if (canvasElement) {
          pointerMoveHandler = (event: PointerEvent) => {
            if (!hoverHighlightRef.current || measureModeRef.current) {
              clearHoverObject();
              return;
            }
            const rect = canvasElement?.getBoundingClientRect();
            if (!rect) return;
            const hit = viewer.scene.pick?.({
              canvasPos: [event.clientX - rect.left, event.clientY - rect.top],
              pickSurface: false,
            });
            const objectId = hit?.entity?.id ?? null;
            const modelObjectId =
              objectId && (viewer.scene as XeokitBoundedScene).objects?.[objectId]
                ? objectId
                : null;
            setHoverTarget(modelObjectId);
          };
          pointerLeaveHandler = () => clearHoverObject();
          canvasElement.addEventListener('pointermove', pointerMoveHandler);
          canvasElement.addEventListener('pointerleave', pointerLeaveHandler);
        }
      } catch (err) {
        if (disposed) return;
        setError(err instanceof Error ? err.message : 'Model preview failed to load.');
        setStatus('');
      }
    };

    void loadModel();

    return () => {
      disposed = true;
      if (sectionSyncFrameRef.current !== null) {
        window.cancelAnimationFrame(sectionSyncFrameRef.current);
        sectionSyncFrameRef.current = null;
      }
      sectionPlaneCleanupRef.current?.();
      if (inputHandle) {
        viewerRef.current?.scene.input?.off?.(inputHandle);
      }
      if (canvasElement && pointerMoveHandler) {
        canvasElement.removeEventListener('pointermove', pointerMoveHandler);
      }
      if (canvasElement && pointerLeaveHandler) {
        canvasElement.removeEventListener('pointerleave', pointerLeaveHandler);
      }
      xktModel?.destroy?.();
      distanceMeasurementCleanupRef.current?.();
      distanceMeasurementsControlRef.current?.destroy?.();
      distanceMeasurementsControlRef.current = null;
      distanceMeasurementsPluginRef.current?.destroy?.();
      distanceMeasurementsPluginRef.current = null;
      sectionPlanesPluginRef.current?.destroy();
      sectionPlanesPluginRef.current = null;
      sectionPlaneRef.current = null;
      sectionPositionRef.current = null;
      viewerRef.current?.destroy();
      viewerRef.current = null;
      homeAabbRef.current = null;
      modelAabbRef.current = null;
    };
  }, [
    clearHoverObject,
    modelReady,
    preview.fileId,
    preview.previewUrl,
    resetObjectState,
    selectObject,
    setHoverTarget,
  ]);

  const fitModel = () => viewerRef.current?.cameraFlight.flyTo({ fit: true, fitFOV: 35 });
  const resetView = () => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    viewer.camera.eye = [-18, 14, 18];
    viewer.camera.look = [0, 0, 0];
    viewer.camera.up = [0, 1, 0];
    viewer.cameraFlight.flyTo(
      homeAabbRef.current
        ? { aabb: homeAabbRef.current, fit: true, fitFOV: 45 }
        : { fit: true, fitFOV: 35 },
    );
  };
  const resetModelTools = () => {
    const viewer = viewerRef.current;
    const objectIds = Object.keys(viewer?.scene.objects ?? {});

    if (viewer?.scene && objectIds.length > 0) {
      viewer.scene.setObjectsHighlighted?.(objectIds, false);
      viewer.scene.setObjectsVisible?.(objectIds, true);
      viewer.scene.setObjectsXRayed?.(objectIds, false);
      viewer.scene.setObjectsEdges?.(objectIds, false);
    }

    selectedObjectRef.current = null;
    hoverObjectRef.current = null;
    setSelectedObject(null);
    setHoverObject(null);
    setHiddenObjects([]);
    setIsolated(false);
    setXrayMode(false);
    setWireframeMode(false);
    setHoverHighlight(DEFAULT_HOVER_HIGHLIGHT);
    hoverHighlightRef.current = DEFAULT_HOVER_HIGHLIGHT;

    setMeasureMode(false);
    measureModeRef.current = false;
    measurePointsRef.current = [];
    distanceMeasurementsControlRef.current?.deactivate();
    distanceMeasurementsControlRef.current?.reset?.();
    distanceMeasurementsPluginRef.current?.clear();
    setMeasurement(null);

    sectionDirectionRef.current = calculateSectionDirection(DEFAULT_SECTION_AXIS, false);
    sectionPositionRef.current = null;
    setSectionActive(false);
    setSectionAxis(DEFAULT_SECTION_AXIS);
    setSectionInverted(false);
    setSectionOffset(DEFAULT_SECTION_OFFSET);
    setSectionControlVisible(DEFAULT_SECTION_CONTROL_VISIBLE);
    applySectionPlane({
      active: false,
      axis: DEFAULT_SECTION_AXIS,
      inverted: false,
      offset: DEFAULT_SECTION_OFFSET,
      direction: sectionDirectionRef.current,
      position: undefined,
      controlVisible: DEFAULT_SECTION_CONTROL_VISIBLE,
    });

    setBackgroundPreset(DEFAULT_MODEL_BACKGROUND);
    backgroundPresetRef.current = DEFAULT_MODEL_BACKGROUND;
    applyModelBackground(viewer ?? null, canvasIdRef.current, getModelBackground(DEFAULT_MODEL_BACKGROUND));

    setModelTreeVisible(DEFAULT_MODEL_TREE_VISIBLE);
    setCollapsedTreeIds(new Set<string>());

    if (document.fullscreenElement === containerRef.current) {
      document.exitFullscreen().catch(() => undefined);
    }

    resetView();
  };
  const hideSelected = () => {
    const viewer = viewerRef.current;
    const objectId = selectedObjectRef.current;
    if (!viewer || !objectId) return;
    viewer.scene.setObjectsHighlighted?.([objectId], false);
    viewer.scene.setObjectsVisible?.([objectId], false);
    selectedObjectRef.current = null;
    setSelectedObject(null);
    setHiddenObjects((items) => Array.from(new Set([...items, objectId])));
  };
  const showAll = () => {
    const viewer = viewerRef.current;
    if (!viewer || hiddenObjects.length === 0) return;
    viewer.scene.setObjectsVisible?.(hiddenObjects, true);
    setHiddenObjects([]);
    setIsolated(false);
  };
  const isolateSelected = () => {
    const viewer = viewerRef.current;
    const objectId = selectedObjectRef.current;
    if (!viewer || !objectId) return;
    const objectIds = Object.keys(viewer.scene.objects ?? {});
    const others = objectIds.filter((id) => id !== objectId);
    viewer.scene.setObjectsVisible?.(others, false);
    viewer.scene.setObjectsVisible?.([objectId], true);
    setHiddenObjects(others);
    setIsolated(true);
  };
  const toggleXray = () => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const objectIds = Object.keys(viewer.scene.objects ?? {});
    const next = !xrayMode;
    viewer.scene.setObjectsXRayed?.(objectIds, next);
    setXrayMode(next);
  };
  const toggleWireframe = () => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const objectIds = Object.keys(viewer.scene.objects ?? {});
    const next = !wireframeMode;
    viewer.scene.setObjectsEdges?.(objectIds, next);
    setWireframeMode(next);
  };
  const toggleMeasure = () => {
    const next = !measureMode;
    setMeasureMode(next);
    measureModeRef.current = next;
    measurePointsRef.current = [];
    clearHoverObject();
    if (next) {
      distanceMeasurementsPluginRef.current?.clear();
      distanceMeasurementsControlRef.current?.activate();
    } else {
      distanceMeasurementsControlRef.current?.deactivate();
    }
    setMeasurement(next ? 'Select first point' : null);
  };
  const activateSelectMode = () => {
    setMeasureMode(false);
    measureModeRef.current = false;
    measurePointsRef.current = [];
    distanceMeasurementsControlRef.current?.deactivate();
    setMeasurement(null);
  };
  const saveViewpoint = () => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const payload = {
      eye: viewer.camera?.eye,
      look: viewer.camera?.look,
      up: viewer.camera?.up,
      selectedObjectId: selectedObjectRef.current,
      wireframeMode,
      xrayMode,
    };
    window.localStorage.setItem(`dms-viewpoint:${preview.fileId}`, JSON.stringify(payload));
    showToast({ tone: 'success', title: 'Viewpoint saved' });
  };
  const restoreViewpoint = () => {
    const viewer = viewerRef.current;
    const raw = window.localStorage.getItem(`dms-viewpoint:${preview.fileId}`);
    if (!viewer || !raw) return;
    try {
      const payload = JSON.parse(raw) as { eye?: number[]; look?: number[]; up?: number[] };
      if (payload.eye) viewer.camera.eye = payload.eye;
      if (payload.look) viewer.camera.look = payload.look;
      if (payload.up) viewer.camera.up = payload.up;
    } catch {
      showToast({ tone: 'error', title: 'Viewpoint restore failed' });
    }
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
      return;
    }
    containerRef.current?.requestFullscreen?.().catch(() => undefined);
  };
  const setModelBackground = (backgroundId: ModelBackgroundId) => {
    setBackgroundPreset(backgroundId);
    applyModelBackground(viewerRef.current, canvasIdRef.current, getModelBackground(backgroundId));
  };
  const createObjectIssue = async () => {
    const workspaceId = preview.workspaceId || sourceFile?.workspaceId;
    const objectId = selectedObjectRef.current;
    if (!workspaceId || !objectId || !canCreateIssues) return;
    const viewer = viewerRef.current;
    const values = await dialog.prompt({
      title: t(locale, 'cde.createModelIssue'),
      description: t(locale, 'cde.createAnIssueLinkedToTheSelected3DObjectAndCurrentCamera'),
      submitLabel: t(locale, 'cde.create'),
      fields: [
        { name: 'title', label: t(locale, 'cde.title'), required: true },
        { name: 'description', label: t(locale, 'transmittal.description'), required: true },
      ],
    });
    if (!values) return;
    try {
      await api.post('/issues', {
        workspaceId,
        targetType: 'model_object',
        targetId: preview.fileId,
        title: values.title.trim(),
        description: values.description.trim(),
        locations: [
          {
            locationType: '3d_object',
            objectId,
            cameraState: {
              eye: viewer?.camera?.eye,
              look: viewer?.camera?.look,
              up: viewer?.camera?.up,
            },
            metadataJson: {
              fileName: preview.fileName,
              objectName: selectedObject?.name,
              objectType: selectedObject?.type,
            },
          },
        ],
      });
      showToast({ tone: 'success', title: t(locale, 'cde.modelIssueCreated') });
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.issueFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.failedToCreateIssue'),
      });
    }
  };

  const setSectionEnabled = (active: boolean) => {
    setSectionActive(active);
    applySectionPlane({ active });
  };

  const setSectionAxisFromUi = (axis: SectionAxis) => {
    const direction = calculateSectionDirection(axis, sectionInverted);
    sectionDirectionRef.current = direction;
    setSectionAxis(axis);
    applySectionPlane({ axis, direction });
  };

  const setSectionInvertedFromUi = () => {
    const inverted = !sectionInverted;
    const direction = calculateSectionDirection(sectionAxis, inverted);
    sectionDirectionRef.current = direction;
    setSectionInverted(inverted);
    applySectionPlane({ inverted, direction });
  };

  const setSectionOffsetFromUi = (offset: number) => {
    const nextOffset = clampNumber(offset, 0, 100);
    setSectionOffset(nextOffset);
    applySectionPlane({ offset: nextOffset });
  };

  const setSectionControlVisibleFromUi = () => {
    const controlVisible = !sectionControlVisible;
    setSectionControlVisible(controlVisible);
    applySectionPlane({ controlVisible });
  };

  const clearSection = () => {
    setSectionActive(false);
    setSectionOffset(50);
    sectionPositionRef.current = null;
    applySectionPlane({ active: false, offset: 50, position: undefined });
  };

  const clearMeasurements = () => {
    distanceMeasurementsPluginRef.current?.clear();
    measurePointsRef.current = [];
    setMeasurement(measureModeRef.current ? 'Select first point' : null);
  };

  const treeItems = runtimeTreeItems.length > 0 ? runtimeTreeItems : (conversion?.objectTree ?? []);
  const treeNodeCount = countModelTreeNodes(treeItems);
  const selectedMetaObject = selectedObject?.id
    ? viewerRef.current?.metaScene?.metaObjects?.[selectedObject.id]
    : undefined;
  const objectPropertyRows = buildObjectPropertyRows(
    selectedObject,
    modelProperties ?? null,
    selectedMetaObject,
  );
  const toggleTreeNode = (id: string) => {
    setCollapsedTreeIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };
  const collapseAllTreeNodes = () => setCollapsedTreeIds(collectModelTreeIds(treeItems));
  const expandAllTreeNodes = () => setCollapsedTreeIds(new Set<string>());
  const inspectorVisible = modelTreeVisible || mode !== 'view';

  return (
    <div
      ref={containerRef}
      className={clsx(
        'relative grid h-full w-full bg-slate-950',
        inspectorVisible ? 'lg:grid-cols-[minmax(0,1fr)_auto]' : 'lg:grid-cols-1',
      )}
      style={{ backgroundColor: getModelBackground(backgroundPreset).css }}
    >
      <div className="relative min-h-0">
        <canvas
          id={canvasIdRef.current}
          className={clsx('h-full w-full', measureMode ? 'cursor-crosshair' : 'cursor-grab')}
          title="Left drag to orbit, middle mouse or Shift drag to pan, mouse wheel to zoom, click to select."
        />
        <canvas
          id={navCanvasIdRef.current}
          className="absolute bottom-4 right-4 h-32 w-32 rounded bg-white/80 shadow"
        />
        <canvas
          id={sectionOverviewCanvasIdRef.current}
          className={clsx(
            'absolute bottom-40 right-4 h-28 w-28 rounded border border-slate-600 bg-slate-950/70 shadow transition-opacity',
            sectionActive ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
        />
        <div className="absolute right-3 top-3 z-10">
          <button
            type="button"
            onClick={toggleFullscreen}
            disabled={!modelReady}
            title={fullscreenActive ? 'Exit fullscreen' : 'Enter fullscreen'}
            aria-label={fullscreenActive ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="flex items-center gap-2 rounded border border-slate-800 bg-slate-950/40 px-2 py-1.5 text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {fullscreenActive ? <MinimizeIcon size={14} /> : <MaximizeIcon size={14} />}
          </button>
        </div>
        <div className="absolute left-3 top-3 z-10 flex max-h-[calc(100%-1.5rem)] w-44 flex-col gap-2 overflow-y-auto pr-1">
          <ModelToolGroup label={t(locale, 'common.view')}>
            <ModelToolButton
              label={t(locale, 'viewer.select')}
              title="Select object"
              onClick={activateSelectMode}
              active={!measureMode}
              disabled={!modelReady}
            >
              <TargetIcon size={13} />
            </ModelToolButton>
            <ModelToolButton label={t(locale, 'viewer.homeView')} title="Home view" onClick={resetView} disabled={!modelReady}>
              <HomeIcon size={13} />
            </ModelToolButton>
            <ModelToolButton label={t(locale, 'viewer.fitView')} title="Fit to view" onClick={fitModel} disabled={!modelReady}>
              <TargetIcon size={13} />
            </ModelToolButton>
            <ModelToolButton
              label={t(locale, 'viewer.reset')}
              title="Reset model tools"
              onClick={resetModelTools}
              disabled={!modelReady}
            >
              <RefreshIcon size={13} />
            </ModelToolButton>
            <ModelToolButton
              label={fullscreenActive ? t(locale, 'viewer.exitFullScreen') : t(locale, 'viewer.fullScreen')}
              title="Full screen"
              onClick={toggleFullscreen}
              disabled={!modelReady}
              active={fullscreenActive}
            >
              {fullscreenActive ? <MinimizeIcon size={13} /> : <MaximizeIcon size={13} />}
            </ModelToolButton>
          </ModelToolGroup>

          {mode !== 'progress' && (
            <ModelToolGroup label={t(locale, 'viewer.inspect')}>
              <ModelToolButton
                label={measureMode ? 'Measuring' : t(locale, 'viewer.measure')}
                title="Measure distance between two picked points"
                onClick={toggleMeasure}
                disabled={!modelReady}
                active={measureMode}
              >
                <TargetIcon size={13} />
              </ModelToolButton>
              <ModelToolButton
                label={sectionActive ? 'Section on' : t(locale, 'viewer.section')}
                title="Section view / clipping plane"
                onClick={() => setSectionEnabled(!sectionActive)}
                disabled={!modelReady}
                active={sectionActive}
              >
                <GridIcon size={13} />
              </ModelToolButton>
              <ModelToolButton
                label={modelTreeVisible ? 'Tree on' : t(locale, 'viewer.tree')}
                title="Show model tree and object details"
                onClick={() => setModelTreeVisible((value) => !value)}
                disabled={!modelReady}
                active={modelTreeVisible}
              >
                <ListIcon size={13} />
              </ModelToolButton>
              <ModelToolButton
                label={t(locale, 'viewer.clearMeasure')}
                title="Clear distance measurements"
                onClick={clearMeasurements}
                disabled={!modelReady || (!measurement && !measureMode)}
              >
                <XIcon size={13} />
              </ModelToolButton>
            </ModelToolGroup>
          )}

          <ModelToolGroup label="Visibility">
            <ModelToolButton
              label="Hide"
              title="Hide selected object"
              onClick={hideSelected}
              disabled={!selectedObject}
            >
              <EyeOffIcon size={13} />
            </ModelToolButton>
            <ModelToolButton
              label={isolated ? 'Isolated' : 'Isolate'}
              title="Isolate selected object"
              onClick={isolateSelected}
              disabled={!selectedObject}
              active={isolated}
            >
              <TargetIcon size={13} />
            </ModelToolButton>
            <ModelToolButton
              label="Show all"
              title="Show hidden objects"
              onClick={showAll}
              disabled={hiddenObjects.length === 0}
            >
              <EyeIcon size={13} />
            </ModelToolButton>
            <ModelToolButton
              label={wireframeMode ? 'Edges on' : 'Edges'}
              title="Toggle wireframe/edges"
              onClick={toggleWireframe}
              disabled={!modelReady}
              active={wireframeMode}
            >
              <FileTextIcon size={13} />
            </ModelToolButton>
            <ModelToolButton
              label={xrayMode ? 'X-ray on' : 'X-ray'}
              title="Toggle transparent x-ray"
              onClick={toggleXray}
              disabled={!modelReady}
              active={xrayMode}
            >
              <EyeIcon size={13} />
            </ModelToolButton>
            <ModelToolButton
              label={hoverHighlight ? 'Hover on' : 'Hover'}
              title="Toggle hover highlight"
              onClick={() => setHoverHighlight((value) => !value)}
              disabled={!modelReady}
              active={hoverHighlight}
            >
              <EyeIcon size={13} />
            </ModelToolButton>
            <div className="grid grid-cols-3 gap-1">
              {MODEL_BACKGROUNDS.map((background) => (
                <button
                  key={background.id}
                  type="button"
                  title={background.title}
                  aria-label={background.title}
                  aria-pressed={backgroundPreset === background.id}
                  onClick={() => setModelBackground(background.id)}
                  disabled={!modelReady}
                  className={clsx(
                    'dms-focus inline-flex h-7 items-center justify-center rounded border text-[11px] font-semibold transition-colors',
                    backgroundPreset === background.id
                      ? 'border-sky-300 bg-sky-500/20 text-sky-50'
                      : 'border-slate-600 bg-slate-900/80 text-white hover:bg-slate-800',
                    !modelReady && 'cursor-not-allowed opacity-50',
                  )}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-slate-400"
                    style={{ backgroundColor: background.css }}
                  />
                </button>
              ))}
            </div>
          </ModelToolGroup>

          {mode === 'coordinate' && (
            <ModelToolGroup label="Coordinate">
              {canCreateIssues && (
                <ModelToolButton
                  label={t(locale, 'cde.issue')}
                  title={t(locale, 'cde.createIssueForSelectedObject')}
                  onClick={createObjectIssue}
                  disabled={!selectedObject}
                >
                  <CheckIcon size={13} />
                </ModelToolButton>
              )}
              <ModelToolButton label="Snapshot" title="Save current viewpoint" onClick={saveViewpoint} disabled={!modelReady}>
                <CheckIcon size={13} />
              </ModelToolButton>
              <ModelToolButton label="Viewpoint" title="Restore saved viewpoint" onClick={restoreViewpoint} disabled={!modelReady}>
                <RefreshIcon size={13} />
              </ModelToolButton>
            </ModelToolGroup>
          )}

          {mode === 'progress' && (
            <ModelToolGroup label="Progress">
              <ModelToolButton
                label={modelTreeVisible ? 'Inspector on' : 'Inspector'}
                title="Show progress inspector"
                onClick={() => setModelTreeVisible((value) => !value)}
                disabled={!modelReady}
                active={inspectorVisible}
              >
                <ListIcon size={13} />
              </ModelToolButton>
              <ModelToolButton label="Snapshot" title="Save current viewpoint" onClick={saveViewpoint} disabled={!modelReady}>
                <CheckIcon size={13} />
              </ModelToolButton>
            </ModelToolGroup>
          )}
        </div>
        {hoverObject && !measureMode && (
          <div className="absolute bottom-4 left-3 rounded-md border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs font-semibold text-white">
            Hover: {hoverObject.name}
          </div>
        )}
        {measurement && (
          <div className="absolute bottom-4 left-3 rounded-md border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs font-semibold text-white">
            {measurement}
          </div>
        )}
        {status && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 px-6 text-center text-sm text-white">
            <div>
              <p>{status}</p>
              {canRetryConversion && (
                <button
                  type="button"
                  onClick={() => void onRetry?.()}
                  disabled={retrying}
                  className="mt-3 rounded-md border border-slate-500 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {retrying ? 'Retrying...' : 'Retry conversion'}
                </button>
              )}
            </div>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 px-6 text-center">
            <div className="rounded bg-white px-4 py-3 text-sm text-red-700 shadow">{error}</div>
          </div>
        )}
      </div>
      {inspectorVisible && (
        <aside className="flex min-h-0 w-full flex-col border-l border-slate-800 bg-slate-900 text-slate-100 lg:w-[620px] 2xl:w-[720px]">
          <div className="border-b border-slate-800 p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{preview.fileName}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {formatBytes(preview.sizeBytes)} - {preview.extension.toUpperCase()} -{' '}
                  {conversionStatus}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModelTreeVisible(false)}
                className="dms-focus inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800"
                aria-label="Hide model tree"
                title="Hide model tree"
              >
                <XIcon size={13} />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 border-b border-slate-800 p-3 text-xs">
            <ModelInfo
              label="Uploaded"
              value={preview.uploadedAt ? formatDate(preview.uploadedAt) : 'Unknown'}
            />
            <ModelInfo label="Uploader" value={preview.uploadedBy ?? 'Unknown'} />
            <ModelInfo
              label="Antivirus"
              value={preview.antivirusScanStatus ?? sourceFile?.antivirusScanStatus ?? 'unknown'}
            />
            <ModelInfo label="Format" value={conversion?.format ?? preview.extension} />
            <ModelInfo
              label="IFC schema"
              value={
                conversion?.sourceSchema?.raw ??
                (preview.extension === 'ifc' ? (modelReady ? 'Unknown' : 'Detecting') : 'N/A')
              }
            />
            <ModelInfo label="Objects" value={treeNodeCount > 0 ? String(treeNodeCount) : 'Pending'} />
          </div>
          {mode === 'progress' ? (
            <div className="min-h-0 flex-1 overflow-auto p-3">{progressInspector}</div>
          ) : (
            <>
          <div className="border-b border-slate-800 p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Section view
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {sectionActive
                    ? `Clipping plane ${sectionAxis.toUpperCase()} ${sectionOffset.toFixed(0)}%`
                    : 'Off'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSectionEnabled(!sectionActive)}
                disabled={!modelReady}
                className={clsx(
                  'dms-focus h-8 rounded-md border px-3 text-xs font-semibold transition-colors',
                  sectionActive
                    ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                    : 'border-slate-700 bg-slate-950/40 text-slate-300 hover:bg-slate-800',
                  !modelReady && 'cursor-not-allowed opacity-50',
                )}
              >
                {sectionActive ? 'On' : 'Off'}
              </button>
            </div>
            {sectionActive && (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-3 overflow-hidden rounded-md border border-slate-700">
                  {SECTION_AXES.map((axis) => (
                    <button
                      key={axis}
                      type="button"
                      onClick={() => setSectionAxisFromUi(axis)}
                      className={clsx(
                        'dms-focus h-8 text-xs font-semibold uppercase transition-colors',
                        sectionAxis === axis
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-950/40 text-slate-300 hover:bg-slate-800',
                      )}
                    >
                      {axis}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={sectionOffset}
                  onChange={(event) => setSectionOffsetFromUi(Number(event.currentTarget.value))}
                  className="w-full accent-sky-500"
                  aria-label="Section position"
                />
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={setSectionInvertedFromUi}
                    className="dms-focus h-8 rounded-md border border-slate-700 bg-slate-950/40 px-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                  >
                    Flip
                  </button>
                  <button
                    type="button"
                    onClick={setSectionControlVisibleFromUi}
                    className={clsx(
                      'dms-focus h-8 rounded-md border px-2 text-xs font-semibold transition-colors',
                      sectionControlVisible
                        ? 'border-sky-500/70 bg-sky-500/10 text-sky-100'
                        : 'border-slate-700 bg-slate-950/40 text-slate-300 hover:bg-slate-800',
                    )}
                  >
                    Gizmo
                  </button>
                  <button
                    type="button"
                    onClick={clearSection}
                    className="dms-focus h-8 rounded-md border border-slate-700 bg-slate-950/40 px-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                  >
                    Reset
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-3 xl:overflow-hidden">
            <div className="grid gap-3 xl:h-full xl:min-h-0 xl:grid-cols-[minmax(260px,0.95fr)_minmax(300px,1.05fr)]">
            <section className="order-2 min-h-0 xl:order-1 xl:overflow-auto">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Model tree
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {treeNodeCount > 0 ? `${treeNodeCount} nodes` : 'No tree data'}
                  </p>
                </div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={expandAllTreeNodes}
                    disabled={treeItems.length === 0}
                    className="dms-focus h-7 rounded border border-slate-700 px-2 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Expand
                  </button>
                  <button
                    type="button"
                    onClick={collapseAllTreeNodes}
                    disabled={treeItems.length === 0}
                    className="dms-focus h-7 rounded border border-slate-700 px-2 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Collapse
                  </button>
                </div>
              </div>
              {treeItems.length > 0 ? (
                <ModelTreeView
                  nodes={treeItems}
                  collapsedIds={collapsedTreeIds}
                  selectedObjectId={selectedObject?.id ?? null}
                  onToggleNode={toggleTreeNode}
                  onSelectObject={(objectId) => selectObject(objectId, { flyTo: true })}
                />
              ) : (
                <p className="mt-2 rounded-md border border-dashed border-slate-700 px-3 py-4 text-sm text-slate-400">
                  Structure metadata is not available
                </p>
              )}
            </section>
            <section className="order-1 flex min-h-0 flex-col border-b border-slate-800 pb-3 xl:order-2 xl:border-b-0 xl:border-l xl:pb-0 xl:pl-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Object details
                  </p>
                  <p className="mt-1 truncate text-[11px] text-slate-500">
                    {selectedObject ? selectedObject.name : 'No object selected'}
                  </p>
                </div>
              </div>
              {selectedObject ? (
                <div className="mt-2 flex min-h-0 flex-1 flex-col rounded-md border border-slate-700 bg-slate-950/40 p-3">
                  <ObjectPropertiesTable rows={objectPropertyRows} />
                  {canCreateIssues && (
                    <button
                      type="button"
                      className="mt-3 w-full rounded-md border border-sky-500/60 px-3 py-2 text-xs font-semibold text-sky-100 hover:bg-sky-500/10"
                      onClick={createObjectIssue}
                    >
                      {t(locale, 'cde.createIssueForObject')}
                    </button>
                  )}
                </div>
              ) : (
                <p className="mt-2 rounded-md border border-dashed border-slate-700 px-3 py-4 text-sm text-slate-400">
                  Select an object from the model or tree
                </p>
              )}
            </section>
            </div>
          </div>
            </>
          )}
        </aside>
      )}
    </div>
  );
}

function ModelToolGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <div className="rounded-md border border-slate-700 bg-slate-950/80 p-1.5 shadow-lg">
      <p className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
        {label}
      </p>
      <div className="grid gap-1">{children}</div>
    </div>
  );
}

function ModelToolButton({
  label,
  title,
  disabled,
  active,
  onClick,
  children,
}: {
  label: string;
  title: string;
  disabled?: boolean;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'dms-focus inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs font-semibold transition-colors',
        disabled
          ? 'cursor-not-allowed border-slate-600 bg-slate-900/70 text-slate-300'
          : active
            ? 'cursor-pointer border-sky-300 bg-sky-500/20 text-sky-50 hover:bg-sky-500/30'
          : 'cursor-pointer border-slate-600 bg-slate-900/80 text-white hover:bg-slate-800',
      )}
    >
      {children}
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

function ModelTreeView({
  nodes,
  collapsedIds,
  selectedObjectId,
  onToggleNode,
  onSelectObject,
}: {
  nodes: ModelObjectTreeNode[];
  collapsedIds: Set<string>;
  selectedObjectId: string | null;
  onToggleNode: (id: string) => void;
  onSelectObject: (id: string) => void;
}): JSX.Element {
  return (
    <ul className="mt-2 space-y-1">
      {nodes.map((node) => (
        <ModelTreeNodeRow
          key={node.id}
          node={node}
          level={0}
          collapsedIds={collapsedIds}
          selectedObjectId={selectedObjectId}
          onToggleNode={onToggleNode}
          onSelectObject={onSelectObject}
        />
      ))}
    </ul>
  );
}

function ModelTreeNodeRow({
  node,
  level,
  collapsedIds,
  selectedObjectId,
  onToggleNode,
  onSelectObject,
}: {
  node: ModelObjectTreeNode;
  level: number;
  collapsedIds: Set<string>;
  selectedObjectId: string | null;
  onToggleNode: (id: string) => void;
  onSelectObject: (id: string) => void;
}): JSX.Element {
  const children = node.children ?? [];
  const hasChildren = children.length > 0;
  const collapsed = collapsedIds.has(node.id);
  const selected = selectedObjectId === node.id;
  const selectable = !node.id.startsWith('type:');

  return (
    <li>
      <div
        className={clsx(
          'flex min-w-0 items-center gap-1 rounded-md border px-1.5 py-1 transition-colors',
          selected
            ? 'border-sky-400 bg-sky-500/20 text-sky-50'
            : 'border-transparent text-slate-200 hover:border-slate-700 hover:bg-slate-800/80',
        )}
        style={{ paddingLeft: `${Math.min(level, 8) * 10 + 6}px` }}
      >
        <button
          type="button"
          onClick={() => hasChildren && onToggleNode(node.id)}
          disabled={!hasChildren}
          className={clsx(
            'dms-focus inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400',
            hasChildren ? 'hover:bg-slate-700 hover:text-white' : 'cursor-default opacity-30',
          )}
          aria-label={collapsed ? `Expand ${node.name ?? node.id}` : `Collapse ${node.name ?? node.id}`}
          title={collapsed ? 'Expand' : 'Collapse'}
        >
          {hasChildren ? (
            collapsed ? (
              <ChevronRightIcon size={13} />
            ) : (
              <ChevronDownIcon size={13} />
            )
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
          )}
        </button>
        <button
          type="button"
          onClick={() => selectable && onSelectObject(node.id)}
          disabled={!selectable}
          className={clsx(
            'dms-focus min-w-0 flex-1 rounded px-1 py-0.5 text-left',
            selectable ? 'cursor-pointer' : 'cursor-default',
          )}
        >
          <span className="block truncate text-xs font-semibold">{node.name || node.id}</span>
          <span className="block truncate text-[11px] text-slate-500">{node.type || node.id}</span>
        </button>
      </div>
      {hasChildren && !collapsed && (
        <ul className="mt-1 space-y-1">
          {children.map((child) => (
            <ModelTreeNodeRow
              key={child.id}
              node={child}
              level={level + 1}
              collapsedIds={collapsedIds}
              selectedObjectId={selectedObjectId}
              onToggleNode={onToggleNode}
              onSelectObject={onSelectObject}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function ObjectPropertiesTable({ rows }: { rows: ObjectPropertyRow[] }): JSX.Element {
  if (rows.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-slate-700 px-3 py-4 text-sm text-slate-400">
        No object properties available
      </p>
    );
  }

  return (
    <div className="max-h-80 min-h-0 flex-1 overflow-auto rounded border border-slate-800 xl:max-h-none">
      <table className="w-full table-fixed text-left text-xs">
        <thead className="sticky top-0 bg-slate-950 text-[11px] uppercase tracking-wide text-slate-500">
          <tr>
            <th className="w-[28%] px-2 py-2 font-semibold">Group</th>
            <th className="w-[32%] px-2 py-2 font-semibold">Property</th>
            <th className="px-2 py-2 font-semibold">Value</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800">
          {rows.map((row, index) => (
            <tr key={`${row.group}-${row.name}-${index}`} className="align-top">
              <td className="break-words px-2 py-2 text-slate-400">{row.group}</td>
              <td className="break-words px-2 py-2 font-medium text-slate-200">{row.name}</td>
              <td className="break-words px-2 py-2 text-slate-300">{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ModelInfo({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="min-w-0 rounded border border-slate-800 bg-slate-950/40 px-2 py-1.5">
      <p className="truncate text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-0.5 truncate font-semibold text-slate-200">{value}</p>
    </div>
  );
}
