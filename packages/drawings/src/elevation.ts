import type { Vec3 } from '@homecad/core';
import {
  union,
  type ItemLookup,
  type Polygon,
  type Pt,
  type ResolvedPart,
} from '@homecad/geometry';
import { hull } from './hull';
import { makeDrawing, type DrawItem, type Drawing2D, type Vec2 } from './model';
import { WorldMeshes, type WorldMesh } from './world-mesh';

/** The side of the building being looked at: `south` is the south face, seen by someone standing south of it. */
export type Side = 'north' | 'south' | 'east' | 'west';

/** Screen right and the direction of sight, in world axes (x east, y north, z up). */
const VIEWS: Readonly<Record<Side, { right: Vec3; forward: Vec3 }>> = {
  south: { right: { x: 1, y: 0, z: 0 }, forward: { x: 0, y: 1, z: 0 } },
  north: { right: { x: -1, y: 0, z: 0 }, forward: { x: 0, y: -1, z: 0 } },
  east: { right: { x: 0, y: 1, z: 0 }, forward: { x: -1, y: 0, z: 0 } },
  west: { right: { x: 0, y: -1, z: 0 }, forward: { x: 1, y: 0, z: 0 } },
};

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

export interface ElevationOptions {
  /** A cardinal side, or `axes` for any horizontal direction (sections, rotated buildings). */
  readonly side?: Side;
  readonly axes?: { readonly right: Vec3; readonly forward: Vec3 };
  /** Only parts that lie wholly between these distances along the line of sight (world units from the origin of `forward`). */
  readonly range?: { readonly from: number; readonly to: number };
  /** Only parts passing this are drawn. */
  readonly filter?: (p: ResolvedPart) => boolean;
  /** Draw the creases inside each part. Default true. */
  readonly featureEdges?: boolean;
  /** World z of a flat ground line, drawn across the view. Default 0; `null` for none. Ignored when `groundAt` is given. */
  readonly groundZ?: number | null;
  /** Ground height at a world point: the ground is then drawn as a profile line with earth hatch below it. */
  readonly groundAt?: (x: number, y: number) => number;
}

interface Placed {
  readonly part: ResolvedPart;
  readonly mesh: WorldMesh;
  /** Nearest and farthest the part reaches from the viewer, along the line of sight. */
  readonly near: number;
  readonly far: number;
}

/**
 * An elevation by the painter's algorithm: parts are drawn farthest first, each as a white-filled silhouette with its
 * outline, so nearer parts cover what is behind them. Parts that interpenetrate in depth can be drawn in the wrong order.
 */
export function elevation(
  parts: readonly ResolvedPart[],
  lookup: ItemLookup,
  o: ElevationOptions,
): Drawing2D {
  const view = o.axes ?? VIEWS[o.side ?? 'south'];
  const meshes = new WorldMeshes(lookup);
  const placed: Placed[] = [];
  for (const part of parts) {
    if (!part.drawn || (o.filter && !o.filter(part))) continue;
    const mesh = meshes.of(part);
    if (!mesh) continue;
    let near = Infinity,
      far = -Infinity;
    for (const v of mesh.verts) {
      const d = dot(v, view.forward);
      if (d < near) near = d;
      if (d > far) far = d;
    }
    if (o.range && (near < o.range.from - 0.01 || near > o.range.to)) continue;
    placed.push({ part, mesh, near, far });
  }
  // farthest first; among equals the one reaching nearer to the viewer is drawn later
  placed.sort((a, b) => b.far - a.far || b.near - a.near || (a.part.id < b.part.id ? -1 : 1));

  const to2 = (v: Vec3): Vec2 => ({ x: dot(v, view.right), y: v.z });
  const items: DrawItem[] = [];
  const edges: DrawItem[] = [];
  let order = 0;
  for (const { part, mesh } of placed) {
    const silhouette = silhouetteOf(mesh, to2);
    for (const poly of silhouette) {
      items.push({
        t: 'poly',
        pts: poly.outer,
        closed: true,
        stroke: { cls: 'visible' },
        fill: { color: '#fff' },
        zOrder: order,
        ref: part.id,
      });
    }
    if (o.featureEdges !== false) {
      for (let i = 0; i + 1 < mesh.edges.length; i += 2) {
        const a = to2(mesh.edges[i]!);
        const b = to2(mesh.edges[i + 1]!);
        if (Math.hypot(a.x - b.x, a.y - b.y) < 1) continue;
        edges.push({
          t: 'poly',
          pts: [a, b],
          closed: false,
          stroke: { cls: 'light' },
          zOrder: order + 0.5,
          ref: part.id,
        });
      }
    }
    order++;
  }
  const layers = [{ id: 'elevation', items: [...items, ...edges] }];
  const drawing = makeDrawing(layers);
  if (items.length === 0) return drawing;
  const { x0, x1 } = drawing.bounds;
  if (o.groundAt) {
    // the profile along the face nearest the viewer, a little wider than the building
    const nearest = Math.min(...placed.map((p) => p.near));
    const step = Math.max(100, (x1 - x0) / 120);
    const prof: Vec2[] = [];
    for (let u = x0 - 1000; u <= x1 + 1000 + 1e-6; u += step) {
      const wx = view.right.x * u + view.forward.x * nearest;
      const wy = view.right.y * u + view.forward.y * nearest;
      prof.push({ x: u, y: o.groundAt(wx, wy) });
    }
    const lowest = Math.min(...prof.map((p) => p.y), drawing.bounds.y0);
    const earth: DrawItem = {
      t: 'poly',
      pts: [
        ...prof,
        { x: prof[prof.length - 1]!.x, y: lowest - 1200 },
        { x: prof[0]!.x, y: lowest - 1200 },
      ],
      closed: true,
      hatch: 'earth',
      zOrder: 1e6,
    };
    const line: DrawItem = {
      t: 'poly',
      pts: prof,
      closed: false,
      stroke: { cls: 'profile' },
      zOrder: 1e6 + 1,
    };
    return makeDrawing([...layers, { id: 'ground', items: [earth, line] }]);
  }
  if (o.groundZ === null) return drawing;
  const gz = o.groundZ ?? 0;
  const ground: DrawItem = {
    t: 'poly',
    pts: [
      { x: x0 - 1000, y: gz },
      { x: x1 + 1000, y: gz },
    ],
    closed: false,
    stroke: { cls: 'profile' },
    zOrder: 1e6,
  };
  return makeDrawing([...layers, { id: 'ground', items: [ground] }]);
}

/** The outline of a part as seen: a hull for simple solids, the union of its projected triangles otherwise. */
function silhouetteOf(mesh: WorldMesh, to2: (v: Vec3) => Vec2): Polygon[] {
  if (mesh.verts.length <= 8) return [{ outer: hull(mesh.verts.map(to2)) }];
  const tris: Polygon[] = [];
  for (let i = 0; i + 2 < mesh.tris.length; i += 3) {
    const p: Pt[] = [to2(mesh.tris[i]!), to2(mesh.tris[i + 1]!), to2(mesh.tris[i + 2]!)];
    const area =
      (p[1]!.x - p[0]!.x) * (p[2]!.y - p[0]!.y) - (p[2]!.x - p[0]!.x) * (p[1]!.y - p[0]!.y);
    if (Math.abs(area) < 1e-6) continue;
    tris.push({ outer: area > 0 ? p : p.reverse() });
  }
  return tris.length ? union(tris) : [];
}
