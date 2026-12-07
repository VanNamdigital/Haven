import { useEffect, useRef, useState } from 'react';
import type { VersionComparisonResult } from '../lib/types';

export function GeometryDiffView({ geometry }: { geometry: NonNullable<VersionComparisonResult['diff']['geometry']> }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null); const [angle, setAngle] = useState(30);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d'); if (!ctx) return;
    ctx.clearRect(0, 0, 900, 500);
    const all = [...geometry.added, ...geometry.removed].flat(); if (!all.length) return;
    const bounds = [0, 1, 2].map(axis => [Math.min(...all.map(v => v[axis])), Math.max(...all.map(v => v[axis]))]);
    const middle = bounds.map(([min, max]) => (min + max) / 2); const scale = 330 / Math.max(1e-8, ...bounds.map(([min, max]) => max - min));
    const rad = angle * Math.PI / 180;
    const project = (v: number[]) => {
      const x = v[0] - middle[0]; const y = v[1] - middle[1]; const z = v[2] - middle[2];
      return [450 + (x * Math.cos(rad) + z * Math.sin(rad)) * scale, 250 - (y * 0.85 - (z * Math.cos(rad) - x * Math.sin(rad)) * 0.4) * scale];
    };
    for (const [triangles, color] of [[geometry.removed, '#dc2626'], [geometry.added, '#059669']] as const) {
      ctx.strokeStyle = color; ctx.fillStyle = color + '25';
      for (const triangle of triangles) {
        ctx.beginPath(); triangle.forEach((vertex, index) => { const [x, y] = project(vertex); if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
  }, [geometry, angle]);
  return <section className="my-4 rounded border p-3">
    <p className="text-sm">3D: <span className="text-emerald-700">+{geometry.addedTriangles}</span> · <span className="text-red-700">−{geometry.removedTriangles}</span> · {geometry.unchangedTriangles} unchanged triangles</p>
    <p className="text-xs text-slate-500">Tolerance: {geometry.tolerance} {geometry.units} units{geometry.truncatedOverlay ? ' · Overlay shows up to 1,000 triangles per side' : ''}</p>
    <canvas ref={canvas} width={900} height={500} className="w-full bg-slate-50" aria-label="Changed 3D geometry: additions green, removals red" />
    <label className="flex gap-3 text-sm">Rotate <input type="range" min="-180" max="180" value={angle} onChange={event => setAngle(Number(event.target.value))} /></label>
  </section>;
}
