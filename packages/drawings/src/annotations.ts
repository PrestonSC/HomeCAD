import type { Annotation, ProjectDocument, SavedView } from '@homecad/core';
import type { ResolvedPart } from '@homecad/geometry';
import { dimensionItems, resolveDimension } from './dimensions';
import type { DrawItem, DrawLayer } from './model';

/** Text height on paper, in mm. */
const TEXT_PAPER_MM = 2.5;

/** Whether an annotation belongs on this plan view: made for it, or for its level and not for any one view. */
const belongsTo = (a: Annotation, view: SavedView): boolean =>
  a.viewId ? a.viewId === view.id : Boolean(a.levelId && a.levelId === view.levelId);

/** The dimensions, text and leaders for a plan view, drawn at the view's scale. */
export function planAnnotationLayer(
  doc: ProjectDocument,
  parts: readonly ResolvedPart[],
  view: SavedView,
): DrawLayer {
  const scale = view.scale ?? 1 / 48;
  const textSize = TEXT_PAPER_MM / scale;
  const items: DrawItem[] = [];
  for (const a of Object.values(doc.annotations)) {
    if (!belongsTo(a, view)) continue;
    if (a.kind === 'dimension')
      items.push(...dimensionItems(resolveDimension(doc, parts, a), textSize));
    else if (a.kind === 'text' && a.position && a.text)
      items.push({
        t: 'text',
        at: { x: a.position.x, y: a.position.y },
        text: a.text,
        size: a.size ?? textSize,
        rotation: 0,
        anchor: 'start',
        ref: a.id,
      });
    else if (a.kind === 'region' && a.polygon && a.polygon.outer.length >= 3) {
      const ring = (r: readonly { x: number; y: number }[]) => r.map((p) => ({ x: p.x, y: p.y }));
      items.push({
        t: 'poly',
        pts: ring(a.polygon.outer),
        closed: true,
        stroke: { cls: 'visible' },
        ...(a.hatch ? { hatch: a.hatch } : {}),
        zOrder: 2,
        ref: a.id,
      });
      for (const h of a.polygon.holes ?? [])
        items.push({
          t: 'poly',
          pts: ring(h),
          closed: true,
          stroke: { cls: 'visible' },
          fill: { color: '#fff' },
          zOrder: 3,
          ref: a.id,
        });
      if (a.label)
        items.push({
          t: 'text',
          at: ring(a.polygon.outer)[0]!,
          text: a.label,
          size: textSize,
          rotation: 0,
          anchor: 'start',
          ref: a.id,
        });
    } else if (a.kind === 'leader' && a.points && a.points.length >= 2) {
      const pts = a.points.map((p) => ({ x: p.x, y: p.y }));
      items.push({
        t: 'poly',
        pts,
        closed: false,
        stroke: { cls: a.text ? 'dim' : 'visible' },
        zOrder: 5,
        ref: a.id,
      });
      if (a.text)
        items.push({
          t: 'text',
          at: pts[pts.length - 1]!,
          text: a.text,
          size: textSize,
          rotation: 0,
          anchor: 'start',
          ref: a.id,
        });
    }
  }
  return { id: 'annotations', items };
}
