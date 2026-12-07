import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import DxfParser, { type IDxf, type IEntity, type IPoint } from 'dxf-parser';
import { AlertTriangleIcon, DownloadIcon, RefreshIcon, TargetIcon } from './icons';
import type { PreviewInfo } from '../lib/types';

const DWGDXF_WASM_BASE = '/vendor/dwgdxf/wasm';

type CadPoint = { x: number; y: number };
type CadBounds = { minX: number; minY: number; maxX: number; maxY: number };
type CadView = { scale: number; offsetX: number; offsetY: number };
type CadTransform = {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
};
type CadLayer = {
  name: string;
  count: number;
  color: string;
  visible: boolean;
};
type CadLinePrimitive = {
  type: 'line';
  points: CadPoint[];
  color: string;
  layer: string;
};
type CadCirclePrimitive = {
  type: 'circle';
  center: CadPoint;
  radius: number;
  color: string;
  layer: string;
};
type CadArcPrimitive = {
  type: 'arc';
  center: CadPoint;
  radius: number;
  startAngle: number;
  endAngle: number;
  color: string;
  layer: string;
};
type CadTextPrimitive = {
  type: 'text';
  point: CadPoint;
  text: string;
  height: number;
  rotation: number;
  color: string;
  layer: string;
};
type CadPrimitive = CadLinePrimitive | CadCirclePrimitive | CadArcPrimitive | CadTextPrimitive;
type CadDrawing = {
  primitives: CadPrimitive[];
  bounds: CadBounds;
  layers: CadLayer[];
  entityCount: number;
  sourceFormat: 'dwg' | 'dxf';
};
type DxfEntity = IEntity & Record<string, unknown>;

const CAD_COLORS: Record<number, string> = {
  1: '#ef4444',
  2: '#f59e0b',
  3: '#22c55e',
  4: '#06b6d4',
  5: '#2563eb',
  6: '#d946ef',
  7: '#111827',
  8: '#64748b',
  9: '#94a3b8',
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function getNumber(entity: Record<string, unknown>, key: string, fallback = 0): number {
  const value = entity[key];
  return isFiniteNumber(value) ? value : fallback;
}

function toCadPoint(value: unknown): CadPoint | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const x = record.x;
  const y = record.y;
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) return null;
  return { x, y };
}

function getPoint(entity: Record<string, unknown>, key: string): CadPoint | null {
  return toCadPoint(entity[key]);
}

function getVertices(entity: Record<string, unknown>): CadPoint[] {
  const vertices = entity.vertices;
  if (!Array.isArray(vertices)) return [];
  return vertices.map(toCadPoint).filter((point): point is CadPoint => point !== null);
}

function degreesToRadians(value: number): number {
  return (value * Math.PI) / 180;
}

function transformPoint(point: CadPoint, transform: CadTransform): CadPoint {
  const scaledX = point.x * transform.scaleX;
  const scaledY = point.y * transform.scaleY;
  const cos = Math.cos(transform.rotation);
  const sin = Math.sin(transform.rotation);
  return {
    x: scaledX * cos - scaledY * sin + transform.x,
    y: scaledX * sin + scaledY * cos + transform.y,
  };
}

function transformRadius(radius: number, transform: CadTransform): number {
  return Math.abs(radius * ((Math.abs(transform.scaleX) + Math.abs(transform.scaleY)) / 2));
}

function composeTransform(parent: CadTransform, child: CadTransform): CadTransform {
  const origin = transformPoint({ x: child.x, y: child.y }, parent);
  return {
    x: origin.x,
    y: origin.y,
    scaleX: parent.scaleX * child.scaleX,
    scaleY: parent.scaleY * child.scaleY,
    rotation: parent.rotation + child.rotation,
  };
}

function colorFromCadValue(value: unknown): string | null {
  if (!isFiniteNumber(value)) return null;
  if (value > 255) {
    return `#${Math.trunc(value).toString(16).padStart(6, '0').slice(-6)}`;
  }
  return CAD_COLORS[value] ?? null;
}

