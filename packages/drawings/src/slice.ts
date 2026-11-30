import {
  difference,
  normalizePolygon,
  ringArea,
  union,
  type Polygon,
  type Pt,
} from '@homecad/geometry';
import type { Vec3 } from '@homecad/core';

const q = (n: number): number => Math.round(n * 20); // 0.05 mm buckets join the ends of cut segments
const key = (p: Pt): string => `${q(p.x)},${q(p.y)}`;

/**
 * The outline of a solid where the horizontal plane `z` cuts it, as polygons with holes.
 * `tris` are three points per triangle, counter-clockwise from outside.
 */
export function sliceAtZ(tris: readonly Vec3[], z: number): Polygon[] {
  // nudge off the plane so a face lying exactly on it is not seen as a cut
  const c = z + 0.001;
  const next = new Map<string, { to: Pt; from: Pt }[]>();
  for (let i = 0; i + 2 < tris.length; i += 3) {
    const a = tris[i]!,
      b = tris[i + 1]!,
      d = tris[i + 2]!;
    const pts: Pt[] = [];
    for (const [p, r] of [
      [a, b],
      [b, d],
      [d, a],
    ] as const) {
      if (p.z < c !== r.z < c) {
        const t = (c - p.z) / (r.z - p.z);
        pts.push({ x: p.x + (r.x - p.x) * t, y: p.y + (r.y - p.y) * t });
      }
    }
    if (pts.length !== 2) continue;
    // the face normal decides which way round: the inside of the solid stays on the left
    const nx = (b.y - a.y) * (d.z - a.z) - (b.z - a.z) * (d.y - a.y);
    const ny = (b.z - a.z) * (d.x - a.x) - (b.x - a.x) * (d.z - a.z);
    const tx = -ny,
      ty = nx;
    let [s, e] = [pts[0]!, pts[1]!];
    if ((e.x - s.x) * tx + (e.y - s.y) * ty < 0) [s, e] = [e, s];
    if (key(s) === key(e)) continue;
    const list = next.get(key(s)) ?? [];
    list.push({ from: s, to: e });
    next.set(key(s), list);
  }

  const rings: Pt[][] = [];
  for (const [startKey, list] of next) {
    while (list.length > 0) {
      const ring: Pt[] = [];
      let edge = list.pop()!;
      const origin = startKey;
      ring.push(edge.from);
      for (let guard = 0; guard < 100_000; guard++) {
        const k = key(edge.to);
        if (k === origin) {
          rings.push(ring);
          break;
        }
        ring.push(edge.to);
        const options = next.get(k);
        const following = options?.pop();
        if (!following) break; // an open chain: the mesh is not closed here; drop it
        edge = following;
      }
    }
  }

  const outers: Polygon[] = [];
  const holes: Polygon[] = [];
  for (const r of rings) {
    const area = ringArea(r);
    if (Math.abs(area) < 1e-3) continue;
    if (area > 0) outers.push({ outer: r });
    else holes.push({ outer: [...r].reverse() });
  }
  if (outers.length === 0) return [];
  const solid = union(outers);
  return (holes.length > 0 ? difference(solid, union(holes)) : solid).map(normalizePolygon);
}
