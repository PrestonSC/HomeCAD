import {
  composeTransforms,
  TRANSFORM_IDENTITY,
  transformPoint,
  type Transform,
} from '@homecad/core';
import { poolRing, type PoolParams } from '../pool/generate';
import type { GenContext, GeneratedSurface, GenResult } from '../types';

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

export interface GroundPlane {
  /** Height at the frame's origin, and the slope in x and y (rise over run). */
  readonly c: number;
  readonly a: number;
  readonly b: number;
}

const inside = (p: Pt, ring: readonly Pt[]): boolean => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};

/** The plane that fits the ground under an area best (least squares over its corners and a grid inside it), slope capped at 1:4. */
export function groundFit(ctx: GenContext, ring: readonly Pt[]): GroundPlane {
  if (ring.length === 0) return { c: 0, a: 0, b: 0 };
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const samples: Pt[] = [...ring];
  const N = 6;
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) {
      const q = { x: x0 + ((x1 - x0) * i) / N, y: y0 + ((y1 - y0) * j) / N };
      if (ring.length >= 3 && inside(q, ring)) samples.push(q);
    }
  const z = samples.map((p) => groundAt(ctx, p));
  const n = samples.length;
  const mx = samples.reduce((s, p) => s + p.x, 0) / n;
  const my = samples.reduce((s, p) => s + p.y, 0) / n;
  const mz = z.reduce((s, v) => s + v, 0) / n;
  let sxx = 0,
    syy = 0,
    sxy = 0,
    sxz = 0,
    syz = 0;
  samples.forEach((p, i) => {
    const dx = p.x - mx;
    const dy = p.y - my;
    const dz = z[i]! - mz;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
    sxz += dx * dz;
    syz += dy * dz;
  });
  const det = sxx * syy - sxy * sxy;
  let a = 0;
  let b = 0;
  if (Math.abs(det) > 1e-9) {
    a = (sxz * syy - syz * sxy) / det;
    b = (syz * sxx - sxz * sxy) / det;
  }
  const cap = (v: number): number => Math.max(-0.25, Math.min(0.25, v));
  a = cap(a);
  b = cap(b);
  return { c: mz - a * mx - b * my, a, b };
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
): GroundPlane {
  const flat = (c: number): GroundPlane => ({ c, a: 0, b: 0 });
  if (!hostedOnSite) return flat(0);
  switch (type) {
    case 'tree':
    case 'stair':
      return flat(groundAt(ctx, { x: 0, y: 0 }));
    case 'footing':
      return flat(
        Array.isArray(params['path'])
          ? groundAt(ctx, (params['path'] as Pt[])[0]!)
          : groundAt(ctx, { x: 0, y: 0 }),
      );
    case 'slab':
    case 'patio':
    case 'yardZone':
      return groundFit(ctx, ring(params['outline']));
    case 'pool':
      return flat(groundMean(ctx, poolRing(params as unknown as PoolParams)));
    case 'path':
      return flat(groundMean(ctx, (params['centerline'] as Pt[] | undefined) ?? []));
    case 'masonryWall':
      return flat(groundMean(ctx, (params['path'] as Pt[] | undefined) ?? []));
    default:
      return flat(0);
  }
}

/** The same parts laid on a plane: lifted by `c` at the origin and tilted to follow the slope. Flat ground changes nothing. */
export function liftResult(g: GenResult, plane: GroundPlane): GenResult {
  const { c, a, b } = plane;
  if (!Number.isFinite(c) || !Number.isFinite(a) || !Number.isFinite(b)) return g;
  if (c === 0 && a === 0 && b === 0) return g;
  const len = Math.hypot(a, b, 1);
  const nx = -a / len;
  const ny = -b / len;
  const nz = 1 / len;
  const angle = Math.acos(Math.min(1, nz));
  const axis = Math.hypot(nx, ny);
  const tilt: Transform =
    angle < 1e-9 || axis < 1e-12
      ? { position: { x: 0, y: 0, z: c }, rotation: TRANSFORM_IDENTITY.rotation }
      : {
          position: { x: 0, y: 0, z: c },
          rotation: {
            x: (-ny / axis) * Math.sin(angle / 2),
            y: (nx / axis) * Math.sin(angle / 2),
            z: 0,
            w: Math.cos(angle / 2),
          },
        };
  const up = <T extends { transform: Transform }>(x: T): T => ({
    ...x,
    transform: composeTransforms(tilt, x.transform),
  });
  const surfaces: GeneratedSurface[] | undefined = g.surfaces?.map(up);
  return { ...g, parts: g.parts.map(up), ...(surfaces ? { surfaces } : {}) };
}
