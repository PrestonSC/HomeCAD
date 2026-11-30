import { transformPoint } from '@homecad/core';
import { poolRing, type PoolParams } from '../pool/generate';
import type { GenContext, GeneratedPart, GeneratedSurface, GenResult } from '../types';

type Pt = { readonly x: number; readonly y: number };

/** The ground height at a point in the assembly's own frame, measured from that frame's floor (z = 0). */
export function groundAt(ctx: GenContext, p: Pt): number {
  const w = transformPoint(ctx.world, { x: p.x, y: p.y, z: 0 });
  return ctx.site.elevationAt(w.x, w.y) - ctx.world.position.z;
}

/** A level pad on sloping ground sits at the average of the ground under it, so cut and fill balance. */
export function groundMean(ctx: GenContext, pts: readonly Pt[]): number {
  if (pts.length === 0) return 0;
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const samples = [...pts, { x: cx, y: cy }];
  return samples.reduce((s, p) => s + groundAt(ctx, p), 0) / samples.length;
}

const ring = (v: unknown): Pt[] => {
  const o = (v as { outer?: Pt[] } | undefined)?.outer;
  return Array.isArray(o) ? o : [];
};

/**
 * How far up an assembly standing on the site should be lifted so it sits on the ground: things that stand at a point (a tree, a
 * pier, stairs) at the ground under their origin, and things that cover an area (slab, patio, lawn, pool, walkway, masonry wall)
 * at the average ground under them. Zero on flat ground. Assemblies that follow the terrain themselves (deck, fence, grading pad,
 * retaining wall) and everything built on a level or on another assembly are left alone. Hosted on the site only.
 */
export function groundOffset(
  type: string,
  params: Record<string, unknown>,
  ctx: GenContext,
  hostedOnSite: boolean,
): number {
  if (!hostedOnSite) return 0;
  switch (type) {
    case 'tree':
    case 'stair':
      return groundAt(ctx, { x: 0, y: 0 });
    case 'footing':
      return Array.isArray(params['path'])
        ? groundAt(ctx, (params['path'] as Pt[])[0]!)
        : groundAt(ctx, { x: 0, y: 0 });
    case 'slab':
    case 'patio':
    case 'yardZone':
      return groundMean(ctx, ring(params['outline']));
    case 'pool':
      return groundMean(ctx, poolRing(params as unknown as PoolParams));
    case 'path':
      return groundMean(ctx, (params['centerline'] as Pt[] | undefined) ?? []);
    case 'masonryWall':
      return groundMean(ctx, (params['path'] as Pt[] | undefined) ?? []);
    default:
      return 0;
  }
}

/** The same parts, lifted by `dz` in the assembly's frame. */
export function liftResult(g: GenResult, dz: number): GenResult {
  if (dz === 0 || !Number.isFinite(dz)) return g;
  const up = <T extends { transform: GeneratedPart['transform'] }>(x: T): T => ({
    ...x,
    transform: {
      ...x.transform,
      position: { ...x.transform.position, z: x.transform.position.z + dz },
    },
  });
  const surfaces: GeneratedSurface[] | undefined = g.surfaces?.map(up);
  return { ...g, parts: g.parts.map(up), ...(surfaces ? { surfaces } : {}) };
}
