import {
  dot3,
  length3,
  lerp3,
  mat4TransformPoint,
  normalize3,
  sub3,
  type Vec3,
} from '@homecad/core';
import type { ResolvedPart } from './resolved-part';
import { fromPlane, planeFrame, toPlane, type WorkingPlane } from './space';

export type SnapKind =
  | 'endpoint'
  | 'midpoint'
  | 'center'
  | 'face'
  | 'edge'
  | 'grid'
  | 'perpendicular'
  | 'parallel'
  | 'extension'
  | 'axis';

/** Lower wins when two candidates are about as close on screen. In pixels of "extra distance" each kind costs. */
const PRIORITY: Readonly<Record<SnapKind, number>> = {
  endpoint: 0,
  midpoint: 3,
  center: 5,
  face: 8,
  perpendicular: 9,
  parallel: 10,
  extension: 10,
  axis: 11,
  edge: 12,
  grid: 16,
};

const NAMES: Readonly<Record<SnapKind, string>> = {
  endpoint: 'Endpoint',
  midpoint: 'Midpoint',
  center: 'Center',
  face: 'Face',
  edge: 'On edge',
  grid: 'Grid',
  perpendicular: 'Perpendicular',
  parallel: 'Parallel',
  extension: 'Extension',
  axis: 'Axis',
};

export const ALL_SNAPS: ReadonlySet<SnapKind> = new Set(Object.keys(PRIORITY) as SnapKind[]);

export interface SnapResult {
  readonly point: Vec3;
  readonly kind: SnapKind;
  /** For the tooltip: "Endpoint · 2x4". */
  readonly label: string;
  readonly partId?: string;
  /** The line an inference follows, so the viewport can draw it. */
  readonly guide?: readonly [Vec3, Vec3];
}

// ───────────────────────────── features ─────────────────────────────

interface Segment {
  readonly a: Vec3;
  readonly b: Vec3;
}
export interface PartFeatures {
  readonly points: ReadonlyArray<{
    readonly p: Vec3;
    readonly kind: 'endpoint' | 'midpoint' | 'center' | 'face';
  }>;
  readonly edges: readonly Segment[];
}

/** The snap points and edges of a part's box, in world space: 8 corners, 12 edge midpoints, 6 face centres, the centre. */
export function partFeatures(part: ResolvedPart): PartFeatures {
  const { min, max } = part.localBounds;
  const m = part.worldTransform;
  const w = (x: number, y: number, z: number): Vec3 => mat4TransformPoint(m, { x, y, z });
  const xs = [min.x, max.x];
  const ys = [min.y, max.y];
  const zs = [min.z, max.z];
  const corners: Vec3[] = [];
  for (const x of xs) for (const y of ys) for (const z of zs) corners.push(w(x, y, z));
  // corner index = 4·ix + 2·iy + iz: edges join corners that differ in exactly one bit
  const edges: Segment[] = [];
  for (let i = 0; i < 8; i++)
    for (const bit of [1, 2, 4])
      if (!(i & bit)) edges.push({ a: corners[i]!, b: corners[i | bit]! });
  const cx = (min.x + max.x) / 2;
  const cy = (min.y + max.y) / 2;
  const cz = (min.z + max.z) / 2;
  const points: Array<PartFeatures['points'][number]> = [
    ...corners.map((p) => ({ p, kind: 'endpoint' as const })),
    ...edges.map((e) => ({ p: lerp3(e.a, e.b, 0.5), kind: 'midpoint' as const })),
    { p: w(cx, cy, cz), kind: 'center' as const },
    { p: w(min.x, cy, cz), kind: 'face' as const },
    { p: w(max.x, cy, cz), kind: 'face' as const },
    { p: w(cx, min.y, cz), kind: 'face' as const },
    { p: w(cx, max.y, cz), kind: 'face' as const },
    { p: w(cx, cy, min.z), kind: 'face' as const },
    { p: w(cx, cy, max.z), kind: 'face' as const },
  ];
  return { points, edges };
}

