import { createDefaultRegistry } from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';

/** A wall or a slab read from an IFC file: its corners in the file's own frame (Z up), in metres. */
export interface IfcElement {
  readonly kind: 'wall' | 'slab';
  readonly name: string;
  /** x, y, z of every vertex of the element's mesh, in metres, already placed in the model. */
  readonly points: Float64Array;
}

type P = { x: number; y: number };

/** Convex hull (Andrew's monotone chain), counter-clockwise. */
export function convexHull(pts: readonly P[]): P[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: P, a: P, b: P): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: P[]): P[] => {
    const h: P[] = [];
    for (const q of list) {
      while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half([...p].reverse())];
}

/** The smallest rectangle round a set of points: where it is, which way its long side runs, and its two sizes. */
export function minRect(hull: readonly P[]): {
  cx: number;
  cy: number;
  angle: number;
  long: number;
  short: number;
} {
  let best: { area: number; angle: number; w: number; h: number; cx: number; cy: number } | null =
    null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]!;
    const b = hull[(i + 1) % hull.length]!;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const c = Math.cos(-angle);
    const s = Math.sin(-angle);
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const q of hull) {
      const x = q.x * c - q.y * s;
      const y = q.x * s + q.y * c;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const w = x1 - x0;
    const h = y1 - y0;
    if (!best || w * h < best.area - 1e-9) {
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      // back into the model's frame
      const cx = mx * Math.cos(angle) - my * Math.sin(angle);
      const cy = mx * Math.sin(angle) + my * Math.cos(angle);
      best = { area: w * h, angle, w, h, cx, cy };
    }
  }
  if (!best) return { cx: 0, cy: 0, angle: 0, long: 0, short: 0 };
  // the long side is the wall's length: turn the frame if the first side found is the short one
  return best.w >= best.h
    ? { cx: best.cx, cy: best.cy, angle: best.angle, long: best.w, short: best.h }
    : { cx: best.cx, cy: best.cy, angle: best.angle + Math.PI / 2, long: best.h, short: best.w };
}

const MM = 1000;

export interface MassingResult {
  readonly assemblies: Assembly[];
  readonly walls: number;
  readonly slabs: number;
  readonly skipped: number;
}

/**
 * Walls and slabs from an IFC model as massing assemblies: each wall is a straight run along the long side of its footprint, as
 * tall as the element; each slab is the outline of its footprint with its thickness. They are drawn at the `massing` level of
 * detail (no framing), to build on or trace over. Everything lands on the site, in millimetres, at the height it has in the model.
 */
export function massingFromIfc(
  elements: readonly IfcElement[],
  doc: Pick<ProjectDocument, 'settings'>,
  newId: () => string,
): MassingResult {
  const registry = createDefaultRegistry();
  const defaults = (type: 'wall' | 'slab'): Record<string, unknown> =>
    registry
      .get(type)!
      .defaults({ settings: doc.settings, catalog: { get: () => undefined } }) as Record<
      string,
      unknown
    >;
  const assemblies: Assembly[] = [];
  let walls = 0;
  let slabs = 0;
  let skipped = 0;
  for (const el of elements) {
    const xy: P[] = [];
    let z0 = Infinity;
    let z1 = -Infinity;
    for (let i = 0; i + 2 < el.points.length; i += 3) {
      xy.push({ x: el.points[i]! * MM, y: el.points[i + 1]! * MM });
      z0 = Math.min(z0, el.points[i + 2]! * MM);
      z1 = Math.max(z1, el.points[i + 2]! * MM);
    }
    const hull = convexHull(xy);
    if (hull.length < 3 || !(z1 > z0)) {
      skipped++;
      continue;
    }
    const base = {
      id: newId(),
      phaseCreatedId: doc.settings.currentPhaseId,
      host: { kind: 'site' as const },
      relations: [],
      overrides: {},
      lod: 'massing' as const,
    };
    if (el.kind === 'wall') {
      const r = minRect(hull);
      if (r.long < 100) {
        skipped++;
        continue;
      }
      const ux = Math.cos(r.angle);
      const uy = Math.sin(r.angle);
      assemblies.push({
        ...base,
        type: 'wall',
        name: el.name || `Wall ${walls + 1}`,
        typeVersion: registry.get('wall')!.version,
        placement: {
          position: { x: r.cx - (ux * r.long) / 2, y: r.cy - (uy * r.long) / 2, z: z0 },
          rotation: { x: 0, y: 0, z: Math.sin(r.angle / 2), w: Math.cos(r.angle / 2) },
        },
        params: { ...defaults('wall'), length: r.long, height: z1 - z0 },
      } as Assembly);
      walls++;
    } else {
      const x0 = Math.min(...hull.map((q) => q.x));
      const y0 = Math.min(...hull.map((q) => q.y));
      assemblies.push({
        ...base,
        type: 'slab',
        name: el.name || `Slab ${slabs + 1}`,
        typeVersion: registry.get('slab')!.version,
        placement: {
          position: { x: x0, y: y0, z: z0 },
          rotation: { x: 0, y: 0, z: 0, w: 1 },
        },
        params: {
          ...defaults('slab'),
          thickness: z1 - z0,
          outline: { outer: hull.map((q) => ({ x: q.x - x0, y: q.y - y0 })) },
        },
      } as Assembly);
      slabs++;
    }
  }
  return { assemblies, walls, slabs, skipped };
}
