import {
  Clipper,
  ClipType,
  FillRule,
  JoinType,
  EndType,
  Path64,
  Paths64,
  Point64,
} from 'clipper2-js';
import earcut from 'earcut';

export interface Pt {
  readonly x: number;
  readonly y: number;
}
/** A region: a counter-clockwise outer ring and clockwise hole rings. Rings are closed implicitly (no repeated first point). */
export interface Polygon {
  readonly outer: readonly Pt[];
  readonly holes?: readonly (readonly Pt[])[] | undefined;
}

/** Clipper works in integers: 1,000 units per millimetre, so a micrometre is the smallest step. */
export const CLIPPER_SCALE = 1000;

// ───────────────────────────── measures ─────────────────────────────

/** Signed area of a ring: positive when counter-clockwise. */
export function ringArea(ring: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/** Area of a region: the outer ring minus its holes. Orientation of the input rings does not matter. */
export function polygonArea(poly: Polygon): number {
  let a = Math.abs(ringArea(poly.outer));
  for (const h of poly.holes ?? []) a -= Math.abs(ringArea(h));
  return a;
}

export function ringCentroid(ring: readonly Pt[]): Pt {
  const a = ringArea(ring);
  if (Math.abs(a) < 1e-12) {
    // a degenerate ring: the average of its points is the best answer there is
    const n = Math.max(1, ring.length);
    return { x: ring.reduce((s, p) => s + p.x, 0) / n, y: ring.reduce((s, p) => s + p.y, 0) / n };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

/** Centroid of a region, holes accounted for. */
export function polygonCentroid(poly: Polygon): Pt {
  const outerA = Math.abs(ringArea(poly.outer));
  const oc = ringCentroid(poly.outer);
  let ax = oc.x * outerA;
  let ay = oc.y * outerA;
  let total = outerA;
  for (const h of poly.holes ?? []) {
    const a = Math.abs(ringArea(h));
    const c = ringCentroid(h);
    ax -= c.x * a;
    ay -= c.y * a;
    total -= a;
  }
  return Math.abs(total) < 1e-12 ? oc : { x: ax / total, y: ay / total };
}

export function bounds(ring: readonly Pt[]): { x0: number; y0: number; x1: number; y1: number } {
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

// ───────────────────────────── winding and containment ─────────────────────────────

const ccw = (ring: readonly Pt[]): Pt[] => (ringArea(ring) < 0 ? [...ring].reverse() : [...ring]);
const cw = (ring: readonly Pt[]): Pt[] => (ringArea(ring) > 0 ? [...ring].reverse() : [...ring]);

/** The same region with a counter-clockwise outer ring and clockwise holes, and repeated closing points removed. */
export function normalizePolygon(poly: Polygon): Polygon {
  const open = (r: readonly Pt[]): Pt[] => {
    const out = r.filter((p, i) => i === 0 || p.x !== r[i - 1]!.x || p.y !== r[i - 1]!.y);
    if (out.length > 1 && out[0]!.x === out.at(-1)!.x && out[0]!.y === out.at(-1)!.y) out.pop();
    return out;
  };
  return {
    outer: ccw(open(poly.outer)),
    holes: (poly.holes ?? []).map((h) => cw(open(h))),
  };
}

function inRing(p: Pt, ring: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      inside = !inside;
  }
  return inside;
}

/** Whether `p` is inside the region (a point in a hole is outside). Points exactly on an edge count as inside. */
export function pointInPolygon(p: Pt, poly: Polygon, epsilon = 1e-9): boolean {
  if (onEdge(p, poly.outer, epsilon)) return true;
  if (!inRing(p, poly.outer)) return false;
  for (const h of poly.holes ?? []) {
    if (onEdge(p, h, epsilon)) return true;
    if (inRing(p, h)) return false;
  }
  return true;
}

function onEdge(p: Pt, ring: readonly Pt[], eps: number): boolean {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t =
      len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    if (Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)) <= eps) return true;
  }
  return false;
}

// ───────────────────────────── triangulation ─────────────────────────────

export interface Triangulation {
  /** x, y pairs. */
  readonly vertices: Float64Array;
  /** Three indices per triangle into `vertices`, counter-clockwise. */
  readonly indices: Uint32Array;
}

