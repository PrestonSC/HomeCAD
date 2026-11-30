import type { Vec3 } from '@homecad/core';
import type { ItemLookup, ResolvedPart } from '@homecad/geometry';
import { elevation } from './elevation';
import { makeDrawing, type DrawItem, type Drawing2D } from './model';
import { sliceAtZ } from './slice';
import { hatchFor } from './styles';
import { WorldMeshes } from './world-mesh';

export interface SectionOptions {
  /** A point on the cutting plane (world mm). */
  readonly origin: { readonly x: number; readonly y: number };
  /** Which way the viewer looks, horizontal; the plane is perpendicular to it. */
  readonly look: { readonly x: number; readonly y: number };
  /** How far beyond the plane things are still drawn. Default 6000 mm. */
  readonly depth?: number;
  readonly filter?: (p: ResolvedPart) => boolean;
}

/**
 * A vertical section: parts the plane passes through are cut (hatched poché); parts beyond it, up to `depth`, are drawn as
 * in an elevation. Nothing in front of the plane is drawn. Drawing x runs to the viewer's right, y is world z.
 */
export function sectionView(
  parts: readonly ResolvedPart[],
  lookup: ItemLookup,
  o: SectionOptions,
): Drawing2D {
  const len = Math.hypot(o.look.x, o.look.y) || 1;
  const f = { x: o.look.x / len, y: o.look.y / len };
  const right: Vec3 = { x: f.y, y: -f.x, z: 0 };
  const forward: Vec3 = { x: f.x, y: f.y, z: 0 };
  const base = o.origin.x * f.x + o.origin.y * f.y; // the plane's distance along `forward`
  const meshes = new WorldMeshes(lookup);
  const rightOffset = o.origin.x * right.x + o.origin.y * right.y;

  // beyond the plane
  const beyond = elevation(parts, lookup, {
    axes: { right, forward },
    range: { from: base, to: base + (o.depth ?? 6000) },
    featureEdges: false,
    groundZ: null,
    ...(o.filter ? { filter: o.filter } : {}),
  });

  // what the plane cuts: map (right, z, -forward) so the cut is a horizontal slice of a right-handed copy
  const cut: DrawItem[] = [];
  for (const part of parts) {
    if (!part.drawn || (o.filter && !o.filter(part))) continue;
    const wm = meshes.of(part);
    if (!wm) continue;
    const w = (v: Vec3): number => v.x * f.x + v.y * f.y - base;
    let lo = Infinity,
      hi = -Infinity;
    for (const v of wm.verts) {
      const d = w(v);
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    if (lo >= 0 || hi <= 0) continue;
    const mapped: Vec3[] = wm.tris.map((v) => ({
      x: v.x * right.x + v.y * right.y - rightOffset,
      y: v.z,
      z: -w(v),
    }));
    const category = lookup(part.catalogItemId)?.category;
    for (const poly of sliceAtZ(mapped, 0)) {
      cut.push({
        t: 'poly',
        pts: poly.outer,
        closed: true,
        stroke: { cls: 'cut' },
        hatch: hatchFor(category),
        zOrder: 0,
        ref: part.id,
      });
    }
  }
  // the elevation part is in the same right/up axes but not shifted by `rightOffset`: shift it so the two line up
  const shifted = beyond.layers.map((l) => ({
    id: l.id,
    items: l.items.map((i) =>
      i.t === 'poly' ? { ...i, pts: i.pts.map((p) => ({ x: p.x - rightOffset, y: p.y })) } : i,
    ),
  }));
  return makeDrawing([...shifted, { id: 'cut', items: cut }]);
}
