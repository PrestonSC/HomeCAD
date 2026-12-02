import { quatFromBasis, type Diagnostic, type FasteningSpec } from '@homecad/core';
import { z } from 'zod';
import { Kit } from '../furnishing/kit';
import { placeLinear, placeUpright } from '../lib/layout';
import { longestStock, profileSize, splitRun } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;

const nails = (...rules: Array<[string, number]>): { fastening: FasteningSpec } => ({
  fastening: {
    rules: rules.map(([catalogItemId, value]) => ({ catalogItemId, pattern: 'count', value })),
  } as FasteningSpec,
});
const SPHERE = 4 * IN;
const tint = (
  id: string,
  color?: string,
): { finish?: Array<{ catalogItemId: string; color: string }> } =>
  color ? { finish: [{ catalogItemId: id, color }] } : {};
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
  /** A stain or paint colour (`#rrggbb`) for the posts, the rails and the infill: drawn in it. Unset: the catalog item's own colour. */
  postColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  railColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  infillColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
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
      /** Boards laid flat across the bays, one above another, no more than `maxGap` apart (a horizontal slat guard). */
      z.object({
        kind: z.literal('slats'),
        item: z.string().default('railing.slat.cedar-1x4'),
        maxGap: z.number().positive().default(SPHERE),
      }),
      /** A pane of tempered glass in each bay, held off the posts by standoffs. */
      z.object({
        kind: z.literal('glass'),
        item: z.string().default('railing.glass.tempered-3_8'),
        standoff: z.string().default('railing.glass.standoff-2in'),
      }),
      /** A welded-wire (hog wire) panel in each bay, drawn as its wires. */
      z.object({
        kind: z.literal('hogwire'),
        item: z.string().default('railing.hogwire.panel-34x8'),
      }),
    ])
    .default({ kind: 'balusters', item: 'pt-lumber.gc.2x2', maxGap: SPHERE }),
  /** Space between the walking surface and the bottom rail or infill. */
  clearance: z.number().min(0).default(50.8),
  /**
   * How the posts are held. `surface`: standing on the path (a base plate on the walking surface). `bolted`: the path runs along the
   * face of a framing member (a deck's outermost joist, a stair stringer), and each post sits against that face on `side` of the
   * path (`left` or `right` looking along it), through-bolted. `postBottom` is how far below the path the post reaches (negative)
   * and `boltZ` the heights of the bolts relative to the path.
   */
  mount: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('surface') }),
      z.object({
        kind: z.literal('bolted'),
        side: z.enum(['left', 'right']),
        memberThickness: z.number().positive().default(38.1),
        postBottom: z.number().max(0).default(0),
        boltZ: z.array(z.number()).default([]),
        bolt: z.string().default('fastener.bolt.hex-1_2x6'),
      }),
    ])
    .default({ kind: 'surface' }),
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

  const bolted = p.mount.kind === 'bolted' ? p.mount : null;
  const postBottom = bolted ? bolted.postBottom : 0;
  // the horizontal unit normal of each stretch, to the side the posts go on
  const normals = p.path.slice(0, -1).map((a, r) => {
    const b = p.path[r + 1]!;
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const left = { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
    return bolted?.side === 'right' ? { x: -left.x, y: -left.y } : left;
  });
  const off = pw / 2;
  /** The centre of a post at the corner `i` of the path (a corner post sits against both faces). */
  const postAt = (i: number, r: number): { x: number; y: number; z: number } => {
    const pt = p.path[i]!;
    if (!bolted) return pt;
    let x = pt.x + normals[r]!.x * off;
    let y = pt.y + normals[r]!.y * off;
    const other = i === r ? r - 1 : r + 1; // the stretch on the other side of this corner
    const o = normals[other];
    if (o) {
      x += o.x * off;
      y += o.y * off;
    }
    return { x, y, z: pt.z };
  };

  let postIndex = 0;
  const posts: Array<{ x: number; y: number; z: number }> = [];
  const addPost = (
    pt: { x: number; y: number; z: number },
    normal?: { x: number; y: number },
  ): void => {
    const known = posts.some((q) => Math.hypot(q.x - pt.x, q.y - pt.y) < 1);
    const key = posts.findIndex((q) => Math.hypot(q.x - pt.x, q.y - pt.y) < 1);
    if (!known && !bolted)
      // standing on the walking surface: a base bracket, lag-screwed down into the framing
      parts.push({
        roleKey: `brackets/${postIndex}`,
        catalogItemId: 'hardware.railing.post-bracket',
        transform: {
          position: { x: pt.x, y: pt.y, z: pt.z },
          rotation: quatFromBasis({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }),
        },
        dims: { kind: 'unit' },
        ...nails(['fastener.lag.hex-3_8x3', 4]),
        layer: 'hardware',
      });
    if (!known) {
      posts.push(pt);
      parts.push({
        roleKey: `posts/${postIndex++}`,
        catalogItemId: p.postItem,
        transform: placeLinear(
          { x: pt.x, y: pt.y, z: pt.z + postBottom },
          { x: pt.x, y: pt.y, z: pt.z + p.height },
        ).transform,
        dims: { kind: 'linear', length: p.height - postBottom },
        ...tint(p.postItem, p.postColor),
        layer: 'framing',
      });
    }
    // two through-bolts at each member the post is against
    if (bolted && normal) {
      const id = known ? key : postIndex - 1;
      const dirKey = `${Math.round(normal.x * 100)}.${Math.round(normal.y * 100)}`;
      bolted.boltZ.forEach((bz, j) => {
        const base = {
          x: pt.x - normal.x * (off + bolted.memberThickness),
          y: pt.y - normal.y * (off + bolted.memberThickness),
          z: pt.z + bz,
        };
        const zAxis = { x: normal.x, y: normal.y, z: 0 };
        const xAxis = { x: 0, y: 0, z: 1 };
        const yAxis = { x: zAxis.y * xAxis.z, y: -zAxis.x * xAxis.z, z: 0 };
        parts.push({
          roleKey: `bolts/${id}/${dirKey}/${j}`,
          catalogItemId: bolted.bolt,
          transform: { position: base, rotation: quatFromBasis(xAxis, yAxis, zAxis) },
          dims: { kind: 'unit' },
          layer: 'hardware',
        });
      });
    }
  };

  for (let r = 0; r < p.path.length - 1; r++) {
    const a0 = p.path[r]!;
    const b0 = p.path[r + 1]!;
    // with a bolted mount the stretch runs between the centres of its end posts
    const a = bolted ? postAt(r, r) : a0;
    const b = bolted ? postAt(r + 1, r) : b0;
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (len < 1) continue;
    const bays = Math.max(1, Math.ceil(len / p.postSpacing - 1e-9));
    const at = (t: number, dz = 0) => ({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t + dz,
    });
    for (let k = 0; k <= bays; k++) addPost(at(k / bays), normals[r]);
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
          // two 3" screws driven through each end of the rail into the post
          ...nails(['fastener.screw.deck-3_0in', 4]),
          ...tint(p.topRail, p.railColor),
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
          ...nails(['fastener.screw.deck-3_0in', 4]),
          ...tint(p.bottomRail, p.railColor),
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
            // turned so the broad face of a picket or flat baluster faces along the guard, as the spacing counts it
            transform: placeUpright(base, { ...base, z: at(t, top).z }, normals[r]!).transform,
            dims: { kind: 'linear', length: top - bottomZ },
            // two screws at each end, through the baluster into the rails
            ...nails(['fastener.screw.deck-2_0in', 4]),
            ...tint(p.infill.item, p.infillColor),
            layer: 'infill',
          });
        }
        void trW;
      } else {
        const bottomZ = p.bottomRail ? p.clearance + brT : p.clearance;
        const top = p.height - trT;
        const infill = p.infill;
        if (infill.kind === 'cable') {
          const rows = Math.max(1, Math.floor((top - bottomZ) / infill.spacing));
          for (let j = 0; j < rows; j++) {
            const z = bottomZ + (j + 1) * ((top - bottomZ) / (rows + 1));
            parts.push({
              roleKey: `cables/${r}.${k}/${j}`,
              catalogItemId: infill.item,
              transform: placeLinear(at(s0, z), at(s1, z)).transform,
              dims: { kind: 'linear', length: clear },
              // a swaged fitting at each end of each run
              ...nails(['railing.cable.fitting-swage', 2]),
              ...tint(infill.item, p.infillColor),
              layer: 'infill',
            });
          }
        } else if (infill.kind === 'slats') {
          // boards laid flat one above another, never more than the gap apart
          const [, st] = profileSize(ctx.catalog.get(infill.item));
          const [sw] = profileSize(ctx.catalog.get(infill.item));
          const rows = Math.max(
            1,
            Math.ceil((top - bottomZ - infill.maxGap) / (sw + infill.maxGap) - 1e-9),
          );
          const gap = (top - bottomZ - rows * sw) / (rows + 1);
          for (let j = 0; j < rows; j++) {
            const z = bottomZ + gap + sw / 2 + j * (gap + sw);
            parts.push({
              roleKey: `slats/${r}.${k}/${j}`,
              catalogItemId: infill.item,
              transform: placeLinear(at(s0, z), at(s1, z), { roll: Math.PI / 2 }).transform,
              dims: { kind: 'linear', length: clear },
              ...nails(['fastener.screw.deck-2_0in', 4]),
              ...tint(infill.item, p.infillColor),
              layer: 'infill',
            });
          }
          void st;
        } else if (infill.kind === 'glass') {
          // a pane between the posts, with a gap at each side and under, held by a standoff in each corner
          const gapSide = 25;
          const w = horizClear - 2 * gapSide;
          const h = top - bottomZ - 20;
          if (w > 100 && h > 100) {
            const th = ctx.catalog.get(infill.item)?.sheet?.thickness ?? 9.525;
            const t0 = s0 + (gapSide / horizClear) * (s1 - s0);
            const q0 = at(t0, bottomZ + 10);
            const q1 = at(t0 + (w / horizClear) * (s1 - s0), bottomZ + 10);
            const dx = q1.x - q0.x;
            const dy = q1.y - q0.y;
            const dl = Math.hypot(dx, dy) || 1;
            const xh = { x: dx / dl, y: dy / dl, z: 0 };
            const nrm = { x: xh.y, y: -xh.x, z: 0 };
            const rise = q1.z - q0.z;
            parts.push({
              roleKey: `glass/${r}.${k}`,
              catalogItemId: infill.item,
              transform: {
                position: { x: q0.x - (nrm.x * th) / 2, y: q0.y - (nrm.y * th) / 2, z: q0.z },
                rotation: quatFromBasis(xh, { x: 0, y: 0, z: 1 }, nrm),
              },
              dims: {
                kind: 'sheet',
                outline: {
                  outer: [
                    { x: 0, y: 0 },
                    { x: dl, y: rise },
                    { x: dl, y: rise + h },
                    { x: 0, y: h },
                  ],
                },
              },
              ...nails([infill.standoff, 4]),
              layer: 'infill',
            });
          }
        } else if (infill.kind === 'hogwire') {
          // counted by the panel, drawn as its wires: a horizontal wire every 4 in and a vertical one every 6
          const m = new Kit();
          const hh = top - bottomZ;
          const nH = Math.max(2, Math.floor(hh / 101.6));
          const nV = Math.max(2, Math.floor(horizClear / 152.4));
          for (let j = 0; j <= nH; j++) {
            const z = bottomZ + (j * hh) / nH;
            m.tube('hw-h', 'metal', '#9aa0a6', at(s0, z), at(s1, z), 2.4, 6);
          }
          for (let j = 0; j <= nV; j++) {
            const t = s0 + (j / nV) * (s1 - s0);
            m.tube('hw-v', 'metal', '#9aa0a6', at(t, bottomZ), at(t, bottomZ + hh), 2.4, 6);
          }
          parts.push(
            ...m.parts.map((x) => ({ ...x, roleKey: `${x.roleKey}@${r}.${k}`, layer: 'infill' })),
          );
          parts.push({
            roleKey: `hogwire/${r}.${k}`,
            catalogItemId: infill.item,
            transform: { position: at(s0, bottomZ), rotation: { x: 0, y: 0, z: 0, w: 1 } },
            dims: { kind: 'coverage', area: horizClear * hh },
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
