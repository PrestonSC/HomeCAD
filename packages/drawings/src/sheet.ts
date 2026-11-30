import type { DrawingSheet, ProjectDocument } from '@homecad/core';
import type { ItemLookup, ResolvedPart } from '@homecad/geometry';
import { makeDrawing, type DrawItem, type DrawLayer, type Drawing2D, type Vec2 } from './model';
import { lineWeight } from './styles';
import { drawView, type DrawContext } from './view';

/** Sheet sizes in millimetres, landscape (width, height). */
export const SHEET_SIZES: Readonly<Record<DrawingSheet['size'], { w: number; h: number }>> = {
  letter: { w: 279.4, h: 215.9 },
  tabloid: { w: 431.8, h: 279.4 },
  'arch-a': { w: 304.8, h: 228.6 },
  'arch-b': { w: 457.2, h: 304.8 },
  'arch-c': { w: 609.6, h: 457.2 },
  'arch-d': { w: 914.4, h: 609.6 },
  a4: { w: 297, h: 210 },
  a3: { w: 420, h: 297 },
  a2: { w: 594, h: 420 },
  a1: { w: 841, h: 594 },
};

/** The scales offered, as fractions (paper over real size). */
export const SCALES: ReadonlyArray<{ readonly value: number; readonly label: string }> = [
  { value: 1 / 96, label: '1/8" = 1\'-0"' },
  { value: 1 / 48, label: '1/4" = 1\'-0"' },
  { value: 1 / 24, label: '1/2" = 1\'-0"' },
  { value: 1 / 12, label: '1" = 1\'-0"' },
  { value: 1 / 50, label: '1:50' },
  { value: 1 / 100, label: '1:100' },
  { value: 1 / 20, label: '1:20' },
];

export function scaleLabel(scale: number): string {
  const hit = SCALES.find((s) => Math.abs(s.value - scale) / s.value < 1e-6);
  return hit ? hit.label : `1:${Math.round(1 / scale)}`;
}

export interface SheetPage {
  readonly width: number;
  readonly height: number;
  /** In paper millimetres, y up from the lower left, drawn at scale 1. */
  readonly drawing: Drawing2D;
}

const MARGIN = 10;
const rect = (x0: number, y0: number, x1: number, y1: number, weight: number): DrawItem => ({
  t: 'poly',
  pts: [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ],
  closed: true,
  stroke: { cls: 'cut', weight },
  zOrder: 0,
});
const text = (
  at: Vec2,
  s: string,
  size: number,
  anchor: 'start' | 'middle' | 'end' = 'start',
): DrawItem => ({ t: 'text', at, text: s, size, rotation: 0, anchor });

/**
 * One sheet as a single drawing in paper millimetres: a border, a title block, and each viewport's view scaled and
 * placed. A viewport's `position` is where the middle of its view goes on the page (from the lower left).
 * A viewport's `crop` is not applied yet.
 */
