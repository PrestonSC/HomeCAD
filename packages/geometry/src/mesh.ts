import type { Vec3 } from '@homecad/core';
import type { Box3 } from './resolved-part';
import { normalizePolygon, ringArea, triangulate, type Polygon, type Pt } from './polygon';

/**
 * Triangles as flat arrays, ready for the GPU and for manifold. Every face has its own vertices with a flat normal, so
 * sharp edges stay sharp. Triangles are counter-clockwise seen from outside.
 */
export interface MeshData {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
}

/** Accumulates triangles, then freezes them into a `MeshData`. */
export class MeshBuilder {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly idx: number[] = [];

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  /** Adds one triangle (counter-clockwise from outside); its normal is computed from the corners. */
  triangle(a: Vec3, b: Vec3, c: Vec3): void {
    const ux = b.x - a.x,
      uy = b.y - a.y,
      uz = b.z - a.z;
    const vx = c.x - a.x,
      vy = c.y - a.y,
      vz = c.z - a.z;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-12) return; // a sliver with no area adds nothing
    nx /= len;
    ny /= len;
    nz /= len;
    const base = this.pos.length / 3;
    for (const p of [a, b, c]) {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(nx, ny, nz);
    }
    this.idx.push(base, base + 1, base + 2);
  }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3): void {
    this.triangle(a, b, c);
    this.triangle(a, c, d);
  }

  build(): MeshData {
    return {
      positions: Float32Array.from(this.pos),
      normals: Float32Array.from(this.nor),
      indices: Uint32Array.from(this.idx),
    };
  }
}

/** Maps a point of the 2D shape (`u`, `v`) at depth `w` along the extrusion to a 3D point. Must keep handedness (an even axis permutation). */
export type AxisMap = (u: number, v: number, w: number) => Vec3;

/** Shape in x,y; depth along z. */
export const MAP_XY_Z: AxisMap = (u, v, w) => ({ x: u, y: v, z: w });
/** Shape in y,z; depth along x: the frame of a board. */
export const MAP_YZ_X: AxisMap = (u, v, w) => ({ x: w, y: u, z: v });

/**
 * Extrudes a 2D region from depth 0 to `depth`. Caps are triangulated (holes included) and every boundary edge becomes a
 * quad with the outward normal, so the result is a closed solid.
 */
export function extrude(b: MeshBuilder, poly: Polygon, depth: number, map: AxisMap): void {
  const n = normalizePolygon(poly);
  const t = triangulate(n);
  const v = t.vertices;
  const pt = (i: number): Pt => ({ x: v[i * 2]!, y: v[i * 2 + 1]! });
  for (let i = 0; i < t.indices.length; i += 3) {
    const p0 = pt(t.indices[i]!);
    const p1 = pt(t.indices[i + 1]!);
    const p2 = pt(t.indices[i + 2]!);
    b.triangle(map(p0.x, p0.y, depth), map(p1.x, p1.y, depth), map(p2.x, p2.y, depth)); // top cap
    b.triangle(map(p0.x, p0.y, 0), map(p2.x, p2.y, 0), map(p1.x, p1.y, 0)); // bottom cap, facing the other way
  }
  for (const ring of [n.outer, ...(n.holes ?? [])]) {
    if (Math.abs(ringArea(ring)) < 1e-12) continue;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const c = ring[(i + 1) % ring.length]!;
      // counter-clockwise outer rings and clockwise holes both have the material on the left of travel
      b.quad(map(a.x, a.y, 0), map(c.x, c.y, 0), map(c.x, c.y, depth), map(a.x, a.y, depth));
    }
  }
}

// ───────────────────────────── measurements ─────────────────────────────

export function meshBounds(m: MeshData): Box3 {
  const p = m.positions;
  if (p.length === 0) return { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } };
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    x0 = Math.min(x0, p[i]!);
    x1 = Math.max(x1, p[i]!);
    y0 = Math.min(y0, p[i + 1]!);
    y1 = Math.max(y1, p[i + 1]!);
    z0 = Math.min(z0, p[i + 2]!);
    z1 = Math.max(z1, p[i + 2]!);
  }
  return { min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } };
}

/** Volume of a closed mesh (divergence theorem). Positive when triangles face outward; accumulated in doubles. */
export function meshVolume(m: MeshData): number {
  const p = m.positions;
  let v = 0;
  for (let i = 0; i < m.indices.length; i += 3) {
    const a = m.indices[i]! * 3;
    const b = m.indices[i + 1]! * 3;
    const c = m.indices[i + 2]! * 3;
    v +=
      (p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) -
        p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) +
        p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!)) /
      6;
  }
  return v;
}