function resolveLayerColor(dxf: IDxf, layerName: string | undefined): string {
  if (!layerName) return '#0f172a';
  const layer = dxf.tables?.layer?.layers?.[layerName];
  return colorFromCadValue(layer?.color) ?? colorFromCadValue(layer?.colorIndex) ?? '#0f172a';
}

function resolveEntityColor(dxf: IDxf, entity: DxfEntity): string {
  return (
    colorFromCadValue(entity.color) ??
    colorFromCadValue(entity.colorIndex) ??
    resolveLayerColor(dxf, typeof entity.layer === 'string' ? entity.layer : undefined)
  );
}

function layerIsVisible(dxf: IDxf, layerName: string | undefined): boolean {
  if (!layerName) return true;
  return dxf.tables?.layer?.layers?.[layerName]?.visible !== false;
}

function cleanCadText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\\P/g, '\n')
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .replace(/[{}]/g, '')
    .trim();
}

function collectDxfEntities(
  dxf: IDxf,
  entities: IEntity[],
  transform: CadTransform,
  depth = 0,
): DxfEntity[] {
  if (depth > 4) return [];
  const output: DxfEntity[] = [];
  for (const rawEntity of entities) {
    const entity = rawEntity as DxfEntity;
    if (entity.type !== 'INSERT') {
      output.push({ ...entity, __cadTransform: transform });
      continue;
    }

    const blockName = typeof entity.name === 'string' ? entity.name : '';
    const block = dxf.blocks?.[blockName];
    if (!block?.entities?.length) {
      output.push({ ...entity, __cadTransform: transform });
      continue;
    }

    const position = getPoint(entity, 'position') ?? { x: 0, y: 0 };
    const basePoint = toCadPoint(block.position as IPoint | undefined) ?? { x: 0, y: 0 };
    const insertTransform = composeTransform(transform, {
      x: position.x - basePoint.x,
      y: position.y - basePoint.y,
      scaleX: getNumber(entity, 'xScale', 1) || 1,
      scaleY: getNumber(entity, 'yScale', 1) || 1,
      rotation: degreesToRadians(getNumber(entity, 'rotation', 0)),
    });
    output.push(...collectDxfEntities(dxf, block.entities, insertTransform, depth + 1));
  }
  return output;
}

function getEntityTransform(entity: DxfEntity): CadTransform {
  const transform = entity.__cadTransform;
  if (!transform || typeof transform !== 'object') {
    return { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 };
  }
  return transform as CadTransform;
}

function createPrimitiveFromEntity(dxf: IDxf, entity: DxfEntity): CadPrimitive | null {
  if (entity.visible === false || !layerIsVisible(dxf, typeof entity.layer === 'string' ? entity.layer : undefined)) {
    return null;
  }

  const transform = getEntityTransform(entity);
  const color = resolveEntityColor(dxf, entity);
  const layer = typeof entity.layer === 'string' ? entity.layer : '0';

  if (entity.type === 'LINE') {
    const points = getVertices(entity).map((point) => transformPoint(point, transform));
    return points.length >= 2 ? { type: 'line', points, color, layer } : null;
  }

  if (entity.type === 'LWPOLYLINE' || entity.type === 'POLYLINE') {
    const points = getVertices(entity).map((point) => transformPoint(point, transform));
    if (entity.shape === true && points.length > 2) points.push(points[0]);
    return points.length >= 2 ? { type: 'line', points, color, layer } : null;
  }

  if (entity.type === 'SPLINE') {
    const fitPoints = Array.isArray(entity.fitPoints) ? entity.fitPoints : entity.controlPoints;
    const points = Array.isArray(fitPoints)
      ? fitPoints.map(toCadPoint).filter((point): point is CadPoint => point !== null).map((point) => transformPoint(point, transform))
      : [];
    return points.length >= 2 ? { type: 'line', points, color, layer } : null;
  }

  if (entity.type === 'CIRCLE') {
    const center = getPoint(entity, 'center');
    const radius = getNumber(entity, 'radius');
    return center && radius > 0
      ? { type: 'circle', center: transformPoint(center, transform), radius: transformRadius(radius, transform), color, layer }
      : null;
  }

  if (entity.type === 'ARC') {
    const center = getPoint(entity, 'center');
    const radius = getNumber(entity, 'radius');
    return center && radius > 0
      ? {
          type: 'arc',
          center: transformPoint(center, transform),
          radius: transformRadius(radius, transform),
          startAngle: degreesToRadians(getNumber(entity, 'startAngle')),
          endAngle: degreesToRadians(getNumber(entity, 'endAngle')),
          color,
          layer,
        }
      : null;
  }

  if (entity.type === 'TEXT' || entity.type === 'MTEXT') {
    const point = getPoint(entity, 'startPoint') ?? getPoint(entity, 'position');
    const text = cleanCadText(entity.text);
    const height = getNumber(entity, entity.type === 'TEXT' ? 'textHeight' : 'height', 2.5);
    return point && text
      ? {
          type: 'text',
          point: transformPoint(point, transform),
          text,
          height: Math.max(transformRadius(height, transform), 1),
          rotation: transform.rotation + degreesToRadians(getNumber(entity, 'rotation', 0)),
          color,
          layer,
        }
      : null;
  }

  return null;
}

