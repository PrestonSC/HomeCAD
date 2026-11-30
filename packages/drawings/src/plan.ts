import { worldTransformOf } from '@homecad/assemblies';
import {
  mat4FromTranslationRotation,
  mat4TransformPoint,
  type ProjectDocument,
  type Vec3,
} from '@homecad/core';
import {
  union,
  type ItemLookup,
  type Polygon,
  type Pt,
  type ResolvedPart,
} from '@homecad/geometry';
import { makeDrawing, type DrawItem, type DrawLayer, type Drawing2D, type Vec2 } from './model';
import { hull } from './hull';
import { sliceAtZ } from './slice';
import { hatchFor } from './styles';
import { WorldMeshes } from './world-mesh';

export interface PlanOptions {
  /** Where the plan is cut, in world mm (the level's elevation + 1219 mm by default at the call site). */
  readonly cutZ: number;
  /** How far below the cut things are still drawn. Default 3000 mm. */
  readonly depth?: number;
  /** Draw door swings and window symbols. Default true. */
  readonly openings?: boolean;
  /** Only parts passing this are drawn (a level, a phase, an option). */
  readonly filter?: (p: ResolvedPart) => boolean;
}

const ring = (pts: readonly Pt[]): Vec2[] => pts.map((p) => ({ x: p.x, y: p.y }));

function polyItems(
  polys: readonly Polygon[],
  base: Omit<Extract<DrawItem, { t: 'poly' }>, 'pts' | 'closed'>,
): DrawItem[] {
  const out: DrawItem[] = [];
  for (const p of polys) {
    out.push({ ...base, pts: ring(p.outer), closed: true });
    for (const h of p.holes ?? [])
      out.push({
        t: 'poly',
        pts: ring(h),
        closed: true,
        stroke: base.stroke,
        fill: { color: '#fff' },
        zOrder: base.zOrder,
        ...(base.ref ? { ref: base.ref } : {}),
      } as DrawItem);
  }
  return out;
}

/**
 * A plan view: parts the cutting plane passes through are shown as hatched poché with a heavy outline; parts wholly below it
 * (within `depth`) as light outlines. Doors get their swing and windows their symbol.
 */
export function planView(
  doc: ProjectDocument,
  parts: readonly ResolvedPart[],
  lookup: ItemLookup,
  o: PlanOptions,
): Drawing2D {
  const meshes = new WorldMeshes(lookup);
  const depth = o.depth ?? 3000;
  const below: { z: number; items: DrawItem[] }[] = [];
  const cut: DrawItem[] = [];

  for (const part of parts) {
    if (!part.drawn || (o.filter && !o.filter(part))) continue;
    const { min, max } = part.bbox;
    if (min.z > o.cutZ || max.z < o.cutZ - depth) continue;
    const wm = meshes.of(part);
    if (!wm) continue;
    const category = lookup(part.catalogItemId)?.category;
    if (min.z <= o.cutZ && max.z >= o.cutZ) {
      const polys = sliceAtZ(wm.tris, o.cutZ);
      cut.push(
        ...polyItems(polys, {
          t: 'poly',
          stroke: { cls: 'cut' },
          hatch: hatchFor(category),
          zOrder: 0,
          ref: part.id,
        }),
      );
    } else {
      // wholly below the cut: its outline from above
      const outline = topOutline(wm.verts, wm.tris);
      below.push({
        z: max.z,
        items: polyItems(outline, {
          t: 'poly',
          stroke: { cls: 'visible' },
          fill: { color: '#fff' },
          zOrder: max.z,
          ref: part.id,
        }),
      });
    }
  }
  below.sort((a, b) => a.z - b.z);
  const layers: DrawLayer[] = [
    { id: 'below', items: below.flatMap((b) => b.items) },
    { id: 'cut', items: cut },
  ];
  if (o.openings !== false) layers.push({ id: 'openings', items: openingSymbols(doc) });
  return makeDrawing(layers);
}

/** The shape of a solid seen from above: a hull for simple solids, the union of its triangles otherwise. */
function topOutline(verts: readonly Vec3[], tris: readonly Vec3[]): Polygon[] {
  if (verts.length <= 8) return [{ outer: hull(verts.map((v) => ({ x: v.x, y: v.y }))) }];
  const t: Polygon[] = [];
  for (let i = 0; i + 2 < tris.length; i += 3) {
    const p = [tris[i]!, tris[i + 1]!, tris[i + 2]!].map((v) => ({ x: v.x, y: v.y }));
    const area =
      (p[1]!.x - p[0]!.x) * (p[2]!.y - p[0]!.y) - (p[2]!.x - p[0]!.x) * (p[1]!.y - p[0]!.y);
    if (Math.abs(area) < 1e-6) continue;
    t.push({ outer: area > 0 ? p : p.reverse() });
  }
  return t.length ? union(t) : [];
}

const WALL_THICKNESS = 140;

/** Door leaf and swing arc, or three window lines, for every opening assembly, in world space. */
function openingSymbols(doc: ProjectDocument): DrawItem[] {
  const items: DrawItem[] = [];
  for (const a of Object.values(doc.assemblies)) {
    if (a.type !== 'opening') continue;
    const p = a.params as { kind?: string; offset?: number; roughWidth?: number };
    const w = p.roughWidth ?? 965;
    const offset = p.offset ?? 0;
    const m = mat4FromTranslationRotation(
      worldTransformOf(doc, a).position,
      worldTransformOf(doc, a).rotation,
    );
    const at = (x: number, y: number): Vec2 => {
      const v = mat4TransformPoint(m, { x: offset + x, y, z: 0 });
      return { x: v.x, y: v.y };
    };
    const half = w / 2;
    if (p.kind === 'window') {
      for (const y of [-WALL_THICKNESS / 2, 0, WALL_THICKNESS / 2])
        items.push({
          t: 'poly',
          pts: [at(-half, y), at(half, y)],
          closed: false,
          stroke: { cls: 'light' },
          zOrder: 1,
          ref: a.id,
        });
    } else {
      // leaf open 90° on the +y side, hinged at the left jamb; the arc shows where it sweeps
      const hinge = at(-half, WALL_THICKNESS / 2);
      const leafEnd = at(-half, WALL_THICKNESS / 2 + w);
      const arc: Vec2[] = [];
      for (let i = 0; i <= 12; i++) {
        const t = (i / 12) * (Math.PI / 2);
        arc.push(at(-half + w * Math.sin(t), WALL_THICKNESS / 2 + w * Math.cos(t)));
      }
      items.push({
        t: 'poly',
        pts: [hinge, leafEnd],
        closed: false,
        stroke: { cls: 'visible' },
        zOrder: 1,
        ref: a.id,
      });
      items.push({
        t: 'poly',
        pts: arc,
        closed: false,
        stroke: { cls: 'light' },
        zOrder: 1,
        ref: a.id,
      });
    }
  }
  return items;
}
