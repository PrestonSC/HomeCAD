import { arcPoints, bulgeToArc, offsetPolygons, polygonArea, type Pt } from '@homecad/geometry';

export interface DepthProfile {
  readonly shallow: number;
  readonly deep: number;
  /** Where the floor starts to slope, as a fraction of the pool's length. */
  readonly breakAt: number;
  /** How long the slope is, along the length. */
  readonly transitionLength: number;
}

/** The depth of the pool's floor below the coping, at `x` along its length (0 at the shallow end, `length` at the deep). */
export function depthAt(p: DepthProfile, length: number, x: number): number {
  const start = p.breakAt * length;
  const end = start + Math.max(0, p.transitionLength);
  if (x <= start) return p.shallow;
  if (x >= end || end - start < 1e-9) return p.deep;
  return p.shallow + ((p.deep - p.shallow) * (x - start)) / (end - start);
}

/** A rectangle, its corners rounded by `radius` (0 for square), counter-clockwise, from the origin. */
export function rectangleRing(length: number, width: number, radius = 0): Pt[] {
  const r = Math.min(Math.max(0, radius), length / 2, width / 2);
  if (r <= 0)
    return [
      { x: 0, y: 0 },
      { x: length, y: 0 },
      { x: length, y: width },
      { x: 0, y: width },
    ];
  const corner = (cx: number, cy: number, from: number): Pt[] => {
    const start = { x: cx + r * Math.cos(from), y: cy + r * Math.sin(from) };
    const end = {
      x: cx + r * Math.cos(from + Math.PI / 2),
      y: cy + r * Math.sin(from + Math.PI / 2),
    };
    const arc = bulgeToArc(start, end, Math.tan(Math.PI / 8));
    // the arc's own points leave out its start
    return arc ? [start, ...arcPoints(arc, 20)] : [start, end];
  };
  return [
    ...corner(length - r, r, -Math.PI / 2),
    ...corner(length - r, width - r, 0),
    ...corner(r, width - r, Math.PI / 2),
    ...corner(r, r, Math.PI),
  ];
}

export function bboxOf(ring: readonly Pt[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of ring) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1 };
}

/** How much of the vertical line at `x` lies inside the ring: the width of the pool there. */
export function widthAt(ring: readonly Pt[], x: number): number {
  const ys: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    if (a.x === b.x) continue;
    if ((a.x <= x && x < b.x) || (b.x <= x && x < a.x))
      ys.push(a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x));
  }
  ys.sort((p, q) => p - q);
  let w = 0;
  for (let i = 0; i + 1 < ys.length; i += 2) w += ys[i + 1]! - ys[i]!;
  return w;
}

/**
 * The volume of the pool-shaped hole `ring`, from the top down to the floor of the profile plus `extra`:
 * the integral over its length of (width × depth). The profile is made of straight pieces and the sum is exact for them to
 * within the step.
 */
export function volumeBelow(
  ring: readonly Pt[],
  depth: (x: number) => number,
  extra = 0,
  step = 20,
): number {
  const { x0, x1 } = bboxOf(ring);
  const n = Math.max(1, Math.ceil((x1 - x0) / step));
  const h = (x1 - x0) / n;
  let v = 0;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * h;
    const w = widthAt(ring, x);
    if (w > 0) v += w * (depth(x) + extra) * h;
  }
  return v;
}

/** A ring without repeated points or points in a straight line (the offset leaves several at every corner). */
export function simplifyRing(ring: readonly Pt[], eps = 0.5): Pt[] {
  let pts = ring.filter((p, i) => {
    const q = ring[(i + ring.length - 1) % ring.length]!;
    return Math.hypot(p.x - q.x, p.y - q.y) > eps;
  });
  for (let changed = true; changed && pts.length > 3;) {
    changed = false;
    pts = pts.filter((p, i) => {
      const a = pts[(i + pts.length - 1) % pts.length]!;
      const b = pts[(i + 1) % pts.length]!;
      const cross = (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x);
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const straight = Math.abs(cross) / len < eps / 4;
      if (straight) changed = true;
      return !straight;
    });
  }
  return pts;
}

/** The ring grown outward by `d` (a pool's outer shell, a coping band's edge). Corners are mitred. */
export function grow(ring: readonly Pt[], d: number): Pt[] {
  if (d === 0) return [...ring];
  const out = offsetPolygons([{ outer: ring }], d)[0];
  return out ? simplifyRing(out.outer.map((p) => ({ x: p.x, y: p.y }))) : [...ring];
}

/** Area of the walls and floor that water touches: used for plaster and liner. */
export function wettedArea(
  ring: readonly Pt[],
  depth: (x: number) => number,
  waterline: number,
  step = 20,
): number {
  const { x0, x1 } = bboxOf(ring);
  const n = Math.max(1, Math.ceil((x1 - x0) / step));
  const h = (x1 - x0) / n;
  let floor = 0;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * h;
    const slope = (depth(x + h / 2) - depth(x - h / 2)) / h;
    floor += widthAt(ring, x) * Math.sqrt(1 + slope * slope) * h;
  }
  let walls = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const m = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < m; k++) {
      const x = a.x + ((b.x - a.x) * (k + 0.5)) / m;
      walls += Math.max(0, depth(x) - waterline) * (len / m);
    }
  }
  return floor + walls;
}

export const ringArea = (ring: readonly Pt[]): number => Math.abs(polygonArea({ outer: ring }));
