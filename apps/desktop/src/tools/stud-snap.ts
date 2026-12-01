import { BOX_HEIGHTS } from '@homecad/assemblies';
import { transformPoint, type Transform } from '@homecad/core';
import { mat4TransformPoint } from '@homecad/core';
import type { ResolvedPart } from '@homecad/geometry';

/** A stud (or king or jack stud) as it lies in the wall's frame: x along the wall, z up. */
export interface StudExtent {
  readonly id: string;
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

export interface BoxSpot {
  /** Along the wall to the middle of the box. */
  readonly offset: number;
  /** Up from the wall's base to the middle of the box. */
  readonly height: number;
  /** The stud it sits beside, when there is one. */
  readonly stud: string | null;
  /** Which side of the box the stud is on, along the wall. */
  readonly studSide: 'left' | 'right' | 'none';
}

const IN = 25.4;
/** Close enough to a standard height (mm) to land on it. */
const HEIGHT_MAGNET = 3 * IN;

/** The height the cursor means: a standard height of a box when it is near one, else to the nearest half inch. */
export function snapHeight(z: number): number {
  let best: number | null = null;
  for (const h of BOX_HEIGHTS)
    if (
      Math.abs(h.mm - z) <= HEIGHT_MAGNET &&
      (best === null || Math.abs(h.mm - z) < Math.abs(best - z))
    )
      best = h.mm;
  return best ?? Math.round(z / (IN / 2)) * (IN / 2);
}

/**
 * Where a box of this width goes when the cursor is at `x`, `z` on a wall: against the side of the nearest stud (a nail-on box is fixed
 * to the stud's side), never over a stud. With no stud near, the box stays where the cursor is.
 */
export function snapBoxToStud(
  studs: readonly StudExtent[],
  at: { readonly x: number; readonly z: number },
  boxWidth: number,
  wallLength: number,
): BoxSpot {
  const height = snapHeight(at.z);
  // only studs that run through the height of the box
  const here = studs.filter((s) => s.z0 <= height && s.z1 >= height);
  const half = boxWidth / 2;
  const blocked = (c: number): boolean =>
    here.some((s) => c + half > s.x0 + 0.5 && c - half < s.x1 - 0.5);
  const candidates: Array<{ c: number; stud: string; side: 'left' | 'right' }> = [];
  for (const s of here) {
    // a box left of a stud has the stud on its right
    candidates.push(
      { c: s.x0 - half, stud: s.id, side: 'right' },
      { c: s.x1 + half, stud: s.id, side: 'left' },
    );
  }
  const ok = candidates
    .filter((k) => k.c - half >= 0 && k.c + half <= wallLength && !blocked(k.c))
    .sort((a, b) => Math.abs(a.c - at.x) - Math.abs(b.c - at.x));
  const best = ok[0];
  if (best) return { offset: best.c, height, stud: best.stud, studSide: best.side };
  return {
    offset: Math.min(Math.max(at.x, half), Math.max(half, wallLength - half)),
    height,
    stud: null,
    studSide: 'none',
  };
}

/**
 * The studs of a wall (field, end, corner and tee studs, and the king and jack studs beside openings) as they lie in the wall's frame,
 * from the parts the engine made. `toLocal` is the inverse of the wall's frame in the world.
 */
export function studExtentsOf(
  parts: Iterable<ResolvedPart>,
  wallId: string,
  toLocal: Transform,
): StudExtent[] {
  const out: StudExtent[] = [];
  const prefix = `${wallId}#`;
  for (const part of parts) {
    if (!part.id.startsWith(prefix)) continue;
    const role = part.id.slice(prefix.length);
    if (!/^studs\//.test(role) && !/^opening:[^/]+\/(king|jack)\//.test(role)) continue;
    const { min, max } = part.localBounds;
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) {
          const w = mat4TransformPoint(part.worldTransform, { x, y, z });
          const l = transformPoint(toLocal, w);
          x0 = Math.min(x0, l.x);
          x1 = Math.max(x1, l.x);
          z0 = Math.min(z0, l.z);
          z1 = Math.max(z1, l.z);
        }
    out.push({ id: part.id, x0, x1, z0, z1 });
  }
  return out;
}