/** Triangulates a region with holes (earcut). Degenerate input (fewer than 3 points, zero area) gives no triangles. */
export function triangulate(poly: Polygon): Triangulation {
  const n = normalizePolygon(poly);
  if (n.outer.length < 3 || Math.abs(ringArea(n.outer)) < 1e-12)
    return { vertices: new Float64Array(0), indices: new Uint32Array(0) };
  const holes = (n.holes ?? []).filter((h) => h.length >= 3 && Math.abs(ringArea(h)) > 1e-12);
  const flat: number[] = [];
  const holeStarts: number[] = [];
  for (const p of n.outer) flat.push(p.x, p.y);
  for (const h of holes) {
    holeStarts.push(flat.length / 2);
    for (const p of h) flat.push(p.x, p.y);
  }
  const idx = earcut(flat, holeStarts, 2);
  // earcut's triangles come out counter-clockwise for y-up input, which is what we promise
  const out = Uint32Array.from(idx);
  return { vertices: Float64Array.from(flat), indices: out };
}

// ───────────────────────────── booleans and offsets (Clipper2) ─────────────────────────────

const toPath = (ring: readonly Pt[]): Path64 =>
  ring.map((p) => new Point64(Math.round(p.x * CLIPPER_SCALE), Math.round(p.y * CLIPPER_SCALE)));
const toPaths = (polys: readonly Polygon[]): Paths64 =>
  polys.flatMap((p) => [
    toPath(normalizePolygon(p).outer),
    ...(normalizePolygon(p).holes ?? []).map(toPath),
  ]);
const fromPath = (path: Path64): Pt[] =>
  path.map((p) => ({ x: p.x / CLIPPER_SCALE, y: p.y / CLIPPER_SCALE }));

/** Rebuilds regions from Clipper's flat output: positive rings are outers, negative are holes inside the smallest outer around them. */
function fromPaths(paths: Paths64): Polygon[] {
  const rings = paths.map(fromPath).filter((r) => r.length >= 3);
  const outers = rings
    .filter((r) => ringArea(r) > 0)
    .map((outer) => ({ outer, holes: [] as Pt[][] }));
  for (const h of rings.filter((r) => ringArea(r) < 0)) {
    const probe = h[0]!;
    const owner = outers
      .filter((o) => inRing(probe, o.outer) || onEdge(probe, o.outer, 1e-6))
      .sort((a, b) => ringArea(a.outer) - ringArea(b.outer))[0];
    owner?.holes.push(h);
  }
  return outers.map((o) => (o.holes.length ? o : { outer: o.outer }));
}

function boolean(type: ClipType, a: readonly Polygon[], b: readonly Polygon[]): Polygon[] {
  return fromPaths(Clipper.BooleanOp(type, toPaths(a), toPaths(b), FillRule.NonZero));
}

export const union = (a: readonly Polygon[], b: readonly Polygon[] = []): Polygon[] =>
  boolean(ClipType.Union, a, b);
export const intersect = (a: readonly Polygon[], b: readonly Polygon[]): Polygon[] =>
  boolean(ClipType.Intersection, a, b);
export const difference = (a: readonly Polygon[], b: readonly Polygon[]): Polygon[] =>
  boolean(ClipType.Difference, a, b);
export const xor = (a: readonly Polygon[], b: readonly Polygon[]): Polygon[] =>
  boolean(ClipType.Xor, a, b);

export type JoinStyle = 'miter' | 'round' | 'square' | 'bevel';

/** How far a miter may stick out, in multiples of the offset distance, before it is cut off square (Clipper's default is 2). */
const MITER_LIMIT = 2;
/** Round joins are drawn as polygons whose chords stay this close to the true arc (mm). */
const ROUND_TOLERANCE = 0.25;

/**
 * The region within `r` of a path: a rectangle along every segment and, at every turn, a fill on the outside of the corner.
 * Built from rectangles and unions rather than a dedicated offset routine, because the offset routine in clipper2-js 1.2.4
 * returns scrambled corners (checked on a plain square); the boolean operations are sound and are all this needs.
 */