function emptyBounds(): CadBounds {
  return {
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  };
}

function includePoint(bounds: CadBounds, point: CadPoint): void {
  bounds.minX = Math.min(bounds.minX, point.x);
  bounds.minY = Math.min(bounds.minY, point.y);
  bounds.maxX = Math.max(bounds.maxX, point.x);
  bounds.maxY = Math.max(bounds.maxY, point.y);
}

function includePrimitive(bounds: CadBounds, primitive: CadPrimitive): void {
  if (primitive.type === 'line') {
    primitive.points.forEach((point) => includePoint(bounds, point));
    return;
  }
  if (primitive.type === 'circle' || primitive.type === 'arc') {
    includePoint(bounds, {
      x: primitive.center.x - primitive.radius,
      y: primitive.center.y - primitive.radius,
    });
    includePoint(bounds, {
      x: primitive.center.x + primitive.radius,
      y: primitive.center.y + primitive.radius,
    });
    return;
  }
  includePoint(bounds, primitive.point);
  includePoint(bounds, {
    x: primitive.point.x + primitive.text.length * primitive.height * 0.6,
    y: primitive.point.y + primitive.height,
  });
}

function normalizeBounds(bounds: CadBounds): CadBounds {
  if (
    !Number.isFinite(bounds.minX) ||
    !Number.isFinite(bounds.minY) ||
    !Number.isFinite(bounds.maxX) ||
    !Number.isFinite(bounds.maxY)
  ) {
    return { minX: -10, minY: -10, maxX: 10, maxY: 10 };
  }
  const width = Math.max(bounds.maxX - bounds.minX, 1);
  const height = Math.max(bounds.maxY - bounds.minY, 1);
  return {
    minX: bounds.minX,
    minY: bounds.minY,
    maxX: bounds.minX + width,
    maxY: bounds.minY + height,
  };
}