export function meshArea(m: MeshData): number {
  const p = m.positions;
  let a = 0;
  for (let i = 0; i < m.indices.length; i += 3)
    a += triangleArea(p, m.indices[i]! * 3, m.indices[i + 1]! * 3, m.indices[i + 2]! * 3);
  return a;
}

function triangleArea(p: Float32Array, a: number, b: number, c: number): number {
  const ux = p[b]! - p[a]!,
    uy = p[b + 1]! - p[a + 1]!,
    uz = p[b + 2]! - p[a + 2]!;
  const vx = p[c]! - p[a]!,
    vy = p[c + 1]! - p[a + 1]!,
    vz = p[c + 2]! - p[a + 2]!;
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
}

/** The six faces boards and boxes are cut and measured by (domain-model.md: PartFace) and the outward axis each one faces. */
export const FACE_AXES = {
  top: [0, 0, 1],
  bottom: [0, 0, -1],
  right: [0, 1, 0],
  left: [0, -1, 0],
  end: [1, 0, 0],
  start: [-1, 0, 0],
} as const;
export type FaceName = keyof typeof FACE_AXES;

/** Area of each axis-aligned face: the triangles whose normal points along that axis. Faces the shape does not have are absent. */
export function faceAreas(m: MeshData): Partial<Record<FaceName, number>> {
  const out: Partial<Record<FaceName, number>> = {};
  const p = m.positions;
  for (let i = 0; i < m.indices.length; i += 3) {
    const a = m.indices[i]! * 3;
    const nx = m.normals[a]!;
    const ny = m.normals[a + 1]!;
    const nz = m.normals[a + 2]!;
    for (const [name, [ax, ay, az]] of Object.entries(FACE_AXES) as Array<
      [FaceName, readonly [number, number, number]]
    >) {
      if (nx * ax + ny * ay + nz * az > 0.9999) {
        out[name] =
          (out[name] ?? 0) + triangleArea(p, a, m.indices[i + 1]! * 3, m.indices[i + 2]! * 3);
        break;
      }
    }
  }
  return out;
}

// ───────────────────────────── feature edges ─────────────────────────────

/**
 * Edges worth drawing as lines: where two faces meet at more than `angleDeg` (20° by default), and open boundaries. Vertices
 * are matched by position (to 1 µm), since each face has its own copies. Returns pairs of points as x,y,z,x,y,z.
 */
export function featureEdges(m: MeshData, angleDeg = 20): Float32Array {
  const cosLimit = Math.cos((angleDeg * Math.PI) / 180);
  const q = (x: number): number => Math.round(x * 1000);
  const keyOf = (i: number): string =>
    `${q(m.positions[i * 3]!)},${q(m.positions[i * 3 + 1]!)},${q(m.positions[i * 3 + 2]!)}`;
  const edges = new Map<
    string,
    { a: number; b: number; normals: Array<[number, number, number]> }
  >();
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [m.indices[t]!, m.indices[t + 1]!, m.indices[t + 2]!];
    const n: [number, number, number] = [
      m.normals[tri[0]! * 3]!,
      m.normals[tri[0]! * 3 + 1]!,
      m.normals[tri[0]! * 3 + 2]!,
    ];
    for (let k = 0; k < 3; k++) {
      const a = tri[k]!;
      const b = tri[(k + 1) % 3]!;
      const ka = keyOf(a);
      const kb = keyOf(b);
      if (ka === kb) continue;
      const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const e = edges.get(key);
      if (e) e.normals.push(n);
      else edges.set(key, { a, b, normals: [n] });
    }
  }
  const out: number[] = [];
  for (const e of edges.values()) {
    const [n0, n1] = e.normals;
    const sharp =
      e.normals.length !== 2 || n0![0] * n1![0] + n0![1] * n1![1] + n0![2] * n1![2] < cosLimit;
    if (!sharp) continue;
    out.push(
      m.positions[e.a * 3]!,
      m.positions[e.a * 3 + 1]!,
      m.positions[e.a * 3 + 2]!,
      m.positions[e.b * 3]!,
      m.positions[e.b * 3 + 1]!,
      m.positions[e.b * 3 + 2]!,
    );
  }
  return Float32Array.from(out);
}