function stroke(path: readonly Pt[], r: number, join: JoinStyle, closed: boolean): Polygon[] {
  const pts = path.filter((p, i) => i === 0 || p.x !== path[i - 1]!.x || p.y !== path[i - 1]!.y);
  if (closed && pts.length > 1 && pts[0]!.x === pts.at(-1)!.x && pts[0]!.y === pts.at(-1)!.y)
    pts.pop();
  const n = pts.length;
  if (n < 2) return [];
  const pieces: Polygon[] = [];
  const segs = closed ? n : n - 1;
  const normal = (i: number): Pt => {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
  };
  for (let i = 0; i < segs; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const nm = normal(i);
    pieces.push({
      outer: [
        { x: a.x + nm.x * r, y: a.y + nm.y * r },
        { x: a.x - nm.x * r, y: a.y - nm.y * r },
        { x: b.x - nm.x * r, y: b.y - nm.y * r },
        { x: b.x + nm.x * r, y: b.y + nm.y * r },
      ],
    });
  }
  const first = closed ? 0 : 1;
  const last = closed ? n : n - 1;
  for (let i = first; i < last; i++) {
    const v = pts[i]!;
    const n1 = normal((i - 1 + n) % n);
    const n2 = normal(i);
    if (join === 'round') {
      pieces.push({ outer: circleRing(v, r, ROUND_TOLERANCE) });
      continue;
    }
    const cross = n1.x * n2.y - n1.y * n2.x;
    if (Math.abs(cross) < 1e-12 && n1.x * n2.x + n1.y * n2.y > 0) continue; // straight on: nothing to fill
    // the outside of the turn is the side the normals fan out on
    const side = cross > 0 ? -1 : 1;
    const a = { x: v.x + side * n1.x * r, y: v.y + side * n1.y * r };
    const b = { x: v.x + side * n2.x * r, y: v.y + side * n2.y * r };
    const dot = n1.x * n2.x + n1.y * n2.y;
    let ring: Pt[];
    if (join === 'bevel') ring = [v, a, b];
    else if (join === 'square') {
      ring = [v, a, { x: a.x + (b.x - v.x), y: a.y + (b.y - v.y) }, b];
    } else {
      const k = (side * r) / (1 + dot);
      const tip = { x: v.x + (n1.x + n2.x) * k, y: v.y + (n1.y + n2.y) * k };
      const reach = Math.hypot(tip.x - v.x, tip.y - v.y);
      ring = 1 + dot > 1e-9 && reach <= MITER_LIMIT * r ? [v, a, tip, b] : [v, a, b];
    }
    pieces.push({ outer: ring });
  }
  return union(pieces);
}

/** Grows (`delta` > 0) or shrinks (`delta` < 0) regions by `delta` millimetres. Shrinking past nothing gives nothing. */
export function offsetPolygons(
  polys: readonly Polygon[],
  delta: number,
  join: JoinStyle = 'miter',
): Polygon[] {
  if (polys.length === 0) return [];
  if (delta === 0) return polys.map(normalizePolygon);
  const r = Math.abs(delta);
  const rings = polys.flatMap((p) => {
    const n = normalizePolygon(p);
    return [n.outer, ...(n.holes ?? [])];
  });
  const edge = rings.flatMap((ring) => stroke(ring, r, join, true));
  // growing fills the band around every boundary; shrinking removes it (which also widens holes)
  return delta > 0 ? union(polys, edge) : difference(polys, edge);
}

/** Thickens an open path (a wall centre line, a fence) into a region `width` wide, with flat ends. */
export function bandAroundPath(
  path: readonly Pt[],
  width: number,
  join: JoinStyle = 'miter',
): Polygon[] {
  if (path.length < 2 || width <= 0) return [];
  return stroke(path, width / 2, join, false);
}

// ───────────────────────────── clipping a line ─────────────────────────────

