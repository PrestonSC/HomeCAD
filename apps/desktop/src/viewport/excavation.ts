import { worldTransformOf } from '@homecad/assemblies';
import type { ProjectDocument } from '@homecad/core';
import { transformPoint } from '@homecad/core';
import {
  difference,
  offsetPolygons,
  pointInPolygon,
  polygonArea,
  triangulate,
  type Polygon,
} from '@homecad/geometry';
import type { TerrainMesh, TerrainQuery } from '@homecad/site';

/** A floor that sits below the ground: the hole it makes, and how much earth comes out. */
export interface Excavation {
  readonly assemblyId: string;
  readonly outline: Polygon;
  /** Average depth of the cut below the ground, mm. */
  readonly depth: number;
  /** mm³. */
  readonly volume: number;
}

/** Further than a floor's edge the digging goes (walls, footings, working room), mm. */
export const OVER_DIG = 450;
/** A floor is "below grade" when it is lower than the ground by at least this, mm. */
const BELOW = 300;

/**
 * The places the ground has to be dug out for: every floor on a level that is lower than the ground under it. A basement or a
 * garden-level floor on a slope gets a hole in the terrain, so the ground surface does not run through the building.
 */
export function excavationsOf(doc: ProjectDocument, terrain: TerrainQuery): Excavation[] {
  const out: Excavation[] = [];
  for (const a of Object.values(doc.assemblies)) {
    if (a.type !== 'floor' || a.host.kind !== 'level') continue;
    const outer = (a.params['outline'] as { outer?: Array<{ x: number; y: number }> } | undefined)
      ?.outer;
    if (!outer || outer.length < 3) continue;
    const world = worldTransformOf(doc, a);
    const ring = outer.map((p) => {
      const w = transformPoint(world, { x: p.x, y: p.y, z: 0 });
      return { x: w.x, y: w.y };
    });
    const floorZ = world.position.z;
    const samples = [...ring, centroid(ring)];
    const ground = samples.reduce((s, p) => s + terrain.elevationAt(p.x, p.y), 0) / samples.length;
    if (ground - floorZ < BELOW) continue;
    const grown = offsetPolygons([{ outer: ring }], OVER_DIG)[0];
    if (!grown) continue;
    const depth = ground - floorZ;
    out.push({
      assemblyId: a.id,
      outline: grown,
      depth,
      volume: polygonArea({ outer: ring }) * depth,
    });
  }
  return out;
}

const centroid = (r: ReadonlyArray<{ x: number; y: number }>) => ({
  x: r.reduce((s, p) => s + p.x, 0) / r.length,
  y: r.reduce((s, p) => s + p.y, 0) / r.length,
});

/** The terrain with the excavations cut out of it: triangles they touch are cut to the hole's edge and re-meshed. */
export function cutTerrain(
  mesh: TerrainMesh,
  holes: readonly Polygon[],
  terrain: TerrainQuery,
): TerrainMesh {
  if (holes.length === 0) return mesh;
  const box = holes.map((h) => {
    const xs = h.outer.map((p) => p.x);
    const ys = h.outer.map((p) => p.y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  const pos: number[] = [];
  const idx: number[] = [];
  const push = (x: number, y: number, z: number): number => {
    pos.push(x, y, z);
    return pos.length / 3 - 1;
  };
  const P = mesh.positions;
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const a = mesh.indices[i]! * 3;
    const b = mesh.indices[i + 1]! * 3;
    const c = mesh.indices[i + 2]! * 3;
    const tri = [
      { x: P[a]!, y: P[a + 1]!, z: P[a + 2]! },
      { x: P[b]!, y: P[b + 1]!, z: P[b + 2]! },
      { x: P[c]!, y: P[c + 1]!, z: P[c + 2]! },
    ];
    const x0 = Math.min(tri[0]!.x, tri[1]!.x, tri[2]!.x);
    const x1 = Math.max(tri[0]!.x, tri[1]!.x, tri[2]!.x);
    const y0 = Math.min(tri[0]!.y, tri[1]!.y, tri[2]!.y);
    const y1 = Math.max(tri[0]!.y, tri[1]!.y, tri[2]!.y);
    const near = holes.filter((_, k) => {
      const q = box[k]!;
      return x1 >= q.x0 && x0 <= q.x1 && y1 >= q.y0 && y0 <= q.y1;
    });
    if (near.length === 0) {
      idx.push(
        push(tri[0]!.x, tri[0]!.y, tri[0]!.z),
        push(tri[1]!.x, tri[1]!.y, tri[1]!.z),
        push(tri[2]!.x, tri[2]!.y, tri[2]!.z),
      );
      continue;
    }
    const left = difference([{ outer: tri.map((t) => ({ x: t.x, y: t.y })) }], near);
    for (const poly of left) {
      const t = triangulate(poly);
      const base = pos.length / 3;
      for (let v = 0; v + 1 < t.vertices.length; v += 2) {
        const x = t.vertices[v]!;
        const y = t.vertices[v + 1]!;
        pos.push(x, y, terrain.elevationAt(x, y));
      }
      for (const k of t.indices) idx.push(base + k);
    }
  }
  return { positions: Float32Array.from(pos), indices: Uint32Array.from(idx) };
}

/** Contour segments (x0, y0, x1, y1, elevation) that are not inside a hole. */
export function cutContours(flat: readonly number[], holes: readonly Polygon[]): number[] {
  if (holes.length === 0) return [...flat];
  const out: number[] = [];
  for (let i = 0; i + 4 < flat.length; i += 5) {
    const m = { x: (flat[i]! + flat[i + 2]!) / 2, y: (flat[i + 1]! + flat[i + 3]!) / 2 };
    if (holes.some((h) => pointInPolygon(m, h))) continue;
    out.push(flat[i]!, flat[i + 1]!, flat[i + 2]!, flat[i + 3]!, flat[i + 4]!);
  }
  return out;
}
