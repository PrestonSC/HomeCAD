import type { Diagnostic } from '@homecad/core';
import { z } from 'zod';
import { placeLinear } from '../lib/layout';
import { longestStock, profileSize, splitRun } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;
const SPHERE = 4 * IN;
const Pt3 = z.object({ x: z.number(), y: z.number(), z: z.number().default(0) });

/**
 * A guard along a path. The path is in the host's frame: put the railing on a deck and `z` is the deck surface. Each stretch
 * between corners gets posts no further apart than `postSpacing`, a top rail (and bottom rail) following the slope, and
 * infill that never leaves a gap a 4" sphere can pass through.
 */
export const RailingParams = z.object({
  path: z.array(Pt3).min(2),
  height: z
    .number()
    .positive()
    .default(36 * IN),
  postItem: z.string().default('pt-lumber.gc.4x4'),
  postSpacing: z
    .number()
    .positive()
    .default(72 * IN),
  topRail: z.string().default('pt-lumber.gc.2x4'),
  bottomRail: z.string().nullable().default('pt-lumber.gc.2x4'),
  infill: z
    .discriminatedUnion('kind', [
      z.object({
        kind: z.literal('balusters'),
        item: z.string().default('pt-lumber.gc.2x2'),
        maxGap: z.number().positive().default(SPHERE),
      }),
      z.object({
        kind: z.literal('cable'),
        item: z.string(),
        spacing: z.number().positive().default(76.2),
      }),
    ])
    .default({ kind: 'balusters', item: 'pt-lumber.gc.2x2', maxGap: SPHERE }),
  /** Space between the walking surface and the bottom rail or infill. */
  clearance: z.number().min(0).default(50.8),
});
export type RailingParams = z.infer<typeof RailingParams>;

/** Role keys: `posts/<i>`, `top/<run>/<piece>`, `bottom/<run>/<piece>`, `balusters/<run>/<k>`, `cables/<run>/<k>`. */
export function generateRailing(p: RailingParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const [pw] = profileSize(ctx.catalog.get(p.postItem));
  const [trW, trT] = profileSize(ctx.catalog.get(p.topRail));
  const [, brT] = p.bottomRail ? profileSize(ctx.catalog.get(p.bottomRail)) : [0, 0];
  const maxLen = longestStock(ctx.catalog.get(p.topRail));

  if (p.height < 36 * IN - 0.5)
    diagnostics.push({
      severity: 'warning',
      code: 'RAILING_LOW',
      message: `A guard on a deck is usually at least 36" high (IRC R312.1.2)`,
    });
  if (p.postSpacing > 72 * IN + 0.5)
    diagnostics.push({
      severity: 'warning',
      code: 'RAILING_POST_SPACING',
      message: 'Posts more than 6 ft apart make a weak guard',
    });
  if (p.infill.kind === 'balusters' && p.infill.maxGap > SPHERE + 0.01)
    diagnostics.push({
      severity: 'error',
      code: 'RAILING_SPHERE_RULE',
      message: 'Openings in a guard must stop a 4" sphere: the gap is set wider than that',
    });

  let postIndex = 0;
  const posts: Array<{ x: number; y: number; z: number }> = [];
  const addPost = (pt: { x: number; y: number; z: number }): void => {
    if (posts.some((q) => Math.hypot(q.x - pt.x, q.y - pt.y) < 1)) return;
    posts.push(pt);
    parts.push({
      roleKey: `posts/${postIndex++}`,
      catalogItemId: p.postItem,
      transform: placeLinear(pt, { x: pt.x, y: pt.y, z: pt.z + p.height }).transform,
      dims: { kind: 'linear', length: p.height },
      layer: 'framing',
    });
  };

  for (let r = 0; r < p.path.length - 1; r++) {
    const a = p.path[r]!;
    const b = p.path[r + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (len < 1) continue;
    const bays = Math.max(1, Math.ceil(len / p.postSpacing - 1e-9));
    const at = (t: number, dz = 0) => ({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t + dz,
    });
    for (let k = 0; k <= bays; k++) addPost(at(k / bays));
    const horiz = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    for (let k = 0; k < bays; k++) {
      const t0 = k / bays;
      const t1 = (k + 1) / bays;
      // between the faces of the two posts, measured along the slope
      const trim = pw / 2 / (horiz / len);
      const s0 = (t0 * len + (k === 0 ? 0 : 0) + trim) / len;
      const s1 = (t1 * len - trim) / len;
      const clear = (s1 - s0) * len;
      if (clear < 10) continue;
      const topZ = p.height - trT / 2;
      const pieces = splitRun(clear, maxLen, 0);
      pieces.forEach(([s, e], i) => {
        parts.push({
          roleKey: `top/${r}.${k}/${i}`,
          catalogItemId: p.topRail,
          transform: placeLinear(at(s0 + s / len, topZ), at(s0 + e / len, topZ)).transform,
          dims: { kind: 'linear', length: e - s },
          layer: 'framing',
        });
      });
      if (p.bottomRail) {
        const z = p.clearance + brT / 2;
        parts.push({
          roleKey: `bottom/${r}.${k}`,
          catalogItemId: p.bottomRail,
          transform: placeLinear(at(s0, z), at(s1, z)).transform,
          dims: { kind: 'linear', length: clear },
          layer: 'framing',
        });
      }
      const horizClear = clear * (horiz / len);
      if (p.infill.kind === 'balusters') {
        const [bw] = profileSize(ctx.catalog.get(p.infill.item));
        const n = Math.max(
          1,
          Math.ceil((horizClear - p.infill.maxGap) / (bw + p.infill.maxGap) - 1e-9),
        );
        const gap = (horizClear - n * bw) / (n + 1);
        const bottomZ = p.bottomRail ? p.clearance + brT : p.clearance;
        const top = p.height - trT;
        for (let j = 0; j < n; j++) {
          const t = s0 + ((gap + bw / 2 + j * (gap + bw)) / horizClear) * (s1 - s0);
          const base = at(t, bottomZ);
          parts.push({
            roleKey: `balusters/${r}.${k}/${j}`,
            catalogItemId: p.infill.item,
            transform: placeLinear(base, { ...base, z: at(t, top).z }).transform,
            dims: { kind: 'linear', length: top - bottomZ },
            layer: 'infill',
          });
        }
        void trW;
      } else {
        const bottomZ = p.bottomRail ? p.clearance + brT : p.clearance;
        const top = p.height - trT;
        const rows = Math.max(1, Math.floor((top - bottomZ) / p.infill.spacing));
        for (let j = 0; j < rows; j++) {
          const z = bottomZ + (j + 1) * ((top - bottomZ) / (rows + 1));
          parts.push({
            roleKey: `cables/${r}.${k}/${j}`,
            catalogItemId: p.infill.item,
            transform: placeLinear(at(s0, z), at(s1, z)).transform,
            dims: { kind: 'linear', length: clear },
            layer: 'infill',
          });
        }
      }
    }
  }
  return { parts, diagnostics };
}

export const railingDefinition: AssemblyDefinition<RailingParams> = {
  type: 'railing',
  version: 1,
  paramsSchema: RailingParams as z.ZodType<RailingParams, unknown>,
  migrations: [],
  defaults: () =>
    RailingParams.parse({
      path: [
        { x: 0, y: 0, z: 0 },
        { x: 3657.6, y: 0, z: 0 },
      ],
    }),
  generate: generateRailing,
};
