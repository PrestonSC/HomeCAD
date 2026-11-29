import type { Terrain, Vec2, Vec3 } from '@homecad/core';
import Delaunator from 'delaunator';

/** What generators and the viewport ask of the ground. All lengths in mm, z up. */
export interface TerrainQuery {
  /** Ground height at a point. Outside the surveyed area it is the height of the nearest surveyed point. */
  elevationAt(x: number, y: number): number;
  /** The unit normal of the ground at a point (pointing up). */
  normalAt(x: number, y: number): Vec3;
  /** Steepest slope at a point, as rise over run (0.5 is a 2:1 slope). */
  slopeAt(x: number, y: number): number;
  /** Points along a path, `step` apart, with their distance along it and the ground height there. */
  profileAlong(path: readonly Vec2[], step: number): ProfilePoint[];
  /** Contour lines at every `interval`, as segments (not chained), over the surveyed area or the given bounds. */
  contours(interval: number, bounds?: Bounds2): ContourLine[];
  /** The surface as triangles, for drawing; `bounds` sets the area for a flat or planar terrain. */
  mesh(bounds?: Bounds2): TerrainMesh;
  /** The range of heights within the bounds (or the surveyed area). */
  heightRange(bounds?: Bounds2): { min: number; max: number };
}

export interface ProfilePoint {
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
export interface Bounds2 {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}
export interface ContourLine {
  readonly elevation: number;
  readonly segments: ReadonlyArray<readonly [Vec2, Vec2]>;
}
export interface TerrainMesh {
  /** x, y, z of each vertex. */
  readonly positions: Float32Array;
  /** Three vertex numbers per triangle. */
  readonly indices: Uint32Array;
}

const DEFAULT_BOUNDS: Bounds2 = { x0: -30_000, y0: -30_000, x1: 30_000, y1: 30_000 };
/** Breaklines are sampled this finely so the triangulation follows them. */
const BREAKLINE_STEP = 500;

const cross = (ax: number, ay: number, bx: number, by: number): number => ax * by - ay * bx;

/** A terrain from the project's `site.terrain`: flat, a plane, or a triangulated survey. */
export function createTerrain(terrain: Terrain, area?: Bounds2): TerrainQuery {
  switch (terrain.kind) {
    case 'flat':
      return planar(terrain.elevation, 0, 0, 0, 0, area);
    case 'plane':
      return planar(
        terrain.origin.z,
        terrain.slopeX,
        terrain.slopeY,
        terrain.origin.x,
        terrain.origin.y,
        area,
      );
    case 'tin':
      return tin(terrain, area);
  }
}

function planar(
  z0: number,
  sx: number,
  sy: number,
  ox: number,
  oy: number,
  area: Bounds2 | undefined,
): TerrainQuery {
  const z = (x: number, y: number): number => z0 + sx * (x - ox) + sy * (y - oy);
  const len = Math.hypot(sx, sy, 1);
  const flat: Vec3 = { x: -sx / len, y: -sy / len, z: 1 / len };
  const grid = (b: Bounds2): TerrainMesh => ({
    positions: new Float32Array([
      b.x0,
      b.y0,
      z(b.x0, b.y0),
      b.x1,
      b.y0,
      z(b.x1, b.y0),
      b.x1,
      b.y1,
      z(b.x1, b.y1),
      b.x0,
      b.y1,
      z(b.x0, b.y1),
    ]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  return finish({
    elevationAt: z,
    normalAt: () => flat,
    slopeAt: () => Math.hypot(sx, sy),
    meshOf: (b) => grid(b ?? area ?? DEFAULT_BOUNDS),
    area: area ?? DEFAULT_BOUNDS,
  });
}

interface Core {
  elevationAt(x: number, y: number): number;
  normalAt(x: number, y: number): Vec3;
  slopeAt(x: number, y: number): number;
  meshOf(b?: Bounds2): TerrainMesh;
  area: Bounds2;
}

/** The queries that follow from a surface and its mesh: profiles, contours, height range. */
function finish(c: Core): TerrainQuery {
  return {
    elevationAt: c.elevationAt,
    normalAt: c.normalAt,
    slopeAt: c.slopeAt,
    profileAlong(path, step) {
      const out: ProfilePoint[] = [];
      let s = 0;
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i]!;
        const b = path[i + 1]!;
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        const n = Math.max(1, Math.ceil(L / step));
        for (let k = i === 0 ? 0 : 1; k <= n; k++) {
          const x = a.x + ((b.x - a.x) * k) / n;
          const y = a.y + ((b.y - a.y) * k) / n;
          out.push({ s: s + (L * k) / n, x, y, z: c.elevationAt(x, y) });
        }
        s += L;
      }
      return out;
    },
    contours(interval, bounds) {
      return contoursOf(c.meshOf(bounds), interval);
    },
    mesh: (b) => c.meshOf(b),
    heightRange(bounds) {
      const m = c.meshOf(bounds);
      let min = Infinity;
      let max = -Infinity;
      for (let i = 2; i < m.positions.length; i += 3) {
        min = Math.min(min, m.positions[i]!);
        max = Math.max(max, m.positions[i]!);
      }
      return { min, max };
    },
  };
}

/** Contour segments by walking the triangles: where a level crosses a triangle, one segment. */
export function contoursOf(mesh: TerrainMesh, interval: number): ContourLine[] {
  if (!(interval > 0)) throw new RangeError('The contour interval must be positive');
  const { positions: p, indices: t } = mesh;
  const levels = new Map<number, Array<readonly [Vec2, Vec2]>>();
  for (let i = 0; i < t.length; i += 3) {
    const v = [t[i]!, t[i + 1]!, t[i + 2]!].map((n) => ({
      x: p[n * 3]!,
      y: p[n * 3 + 1]!,
      z: p[n * 3 + 2]!,
    }));
    const lo = Math.min(v[0]!.z, v[1]!.z, v[2]!.z);
    const hi = Math.max(v[0]!.z, v[1]!.z, v[2]!.z);
    for (let k = Math.ceil(lo / interval - 1e-9); k * interval <= hi + 1e-9; k++) {
      const level = k * interval;
      // a level exactly at a vertex would make zero-length segments, so nudge those off the level
      const pts: Vec2[] = [];
      for (let e = 0; e < 3; e++) {
        const a = v[e]!;
        const b = v[(e + 1) % 3]!;
        const za = a.z - level;
        const zb = b.z - level;
        if ((za < 0 && zb >= 0) || (za >= 0 && zb < 0)) {
          const f = za / (za - zb);
          pts.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
        }
      }
      if (pts.length === 2 && Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y) > 1e-6) {
        const seg = levels.get(level) ?? [];
        seg.push([pts[0]!, pts[1]!]);
        levels.set(level, seg);
      }
    }
  }
  return [...levels]
    .sort((a, b) => a[0] - b[0])
    .map(([elevation, segments]) => ({ elevation, segments }));
}

function tin(t: Extract<Terrain, { kind: 'tin' }>, area: Bounds2 | undefined): TerrainQuery {
  // survey points, plus points along each breakline, so the triangles run along ridges and ditches
  const pts: Vec3[] = [];
  const at = new Map<string, number>();
  // two points at the same place are one point: a breakline's height wins over a survey shot
  const add = (p: Vec3): void => {
    const key = `${Math.round(p.x)},${Math.round(p.y)}`;
    const i = at.get(key);
    if (i === undefined) {
      at.set(key, pts.length);
      pts.push(p);
    } else pts[i] = p;
  };
  t.points.forEach(add);
  for (const line of t.breaklines ?? [])
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i]!;
      const b = line[i + 1]!;
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / BREAKLINE_STEP));
      for (let k = i === 0 ? 0 : 1; k <= n; k++)
        pts.push({
          x: a.x + ((b.x - a.x) * k) / n,
          y: a.y + ((b.y - a.y) * k) / n,
          z: a.z + ((b.z - a.z) * k) / n,
        });
    }
  const coords = new Float64Array(pts.length * 2);
  pts.forEach((p, i) => {
    coords[i * 2] = p.x;
    coords[i * 2 + 1] = p.y;
  });
  const d = new Delaunator(coords);
  const tri = d.triangles;
  const clip = t.boundary;
  const keep: number[] = [];
  for (let i = 0; i < tri.length; i += 3) {
    const a = pts[tri[i]!]!;
    const b = pts[tri[i + 1]!]!;
    const c = pts[tri[i + 2]!]!;
    if (clip && !inside(clip, (a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3)) continue;
    keep.push(tri[i]!, tri[i + 1]!, tri[i + 2]!);
  }
  const indices = Uint32Array.from(keep);
  const positions = new Float32Array(pts.length * 3);
  pts.forEach((p, i) => positions.set([p.x, p.y, p.z], i * 3));

  // a grid of buckets, each listing the triangles that touch it
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  const triCount = indices.length / 3;
  const cells = Math.max(1, Math.ceil(Math.sqrt(triCount / 2)));
  const cw = Math.max((x1 - x0) / cells, 1e-6);
  const ch = Math.max((y1 - y0) / cells, 1e-6);
  const buckets: number[][] = Array.from({ length: cells * cells }, () => []);
  const cx = (x: number): number => Math.min(cells - 1, Math.max(0, Math.floor((x - x0) / cw)));
  const cy = (y: number): number => Math.min(cells - 1, Math.max(0, Math.floor((y - y0) / ch)));
  for (let k = 0; k < triCount; k++) {
    const vs = [indices[k * 3]!, indices[k * 3 + 1]!, indices[k * 3 + 2]!].map((i) => pts[i]!);
    const bx0 = cx(Math.min(...vs.map((v) => v.x)));
    const bx1 = cx(Math.max(...vs.map((v) => v.x)));
    const by0 = cy(Math.min(...vs.map((v) => v.y)));
    const by1 = cy(Math.max(...vs.map((v) => v.y)));
    for (let by = by0; by <= by1; by++)
      for (let bx = bx0; bx <= bx1; bx++) buckets[by * cells + bx]!.push(k);
  }

  const find = (x: number, y: number): { k: number; u: number; v: number; w: number } | null => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return null;
    for (const k of buckets[cy(y) * cells + cx(x)]!) {
      const a = pts[indices[k * 3]!]!;
      const b = pts[indices[k * 3 + 1]!]!;
      const c = pts[indices[k * 3 + 2]!]!;
      const det = cross(b.x - a.x, b.y - a.y, c.x - a.x, c.y - a.y);
      if (Math.abs(det) < 1e-12) continue;
      const v = cross(x - a.x, y - a.y, c.x - a.x, c.y - a.y) / det;
      const w = cross(b.x - a.x, b.y - a.y, x - a.x, y - a.y) / det;
      const u = 1 - v - w;
      const e = -1e-9;
      if (u >= e && v >= e && w >= e) return { k, u, v, w };
    }
    return null;
  };
  const nearest = (x: number, y: number): Vec3 => {
    let best = pts[0]!;
    let bd = Infinity;
    for (const p of pts) {
      const dd = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (dd < bd) {
        bd = dd;
        best = p;
      }
    }
    return best;
  };
  const tri3 = (k: number): [Vec3, Vec3, Vec3] => [
    pts[indices[k * 3]!]!,
    pts[indices[k * 3 + 1]!]!,
    pts[indices[k * 3 + 2]!]!,
  ];
  const normalOf = (k: number): Vec3 => {
    const [a, b, c] = tri3(k);
    const ux = b.x - a.x,
      uy = b.y - a.y,
      uz = b.z - a.z;
    const vx = c.x - a.x,
      vy = c.y - a.y,
      vz = c.z - a.z;
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (nz < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    return { x: nx / l, y: ny / l, z: nz / l };
  };
  const mesh: TerrainMesh = { positions, indices };
  return finish({
    elevationAt(x, y) {
      const h = find(x, y);
      if (!h) return nearest(x, y).z;
      const [a, b, c] = tri3(h.k);
      return a.z * h.u + b.z * h.v + c.z * h.w;
    },
    normalAt(x, y) {
      const h = find(x, y);
      return h ? normalOf(h.k) : { x: 0, y: 0, z: 1 };
    },
    slopeAt(x, y) {
      const n = this.normalAt(x, y);
      return Math.hypot(n.x, n.y) / Math.max(n.z, 1e-9);
    },
    meshOf: () => mesh,
    area: area ?? { x0, y0, x1, y1 },
  });
}

function inside(poly: readonly Vec2[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