export function layoutSheet(
  doc: ProjectDocument,
  parts: readonly ResolvedPart[],
  lookup: ItemLookup,
  sheet: DrawingSheet,
  ctx: DrawContext = {},
): SheetPage {
  const base = SHEET_SIZES[sheet.size];
  const width = sheet.orientation === 'landscape' ? base.w : base.h;
  const height = sheet.orientation === 'landscape' ? base.h : base.w;
  const layers: DrawLayer[] = [];

  const frame: DrawItem[] = [rect(MARGIN, MARGIN, width - MARGIN, height - MARGIN, 0.5)];
  // title block, lower right
  const tbW = Math.min(140, width - 2 * MARGIN);
  const tbH = 40;
  const x1 = width - MARGIN;
  const x0 = x1 - tbW;
  const y0 = MARGIN;
  frame.push(rect(x0, y0, x1, y0 + tbH, 0.35));
  frame.push({
    t: 'poly',
    pts: [
      { x: x0, y: y0 + 14 },
      { x: x1, y: y0 + 14 },
    ],
    closed: false,
    stroke: { cls: 'visible', weight: 0.25 },
    zOrder: 0,
  });
  frame.push(text({ x: x0 + 3, y: y0 + tbH - 8 }, doc.name, 5));
  frame.push(text({ x: x0 + 3, y: y0 + tbH - 16 }, sheet.name, 3.5));
  const scales = [...new Set(sheet.viewports.map((v) => scaleLabel(v.scale)))].join(', ');
  frame.push(text({ x: x0 + 3, y: y0 + 8 }, `Scale: ${scales || '—'}`, 2.5));
  frame.push(text({ x: x1 - 3, y: y0 + 8 }, sheet.number ?? '', 6, 'end'));
  const extra = Object.entries(sheet.titleBlock);
  let line = 0;
  for (const [k, v] of extra) {
    frame.push(text({ x: x0 + tbW / 2 + 3, y: y0 + tbH - 8 - line * 4 }, `${k}: ${v}`, 2.5));
    line++;
  }
  layers.push({ id: 'frame', items: frame });

  for (const [i, vp] of sheet.viewports.entries()) {
    const view = doc.views[vp.viewId];
    if (!view) continue;
    const drawn = drawView(doc, parts, lookup, view, ctx);
    if (!drawn) continue;
    const { x0: bx0, y0: by0, x1: bx1, y1: by1 } = drawn.bounds;
    const cx = (bx0 + bx1) / 2;
    const cy = (by0 + by1) / 2;
    const s = vp.scale;
    const place = (p: Vec2): Vec2 => ({
      x: (p.x - cx) * s + vp.position.x,
      y: (p.y - cy) * s + vp.position.y,
    });
    const items: DrawItem[] = [];
    for (const layer of drawn.layers)
      for (const it of layer.items) {
        if (it.t === 'text') items.push({ ...it, at: place(it.at), size: it.size * s });
        else
          items.push({
            ...it,
            pts: it.pts.map(place),
            ...(it.stroke
              ? { stroke: { cls: it.stroke.cls, weight: lineWeight(it.stroke.cls, s) } }
              : {}),
          });
      }
    // the view's name and scale under it
    const bottom = place({ x: cx, y: by0 }).y - 8;
    items.push(text({ x: vp.position.x, y: bottom }, view.name.toUpperCase(), 3.5, 'middle'));
    items.push(text({ x: vp.position.x, y: bottom - 5 }, scaleLabel(s), 2.5, 'middle'));
    layers.push({ id: `viewport-${i + 1}`, items });
  }
  return {
    width,
    height,
    drawing: { ...makeDrawing(layers), bounds: { x0: 0, y0: 0, x1: width, y1: height } },
  };
}

type Viewport = DrawingSheet['viewports'][number];

const FIT_SCALES = [1 / 24, 1 / 48, 1 / 96, 1 / 192];
const GAP = 12; // mm between views (room for the label)
const LABEL = 14; // mm under a view for its name and scale

/**
 * Places views on a sheet: rows from the top left, the biggest scale from `FIT_SCALES` at which every view fits above the
 * title block. Views that cannot be drawn (3D views) are skipped.
 */
export function arrangeViewports(
  doc: ProjectDocument,
  parts: readonly ResolvedPart[],
  lookup: ItemLookup,
  viewIds: readonly string[],
  size: DrawingSheet['size'],
  orientation: DrawingSheet['orientation'],
): Viewport[] {
  const base = SHEET_SIZES[size];
  const width = orientation === 'landscape' ? base.w : base.h;
  const height = orientation === 'landscape' ? base.h : base.w;
  const left = MARGIN + 8;
  const right = width - MARGIN - 8;
  const top = height - MARGIN - 8;
  const bottom = MARGIN + 50; // keep clear of the title block
  const sized: { id: string; w: number; h: number }[] = [];
  for (const id of viewIds) {
    const view = doc.views[id];
    const drawn = view ? drawView(doc, parts, lookup, view) : null;
    if (!drawn) continue;
    sized.push({ id, w: drawn.bounds.x1 - drawn.bounds.x0, h: drawn.bounds.y1 - drawn.bounds.y0 });
  }
  const place = (s: number): Viewport[] | null => {
    const out: Viewport[] = [];
    let x = left;
    let rowTop = top;
    let rowH = 0;
    for (const v of sized) {
      const w = v.w * s;
      const h = v.h * s + LABEL;
      if (x + w > right + 1e-6 && x > left) {
        x = left;
        rowTop -= rowH + GAP;
        rowH = 0;
      }
      if (x + w > right + 1e-6 || rowTop - h < bottom - 1e-6) return null;
      out.push({
        viewId: v.id,
        position: { x: x + w / 2, y: rowTop - h + LABEL + (v.h * s) / 2 },
        scale: s,
      });
      x += w + GAP;
      rowH = Math.max(rowH, h);
    }
    return out;
  };
  for (const s of FIT_SCALES) {
    const placed = place(s);
    if (placed) return placed;
  }
  // nothing fits even at the smallest scale: stack them at that scale and let the person move them
  const s = FIT_SCALES[FIT_SCALES.length - 1]!;
  return sized.map((v, i) => ({
    viewId: v.id,
    position: { x: width / 2, y: height / 2 - i * 5 },
    scale: s,
  }));
}