// ───────────────────────────── spatial index ─────────────────────────────

/** Parts bucketed by where their bounding boxes are, so a query looks at the few parts near the cursor, not at all of them. */
export class PartIndex {
  private readonly cells = new Map<string, ResolvedPart[]>();

  constructor(
    parts: Iterable<ResolvedPart>,
    private readonly cell = 2000,
  ) {
    for (const p of parts) {
      const { min, max } = p.bbox;
      for (let x = Math.floor(min.x / cell); x <= Math.floor(max.x / cell); x++)
        for (let y = Math.floor(min.y / cell); y <= Math.floor(max.y / cell); y++) {
          const k = `${x},${y}`;
          const list = this.cells.get(k);
          if (list) list.push(p);
          else this.cells.set(k, [p]);
        }
    }
  }

  /** Parts whose boxes come within `radius` (mm) of `p`, in the horizontal plane (any height). Each once. */
  near(p: Vec3, radius: number): ResolvedPart[] {
    const out = new Set<ResolvedPart>();
    for (
      let x = Math.floor((p.x - radius) / this.cell);
      x <= Math.floor((p.x + radius) / this.cell);
      x++
    )
      for (
        let y = Math.floor((p.y - radius) / this.cell);
        y <= Math.floor((p.y + radius) / this.cell);
        y++
      )
        for (const part of this.cells.get(`${x},${y}`) ?? []) {
          const b = part.bbox;
          if (
            p.x >= b.min.x - radius &&
            p.x <= b.max.x + radius &&
            p.y >= b.min.y - radius &&
            p.y <= b.max.y + radius
          )
            out.add(part);
        }
    return [...out];
  }
}

// ───────────────────────────── finding a snap ─────────────────────────────

export interface Screen {
  readonly x: number;
  readonly y: number;
}

export interface SnapQuery {
  /** The cursor, in pixels. */
  readonly cursor: Screen;
  /** The point under the cursor on the working plane. */
  readonly world: Vec3;
  readonly plane: WorkingPlane;
  /** World → pixels, or `null` if the point cannot be shown (behind the camera). */
  readonly project: (p: Vec3) => Screen | null;
  readonly index: PartIndex;
  /** How far, in mm on the plane, to look for parts around the cursor. */
  readonly worldRadius: number;
  /** Pixels within which a snap grabs the cursor. Default 12. */
  readonly radiusPx?: number;
  readonly enabled?: ReadonlySet<SnapKind>;
  /** Grid spacing in mm on the plane, or `null` for none. */
  readonly gridSize?: number | null;
  /** With a grid, always land on the nearest grid point when nothing else is near (not only when the cursor is close to one). */
  readonly gridForce?: boolean;
  /** Corners and ends that are not parts: the ends of a wall's centre line, the corners of a slab or a sketch. */
  readonly points?: ReadonlyArray<{
    readonly p: Vec3;
    readonly kind: 'endpoint' | 'midpoint';
    readonly name?: string;
  }>;
  /** The previous point of what is being drawn: needed for perpendicular, parallel, extension and axis snaps. */
  readonly anchor?: Vec3 | undefined;
  /** Lock to the plane's x or y axis from the anchor (hold Shift). */
  readonly axisLock?: boolean;
  /**
   * Within this many degrees of the plane's x or y direction from the anchor, the point is pulled onto that direction, so a
   * right angle is easy to draw without Shift or a grid. Another snap close to the cursor (an endpoint, say) still wins.
   */
  readonly rightAngle?: number;
  /** Shown after the kind in the tooltip, e.g. the part's name. */
  readonly nameOf?: (part: ResolvedPart) => string;
}

