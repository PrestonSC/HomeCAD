import type { CatalogItem } from '@homecad/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { previewTriangles, projectPreview } from './item-preview';

const SIZE = 200;

/** A picture of a catalog item you can turn: drag to look round it. Things with no shape of their own (paint, concrete) show their colour. */
export function ItemPreview({
  item,
  lookup,
}: {
  readonly item: CatalogItem;
  readonly lookup: (id: string) => CatalogItem | undefined;
}) {
  const tris = useMemo(() => previewTriangles(item, lookup), [item, lookup]);
  const [view, setView] = useState({ yaw: -0.6, pitch: 0.5 });
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => setView({ yaw: -0.6, pitch: 0.5 }), [item.id]);
  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = SIZE * dpr;
    c.height = SIZE * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    for (const t of projectPreview(tris, view.yaw, view.pitch, SIZE)) {
      g.beginPath();
      g.moveTo(t.pts[0], t.pts[1]);
      g.lineTo(t.pts[2], t.pts[3]);
      g.lineTo(t.pts[4], t.pts[5]);
      g.closePath();
      g.fillStyle = t.fill;
      g.strokeStyle = t.fill; // same colour: hides the hairline gaps between triangles
      g.lineWidth = 0.6;
      g.fill();
      g.stroke();
    }
  }, [tris, view]);
  if (tris.length === 0)
    return (
      <div className="item-preview item-preview-flat" data-testid="item-preview" data-kind="swatch">
        <span
          className="item-preview-swatch"
          style={{ background: item.appearance?.color ?? '#999' }}
          aria-hidden="true"
        />
        <span className="muted">
          {item.kind === 'bulk' ? 'Bought by the volume' : 'Bought by the area'}
        </span>
      </div>
    );
  return (
    <div
      className="item-preview"
      data-testid="item-preview"
      data-kind="solid"
      data-triangles={tris.length}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Preview of ${item.name}. Drag to turn it.`}
        style={{ width: SIZE, height: SIZE, touchAction: 'none', cursor: 'grab' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          drag.current = { x: e.clientX, y: e.clientY };
          setView((v) => ({
            yaw: v.yaw + dx * 0.01,
            pitch: Math.max(-1.4, Math.min(1.4, v.pitch + dy * 0.01)),
          }));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      <span className="muted item-preview-hint">Drag to turn</span>
    </div>
  );
}