function buildLayerSummary(dxf: IDxf, primitives: CadPrimitive[]): CadLayer[] {
  const counts = new Map<string, number>();
  for (const primitive of primitives) {
    counts.set(primitive.layer, (counts.get(primitive.layer) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([name, count]) => ({
      name,
      count,
      color: resolveLayerColor(dxf, name),
      visible: layerIsVisible(dxf, name),
    }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name));
}

function buildCadDrawing(dxf: IDxf, sourceFormat: 'dwg' | 'dxf'): CadDrawing {
  const transform = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 };
  const entities = collectDxfEntities(dxf, dxf.entities ?? [], transform);
  const primitives = entities
    .map((entity) => createPrimitiveFromEntity(dxf, entity))
    .filter((primitive): primitive is CadPrimitive => primitive !== null);
  if (primitives.length === 0) {
    throw new Error('CAD drawing did not contain supported 2D entities.');
  }

  const bounds = emptyBounds();
  primitives.forEach((primitive) => includePrimitive(bounds, primitive));
  return {
    primitives,
    bounds: normalizeBounds(bounds),
    layers: buildLayerSummary(dxf, primitives),
    entityCount: dxf.entities?.length ?? primitives.length,
    sourceFormat,
  };
}

function fitView(bounds: CadBounds, width: number, height: number): CadView {
  const drawingWidth = Math.max(bounds.maxX - bounds.minX, 1);
  const drawingHeight = Math.max(bounds.maxY - bounds.minY, 1);
  const scale = Math.max(Math.min((width - 64) / drawingWidth, (height - 64) / drawingHeight), 0.001);
  return {
    scale,
    offsetX: (width - drawingWidth * scale) / 2,
    offsetY: (height - drawingHeight * scale) / 2,
  };
}

function worldToScreen(point: CadPoint, bounds: CadBounds, view: CadView): CadPoint {
  return {
    x: (point.x - bounds.minX) * view.scale + view.offsetX,
    y: (bounds.maxY - point.y) * view.scale + view.offsetY,
  };
}

function renderCadDrawing(
  canvas: HTMLCanvasElement,
  drawing: CadDrawing,
  view: CadView,
): void {
  const context = canvas.getContext('2d');
  if (!context) return;

  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(rect.width, 1);
  const height = Math.max(rect.height, 1);
  canvas.width = Math.floor(width * ratio);
  canvas.height = Math.floor(height * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#f8fafc';
  context.fillRect(0, 0, width, height);

  context.save();
  context.strokeStyle = '#e2e8f0';
  context.lineWidth = 1;
  for (let x = 0; x <= width; x += 48) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }
  for (let y = 0; y <= height; y += 48) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }
  context.restore();

  for (const primitive of drawing.primitives) {
    context.strokeStyle = primitive.color;
    context.fillStyle = primitive.color;
    context.lineWidth = 1.25;
    context.lineCap = 'round';
    context.lineJoin = 'round';

    if (primitive.type === 'line') {
      const [first, ...rest] = primitive.points.map((point) => worldToScreen(point, drawing.bounds, view));
      if (!first) continue;
      context.beginPath();
      context.moveTo(first.x, first.y);
      rest.forEach((point) => context.lineTo(point.x, point.y));
      context.stroke();
      continue;
    }

    if (primitive.type === 'circle') {
      const center = worldToScreen(primitive.center, drawing.bounds, view);
      context.beginPath();
      context.arc(center.x, center.y, Math.max(primitive.radius * view.scale, 1), 0, Math.PI * 2);
      context.stroke();
      continue;
    }

    if (primitive.type === 'arc') {
      const center = worldToScreen(primitive.center, drawing.bounds, view);
      context.beginPath();
      context.arc(
        center.x,
        center.y,
        Math.max(primitive.radius * view.scale, 1),
        -primitive.endAngle,
        -primitive.startAngle,
      );
      context.stroke();
      continue;
    }

    const point = worldToScreen(primitive.point, drawing.bounds, view);
    const fontSize = Math.max(7, Math.min(30, primitive.height * view.scale));
    if (fontSize < 7) continue;
    context.save();
    context.translate(point.x, point.y);
    context.rotate(-primitive.rotation);
    context.font = `${fontSize}px Inter, Arial, sans-serif`;
    context.textBaseline = 'alphabetic';
    for (const [index, line] of primitive.text.split('\n').slice(0, 4).entries()) {
      context.fillText(line.slice(0, 120), 0, index * fontSize * 1.2);
    }
    context.restore();
  }
}