const dist2 = (a: Screen, b: Screen): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Where the cursor lies along the screen segment a→b, as 0…1 (clamped only if `clamp`), and the screen distance to it. */
function nearestOnScreenSegment(
  c: Screen,
  a: Screen,
  b: Screen,
  clamp: boolean,
): { t: number; d: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 < 1e-9 ? 0 : ((c.x - a.x) * dx + (c.y - a.y) * dy) / len2;
  if (clamp) t = Math.max(0, Math.min(1, t));
  return { t, d: Math.hypot(c.x - (a.x + t * dx), c.y - (a.y + t * dy)) };
}

/**
 * The best snap for the cursor, or `null`. Candidates are the points and edges of nearby parts, the grid, and inferences from
 * the anchor (perpendicular and parallel to nearby edges, along their extensions, locked to an axis). Each is ranked by how
 * far it is from the cursor *on screen*, plus a small penalty for kinds that matter less (endpoints beat midpoints beat edges).
 */
export function findSnap(q: SnapQuery): SnapResult | null {
  const radius = q.radiusPx ?? 12;
  const on = q.enabled ?? ALL_SNAPS;
  let best: { score: number; result: SnapResult } | null = null;
  const consider = (
    kind: SnapKind,
    point: Vec3,
    d: number,
    extra: Partial<SnapResult> = {},
    name?: string,
  ): void => {
    if (!on.has(kind) || d > radius) return;
    const score = d + PRIORITY[kind];
    if (!best || score < best.score)
      best = {
        score,
        result: { point, kind, label: name ? `${NAMES[kind]} · ${name}` : NAMES[kind], ...extra },
      };
  };

  for (const x of q.points ?? []) {
    if (Math.abs(x.p.x - q.world.x) > q.worldRadius || Math.abs(x.p.y - q.world.y) > q.worldRadius)
      continue;
    const s = q.project(x.p);
    if (s) consider(x.kind, x.p, dist2(s, q.cursor), {}, x.name);
  }

  const parts = q.index.near(q.world, q.worldRadius);
  for (const part of parts) {
    const name = q.nameOf?.(part);
    const f = partFeatures(part);
    for (const { p, kind } of f.points) {
      const s = q.project(p);
      if (s) consider(kind, p, dist2(s, q.cursor), { partId: part.id }, name);
    }
    for (const e of f.edges) {
      const sa = q.project(e.a);
      const sb = q.project(e.b);
      if (!sa || !sb) continue;
      const near = nearestOnScreenSegment(q.cursor, sa, sb, true);
      consider('edge', lerp3(e.a, e.b, near.t), near.d, { partId: part.id }, name);
      if (q.anchor) inferFromEdge(e, q.anchor, q, consider, part.id, name);
    }
  }

  if (q.anchor && q.axisLock) {
    const f = planeFrame(q.plane);
    const a = toPlane(q.plane, q.anchor);
    const c = toPlane(q.plane, q.world);
    const alongX = Math.abs(c.x - a.x) >= Math.abs(c.y - a.y);
    // with a grid on, the length along the locked direction lands on the grid too (a straight line a whole number of grid steps long)
    const g = q.gridSize && q.gridSize > 0 ? q.gridSize : null;
    const snapTo = (v: number): number => (g ? Math.round(v / g) * g : v);
    const point = fromPlane(q.plane, alongX ? snapTo(c.x) : a.x, alongX ? a.y : snapTo(c.y), 0);
    const s = q.project(point);
    // locked axes always win: the user asked for them
    if (s) {
      const dir = alongX ? f.x : f.y;
      return {
        point,
        kind: 'axis',
        label: `${NAMES.axis} · ${alongX ? 'X' : 'Y'}`,
        guide: [q.anchor, { x: q.anchor.x + dir.x, y: q.anchor.y + dir.y, z: q.anchor.z + dir.z }],
      };
    }
  }

  if (q.anchor && q.rightAngle && q.rightAngle > 0 && !best) {
    const a = toPlane(q.plane, q.anchor);
    const c = toPlane(q.plane, q.world);
    const dx = c.x - a.x;
    const dy = c.y - a.y;
    const along = Math.max(Math.abs(dx), Math.abs(dy));
    const across = Math.min(Math.abs(dx), Math.abs(dy));
    if (along > 1e-6 && Math.atan2(across, along) <= (q.rightAngle * Math.PI) / 180) {
      const alongX = Math.abs(dx) >= Math.abs(dy);
      const g = q.gridSize && q.gridSize > 0 ? q.gridSize : null;
      const snapTo = (v: number): number => (g ? Math.round(v / g) * g : v);
      const point = fromPlane(q.plane, alongX ? snapTo(c.x) : a.x, alongX ? a.y : snapTo(c.y), 0);
      const f = planeFrame(q.plane);
      const dir = alongX ? f.x : f.y;
      return {
        point,
        kind: 'axis',
        label: `Right angle · ${alongX ? 'X' : 'Y'}`,
        guide: [q.anchor, { x: q.anchor.x + dir.x, y: q.anchor.y + dir.y, z: q.anchor.z + dir.z }],
      };
    }
  }

  if (q.gridSize && q.gridSize > 0) {
    const c = toPlane(q.plane, q.world);
    const g = fromPlane(
      q.plane,
      Math.round(c.x / q.gridSize) * q.gridSize,
      Math.round(c.y / q.gridSize) * q.gridSize,
      0,
    );
    const s = q.project(g);
    if (s) {
      if (q.gridForce && on.has('grid') && !best)
        best = { score: Infinity, result: { point: g, kind: 'grid', label: NAMES.grid } };
      else consider('grid', g, dist2(s, q.cursor));
    }
  }

  return best ? (best as { result: SnapResult }).result : null;
}