/** The parts of the segment `a`–`b` that lie inside the region, in order along the segment. */
export function clipSegment(poly: Polygon, a: Pt, b: Pt): Array<[Pt, Pt]> {
  if (a.x === b.x && a.y === b.y) return [];
  const ts = [0, 1];
  const addRing = (ring: readonly Pt[]): void => {
    for (let i = 0; i < ring.length; i++) {
      const c = ring[i]!;
      const d = ring[(i + 1) % ring.length]!;
      const r = segmentIntersectionT(a, b, c, d);
      if (r !== null) ts.push(r);
    }
  };
  addRing(poly.outer);
  for (const h of poly.holes ?? []) addRing(h);
  ts.sort((x, y) => x - y);
  const out: Array<[Pt, Pt]> = [];
  const at = (t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  for (let i = 0; i + 1 < ts.length; i++) {
    const t0 = ts[i]!;
    const t1 = ts[i + 1]!;
    if (t1 - t0 < 1e-12) continue;
    if (!pointInPolygon(at((t0 + t1) / 2), poly, 0)) continue;
    const last = out.at(-1);
    const p0 = at(t0);
    const p1 = at(t1);
    if (last && Math.hypot(last[1].x - p0.x, last[1].y - p0.y) < 1e-9) last[1] = p1;
    else out.push([p0, p1]);
  }
  return out;
}

/** Parameter `t` along `a`–`b` where it crosses `c`–`d`, or `null` if they do not cross (parallel counts as not crossing). */
function segmentIntersectionT(a: Pt, b: Pt, c: Pt, d: Pt): number | null {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

// ───────────────────────────── arcs and bulges ─────────────────────────────

export interface Arc {
  readonly center: Pt;
  readonly radius: number;
  /** Radians, counter-clockwise from +X. The arc runs from `start` by `sweep` (negative = clockwise). */
  readonly start: number;
  readonly sweep: number;
}

/**
 * The arc a DXF-style bulge describes between two points. `bulge` = tan(sweep / 4): 0 is a straight segment, 1 a half circle,
 * positive is a counter-clockwise arc (it bows to the right of the direction of travel), negative the other way. Returns `null` for a straight segment or coincident points.
 */
export function bulgeToArc(p0: Pt, p1: Pt, bulge: number): Arc | null {
  const chord = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  if (bulge === 0 || chord < 1e-12) return null;
  const sweep = 4 * Math.atan(bulge);
  const radius = chord / (2 * Math.sin(Math.abs(sweep) / 2));
  const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
  const toCenter = Math.sqrt(Math.max(0, radius * radius - (chord / 2) ** 2));
  // left normal of the chord; the centre is on the left for a counter-clockwise (positive) sweep when the arc is under half a circle
  const nx = -(p1.y - p0.y) / chord;
  const ny = (p1.x - p0.x) / chord;
  const side = (bulge > 0 ? 1 : -1) * (Math.abs(sweep) > Math.PI ? -1 : 1);
  const center = { x: mid.x + nx * toCenter * side, y: mid.y + ny * toCenter * side };
  return { center, radius, start: Math.atan2(p0.y - center.y, p0.x - center.x), sweep };
}

/** Points along an arc so no chord is further than `tolerance` from it (the end point is included, the start is not). */
export function arcPoints(arc: Arc, tolerance = 2): Pt[] {
  const { center, radius, start, sweep } = arc;
  const maxStep =
    radius <= tolerance ? Math.PI : 2 * Math.acos(Math.max(0, 1 - tolerance / radius));
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / Math.max(maxStep, 1e-3)));
  const out: Pt[] = [];
  for (let i = 1; i <= n; i++) {
    const a = start + (sweep * i) / n;
    out.push({ x: center.x + radius * Math.cos(a), y: center.y + radius * Math.sin(a) });
  }
  return out;
}

/** Turns a ring with bulges (`bulges[i]` for the segment from point i to i+1) into a plain ring of straight segments. */
export function flattenBulges(
  points: readonly Pt[],
  bulges: readonly number[] | undefined,
  tolerance = 2,
  closed = true,
): Pt[] {
  const out: Pt[] = points.length ? [points[0]!] : [];
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    const p0 = points[i]!;
    const p1 = points[(i + 1) % points.length]!;
    const arc = bulgeToArc(p0, p1, bulges?.[i] ?? 0);
    if (arc) out.push(...arcPoints(arc, tolerance).slice(0, -1), p1);
    else out.push(p1);
  }
  if (closed && out.length > 1) out.pop(); // the last point repeats the first
  return out;
}

/** A regular polygon approximating a circle so no chord is further than `tolerance` from it. */
export function circleRing(center: Pt, radius: number, tolerance = 2): Pt[] {
  const arc: Arc = { center, radius, start: 0, sweep: 2 * Math.PI };
  const pts = arcPoints(arc, tolerance);
  return pts.length >= 3
    ? pts
    : [pts[0]!, { x: center.x - radius, y: center.y }, { x: center.x, y: center.y - radius }];
}