async function loadCadDrawing(preview: PreviewInfo, signal: AbortSignal): Promise<CadDrawing> {
  const response = await fetch(preview.previewUrl, { signal });
  if (!response.ok) {
    throw new Error(`CAD preview source returned HTTP ${response.status}.`);
  }

  const sourceBytes = new Uint8Array(await response.arrayBuffer());
  const extension = preview.extension.toLowerCase();
  let dxfText: string;
  let sourceFormat: 'dwg' | 'dxf' = 'dxf';

  if (extension === 'dwg') {
    sourceFormat = 'dwg';
    const { convertDwgToDxf } = await import('dwgdxf');
    const dxfBytes = await convertDwgToDxf(sourceBytes, { wasmBase: DWGDXF_WASM_BASE });
    dxfText = new TextDecoder('utf-8').decode(dxfBytes);
  } else {
    dxfText = new TextDecoder('utf-8').decode(sourceBytes);
  }

  const parsed = new DxfParser().parseSync(dxfText);
  if (!parsed) {
    throw new Error('CAD parser returned an empty drawing.');
  }
  return buildCadDrawing(parsed, sourceFormat);
}

export function CadPreview({
  preview,
  onRetry,
  retrying,
}: {
  preview: PreviewInfo;
  onRetry?: () => Promise<void>;
  retrying?: boolean;
}): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const [drawing, setDrawing] = useState<CadDrawing | null>(null);
  const [status, setStatus] = useState('Loading CAD source...');
  const [error, setError] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<CadView>({ scale: 1, offsetX: 0, offsetY: 0 });

  const openUrl = preview.openUrl || preview.previewUrl;
  const downloadUrl = preview.downloadUrl || openUrl;
  const isDwg = preview.extension.toLowerCase() === 'dwg';

  useEffect(() => {
    const controller = new AbortController();
    setDrawing(null);
    setError(null);
    setStatus(isDwg ? 'Converting DWG to DXF...' : 'Parsing DXF...');
    loadCadDrawing(preview, controller.signal)
      .then((nextDrawing) => {
        if (controller.signal.aborted) return;
        setDrawing(nextDrawing);
        setStatus('Ready');
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'CAD preview failed.');
        setStatus('Preview failed');
      });

    return () => controller.abort();
  }, [isDwg, preview]);

  useEffect(() => {
    const target = containerRef.current;
    if (!target) return;
    const resize = (): void => {
      const rect = target.getBoundingClientRect();
      setCanvasSize({ width: rect.width, height: rect.height });
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  const resetView = useCallback(() => {
    if (!drawing || canvasSize.width <= 0 || canvasSize.height <= 0) return;
    setView(fitView(drawing.bounds, canvasSize.width, canvasSize.height));
  }, [canvasSize.height, canvasSize.width, drawing]);

  useEffect(() => {
    resetView();
  }, [resetView]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !drawing) return;
    renderCadDrawing(canvas, drawing, view);
  }, [drawing, view, canvasSize]);

  const layerPreview = useMemo(() => drawing?.layers.slice(0, 10) ?? [], [drawing]);

  const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>): void => {
    if (!drawing) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const cursor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    setView((current) => {
      const factor = event.deltaY < 0 ? 1.15 : 0.87;
      const nextScale = Math.min(Math.max(current.scale * factor, 0.0001), 5000);
      const worldX = (cursor.x - current.offsetX) / current.scale + drawing.bounds.minX;
      const worldY = drawing.bounds.maxY - (cursor.y - current.offsetY) / current.scale;
      return {
        scale: nextScale,
        offsetX: cursor.x - (worldX - drawing.bounds.minX) * nextScale,
        offsetY: cursor.y - (drawing.bounds.maxY - worldY) * nextScale,
      };
    });
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      offsetX: view.offsetX,
      offsetY: view.offsetY,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    const drag = dragRef.current;
    if (!drag) return;
    setView((current) => ({
      ...current,
      offsetX: drag.offsetX + event.clientX - drag.x,
      offsetY: drag.offsetY + event.clientY - drag.y,
    }));
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    dragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  if (error) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-white p-6">
        <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-slate-50 p-5 text-center">
          <AlertTriangleIcon size={24} className="mx-auto text-amber-600" />
          <h3 className="mt-3 text-sm font-semibold text-slate-900">CAD preview failed</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">{error}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <a href={openUrl} target="_blank" rel="noreferrer" className="dms-button-secondary h-9">
              Open
            </a>
            {preview.permissions?.canDownload !== false && (
              <a
                href={downloadUrl}
                target="_blank"
                rel="noreferrer"
                className="dms-button-secondary h-9"
              >
                <DownloadIcon size={14} />
                Download
              </a>
            )}
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                disabled={retrying}
                className="dms-button-primary h-9"
              >
                <RefreshIcon size={14} />
                {retrying ? 'Retrying...' : 'Retry'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid h-full w-full grid-cols-1 bg-slate-950 text-slate-100 lg:grid-cols-[1fr_280px]">
      <div className="flex min-h-0 flex-col">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2">
          <span className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-semibold uppercase text-slate-300">
            {isDwg ? 'DWG -> DXF' : 'DXF'}
          </span>
          <span className="text-xs text-slate-400">{status}</span>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setView((current) => ({ ...current, scale: current.scale * 1.2 }))}
              disabled={!drawing}
              className="dms-icon-button h-8 w-8 border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Zoom in"
              title="Zoom in"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => setView((current) => ({ ...current, scale: current.scale / 1.2 }))}
              disabled={!drawing}
              className="dms-icon-button h-8 w-8 border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Zoom out"
              title="Zoom out"
            >
              -
            </button>
            <button
              type="button"
              onClick={resetView}
              disabled={!drawing}
              className="dms-icon-button h-8 w-8 border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Fit drawing"
              title="Fit drawing"
            >
              <TargetIcon size={14} />
            </button>
          </div>
        </div>
        <div ref={containerRef} className="relative min-h-0 flex-1 bg-slate-100">
          {!drawing && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white text-sm font-medium text-slate-500">
              {status}
            </div>
          )}
          <canvas
            ref={canvasRef}
            className={clsx('h-full w-full touch-none', drawing ? 'cursor-grab active:cursor-grabbing' : 'cursor-default')}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
        </div>
      </div>
      <aside className="hidden min-h-0 border-l border-slate-800 bg-slate-900 lg:block">
        <div className="space-y-4 p-4 text-xs">
          <section>
            <p className="font-semibold uppercase text-slate-400">Drawing</p>
            <dl className="mt-2 grid grid-cols-2 gap-2">
              <CadInfo label="Format" value={drawing?.sourceFormat.toUpperCase() ?? preview.extension.toUpperCase()} />
              <CadInfo label="Entities" value={String(drawing?.entityCount ?? 0)} />
              <CadInfo label="Primitives" value={String(drawing?.primitives.length ?? 0)} />
              <CadInfo label="Layers" value={String(drawing?.layers.length ?? 0)} />
            </dl>
          </section>
          <section>
            <p className="font-semibold uppercase text-slate-400">Layers</p>
            <ul className="mt-2 space-y-1">
              {layerPreview.length > 0 ? (
                layerPreview.map((layer) => (
                  <li
                    key={layer.name}
                    className="flex items-center gap-2 rounded border border-slate-800 bg-slate-950/40 px-2 py-1.5"
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: layer.color }}
                    />
                    <span className="min-w-0 flex-1 truncate text-slate-200">{layer.name}</span>
                    <span className="text-slate-500">{layer.count}</span>
                  </li>
                ))
              ) : (
                <li className="rounded border border-dashed border-slate-800 px-2 py-3 text-slate-500">
                  No layer metadata
                </li>
              )}
            </ul>
          </section>
        </div>
      </aside>
    </div>
  );
}

function CadInfo({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="min-w-0 rounded border border-slate-800 bg-slate-950/40 px-2 py-1.5">
      <dt className="truncate text-[11px] uppercase text-slate-500">{label}</dt>
      <dd className="mt-0.5 truncate font-semibold text-slate-200">{value}</dd>
    </div>
  );
}
