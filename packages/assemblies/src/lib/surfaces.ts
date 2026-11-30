import {
  composeTransforms,
  invertTransform,
  type Assembly,
  type ProjectDocument,
  type Transform,
} from '@homecad/core';
import { polygonArea } from '@homecad/geometry';
import type { GeneratedSurface, GenContext } from '../types';

/** The assemblies that own the surfaces a list of references (`assemblyId#surfaceId`) point at. */
export function surfaceOwners(refs: readonly string[]): string[] {
  return [...new Set(refs.map((r) => r.split('#')[0]!).filter(Boolean))];
}

/** A reference to `wall#interior` also takes in `wall#interior/0`, `wall#interior/1`, … (a face an opening split in two). */
export const refMatches = (ref: string, full: string): boolean =>
  full === ref || full.startsWith(`${ref}/`);

export interface FoundSurface {
  /** `assemblyId#surfaceId`. */
  readonly id: string;
  readonly surface: GeneratedSurface;
  /** The face's frame in the world. */
  readonly world: Transform;
  readonly area: number;
}

/** The surfaces a finish assembly was pointed at, and the references that no longer lead anywhere. */
export function findSurfaces(
  refs: readonly string[],
  ctx: Pick<GenContext, 'deps'>,
): { found: FoundSurface[]; missing: string[] } {
  const found = new Map<string, FoundSurface>();
  const missing: string[] = [];
  for (const ref of refs) {
    const [owner] = ref.split('#');
    const dep = owner ? ctx.deps[owner] : undefined;
    let hit = false;
    for (const s of dep?.surfaces ?? []) {
      const full = `${owner}#${s.id}`;
      if (!refMatches(ref, full)) continue;
      hit = true;
      if (!found.has(full))
        found.set(full, {
          id: full,
          surface: s,
          world: composeTransforms(dep!.world, s.transform),
          area: polygonArea(s.outline),
        });
    }
    if (!hit) missing.push(ref);
  }
  return { found: [...found.values()], missing };
}

/** The face's frame expressed in the finish assembly's own frame (the unit of a part's transform). */
export const inFrame = (world: Transform, surfaceWorld: Transform): Transform =>
  composeTransforms(invertTransform(world), surfaceWorld);

/** A finish assembly depends on every assembly that owns one of its surfaces. */
export const surfaceDependencies = (a: Assembly, _doc: ProjectDocument): readonly string[] =>
  surfaceOwners((a.params as { surfaces?: string[] }).surfaces ?? []);

type Frame = {
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number; w: number };
};
/** A point in the face's own plane (`z` out of it), in the finish assembly's frame. */
export function planePoint(
  f: Frame,
  x: number,
  y: number,
  z = 0,
): { x: number; y: number; z: number } {
  const q = f.rotation;
  const ux = q.x,
    uy = q.y,
    uz = q.z,
    w = q.w;
  const cx = uy * z - uz * y,
    cy = uz * x - ux * z,
    cz = ux * y - uy * x;
  const dx = uy * cz - uz * cy,
    dy = uz * cx - ux * cz,
    dz = ux * cy - uy * cx;
  return {
    x: f.position.x + x + 2 * (w * cx + dx),
    y: f.position.y + y + 2 * (w * cy + dy),
    z: f.position.z + z + 2 * (w * cz + dz),
  };
}