type Consider = (
  kind: SnapKind,
  point: Vec3,
  d: number,
  extra?: Partial<SnapResult>,
  name?: string,
) => void;

/** Perpendicular foot, parallel line and extension of one edge, as seen from the anchor. */
function inferFromEdge(
  e: Segment,
  anchor: Vec3,
  q: SnapQuery,
  consider: Consider,
  partId: string,
  name?: string,
): void {
  const dir = sub3(e.b, e.a);
  const len = length3(dir);
  if (len < 1e-9) return;
  const u = normalize3(dir);

  // perpendicular: the foot of the perpendicular from the anchor onto the edge's line, if it lies on the edge
  const t = dot3(sub3(anchor, e.a), u);
  if (t >= 0 && t <= len) {
    const foot = { x: e.a.x + u.x * t, y: e.a.y + u.y * t, z: e.a.z + u.z * t };
    const s = q.project(foot);
    if (s && length3(sub3(foot, anchor)) > 1e-6)
      consider('perpendicular', foot, dist2(s, q.cursor), { partId, guide: [anchor, foot] }, name);
  }

  // parallel: the line through the anchor with the edge's direction, at the cursor's nearest point on it
  const far = { x: anchor.x + u.x * 1e5, y: anchor.y + u.y * 1e5, z: anchor.z + u.z * 1e5 };
  const sa = q.project(anchor);
  const sf = q.project(far);
  if (sa && sf) {
    const near = nearestOnScreenSegment(q.cursor, sa, sf, false);
    if (near.t > 0)
      consider(
        'parallel',
        lerp3(anchor, far, near.t),
        near.d,
        { partId, guide: [anchor, far] },
        name,
      );
  }

  // extension: the edge's own line continued beyond either end
  for (const [from, sign] of [
    [e.b, 1],
    [e.a, -1],
  ] as const) {
    const tip = {
      x: from.x + u.x * sign * 1e5,
      y: from.y + u.y * sign * 1e5,
      z: from.z + u.z * sign * 1e5,
    };
    const s0 = q.project(from);
    const s1 = q.project(tip);
    if (!s0 || !s1) continue;
    const near = nearestOnScreenSegment(q.cursor, s0, s1, false);
    if (near.t > 0)
      consider('extension', lerp3(from, tip, near.t), near.d, { partId, guide: [from, tip] }, name);
  }
}
