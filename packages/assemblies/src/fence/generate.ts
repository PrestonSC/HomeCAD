import { TRANSFORM_IDENTITY, transformPoint, type Diagnostic } from '@homecad/core';
import { z } from 'zod';
import { placeLinear } from '../lib/layout';
import { profileSize } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;
const Pt = z.object({ x: z.number(), y: z.number() });

/**
 * A fence along a path (in the assembly's frame; z = 0 is the ground where it stands). Posts stand at every corner and in equal bays no
 * longer than `postSpacing`. Over uneven ground, `stepped` keeps each bay level and `racked` lets rails and boards follow the slope.
 */
export const FenceParams = z.object({
  path: z.array(Pt).min(2),
  height: z
    .number()
    .positive()
    .default(72 * IN),
  style: z.enum(['privacy', 'picket', 'shadowbox', 'panel']).default('privacy'),
  postItem: z.string().default('pt-lumber.gc.4x4'),
  postSpacing: z
    .number()
    .positive()
    .default(96 * IN),
  /** How deep a post goes below the ground. */
  postEmbed: z
    .number()
    .positive()
    .default(24 * IN),
  /** Concrete round each post; `null` sets it in gravel (not counted). */
  concrete: z
    .object({
      item: z.string().default('concrete.mix.fence-post'),
      holeDiameter: z
        .number()
        .positive()
        .default(8 * IN),
    })
    .nullable()
    .default({ item: 'concrete.mix.fence-post', holeDiameter: 8 * IN }),
  postCap: z.string().nullable().default('landscape.fence.post-cap-4x4'),
  rails: z
    .object({
      item: z.string().default('pt-lumber.gc.2x4'),
      count: z.number().int().min(2).max(4).default(3),
    })
    .default({ item: 'pt-lumber.gc.2x4', count: 3 }),
  boards: z
    .object({
      item: z.string().default('pt-lumber.gc.1x6-fence-picket'),
      /** Space between boards; `privacy` ignores it (boards touch). */
      gap: z.number().min(0).default(63.5),
      /** Clearance under the boards. */
      clearance: z.number().min(0).default(50.8),
    })
    .default({ item: 'pt-lumber.gc.1x6-fence-picket', gap: 63.5, clearance: 50.8 }),
  panelItem: z.string().default('landscape.fence.panel-privacy-6x8'),
  gates: z
    .array(
      z.object({
        at: z.number().min(0),
        width: z
          .number()
          .positive()
          .default(48 * IN),
        item: z.string().default('landscape.fence.gate-4x6'),
        hinges: z.string().default('hardware.gate.hinge-heavy'),
        latch: z.string().default('hardware.gate.latch'),
      }),
    )
    .default([]),
  followTerrain: z.enum(['stepped', 'racked']).default('stepped'),
});
export type FenceParams = z.infer<typeof FenceParams>;

interface Bay {
  /** Index along the whole fence. */
  readonly n: number;
  readonly a: { x: number; y: number; ground: number };
  readonly b: { x: number; y: number; ground: number };
  /** Distance along the path where the bay starts and ends. */
  readonly s0: number;
  readonly s1: number;
}

/**
 * Role keys: `posts/<i>`, `concrete/<i>`, `caps/<i>`, `rails/<bay>/<r>`, `boards/<bay>/<k>` (shadowbox: `/<k>/front|back`),
 * `panels/<bay>`, `gates/<g>/leaf|hinges|latch`. Bays and posts count from the start of the path.
 */
export function generateFence(p: FenceParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const ground = (x: number, y: number): number => {
    const w = transformPoint(ctx.world, { x, y, z: 0 });
    return ctx.site.elevationAt(w.x, w.y) - ctx.world.position.z;
  };
  const [pw] = profileSize(ctx.catalog.get(p.postItem));
  const [, railT] = profileSize(ctx.catalog.get(p.rails.item));
  const [bw, bt] = profileSize(ctx.catalog.get(p.boards.item));
  const boardLen = ctx.catalog.get(p.boards.item)?.variants[0]?.length ?? 1828.8;

  // bays: equal divisions of each straight stretch
  const bays: Bay[] = [];
  let walked = 0;
  for (let i = 0; i < p.path.length - 1; i++) {
    const a = p.path[i]!;
    const b = p.path[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1) continue;
    const nb = Math.ceil(len / p.postSpacing - 1e-9);
    for (let k = 0; k < nb; k++) {
      const t0 = k / nb;
      const t1 = (k + 1) / nb;
      const pa = { x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 };
      const pb = { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 };
      bays.push({
        n: bays.length,
        a: { ...pa, ground: ground(pa.x, pa.y) },
        b: { ...pb, ground: ground(pb.x, pb.y) },
        s0: walked + len * t0,
        s1: walked + len * t1,
      });
    }
    walked += len;
  }
  if (bays.length === 0)
    return {
      parts,
      diagnostics: [
        { severity: 'error', code: 'FENCE_EMPTY', message: 'The fence path has no length' },
      ],
    };

  // a gate takes a bay's whole opening (the gate's posts are the bay's posts)
  const gateOf = (bay: Bay): number =>
    p.gates.findIndex((g) => g.at < bay.s1 - 1 && g.at + g.width > bay.s0 + 1);
  p.gates.forEach((g, i) => {
    const hit = bays.filter((b) => g.at < b.s1 - 1 && g.at + g.width > b.s0 + 1);
    if (hit.length !== 1 || Math.abs(hit[0]!.s1 - hit[0]!.s0 - g.width) > 12.7)
      diagnostics.push({
        severity: 'warning',
        code: 'FENCE_GATE_FIT',
        message: `Gate ${i + 1} does not match a bay: it is built in the bay it overlaps most, at that bay's width`,
      });
  });

  // level of each bay's base, per terrain rule
  const base = (bay: Bay): { a: number; b: number } =>
    p.followTerrain === 'racked'
      ? { a: bay.a.ground, b: bay.b.ground }
      : { a: Math.min(bay.a.ground, bay.b.ground), b: Math.min(bay.a.ground, bay.b.ground) };

  // posts: one at each bay boundary, tall enough for the higher of its two bays
  const postPoints = [bays[0]!.a, ...bays.map((b) => b.b)];
  postPoints.forEach((pt, i) => {
    const left = bays[i - 1];
    const right = bays[i];
    const top = Math.max(
      left ? base(left).b + p.height : -Infinity,
      right ? base(right).a + p.height : -Infinity,
    );
    const bottom = pt.ground - p.postEmbed;
    parts.push({
      roleKey: `posts/${i}`,
      catalogItemId: p.postItem,
      transform: placeLinear({ x: pt.x, y: pt.y, z: bottom }, { x: pt.x, y: pt.y, z: top })
        .transform,
      dims: { kind: 'linear', length: top - bottom },
      layer: 'framing',
    });
    if (p.concrete && ctx.lod !== 'massing') {
      const r = p.concrete.holeDiameter / 2;
      const post = pw * pw;
      parts.push({
        roleKey: `concrete/${i}`,
        catalogItemId: p.concrete.item,
        transform: {
          position: { x: pt.x, y: pt.y, z: bottom },
          rotation: TRANSFORM_IDENTITY.rotation,
        },
        dims: {
          kind: 'bulk',
          volume: { mode: 'explicit', mm3: Math.max(0, Math.PI * r * r - post) * p.postEmbed },
        },
        layer: 'concrete',
      });
    }
    if (p.postCap)
      parts.push({
        roleKey: `caps/${i}`,
        catalogItemId: p.postCap,
        transform: {
          position: { x: pt.x, y: pt.y, z: top },
          rotation: TRANSFORM_IDENTITY.rotation,
        },
        dims: { kind: 'unit' },
        layer: 'hardware',
      });
  });

  for (const bay of bays) {
    const dx = bay.b.x - bay.a.x;
    const dy = bay.b.y - bay.a.y;
    const L = Math.hypot(dx, dy);
    const ux = dx / L;
    const uy = dy / L;
    const clear = L - pw;
    const bs = base(bay);
    const at = (t: number, z0: number, z1: number, off = 0) => {
      // a point `t` (0..1) along the bay, between the posts' faces, at the height interpolated between the two ends
      const along = pw / 2 + t * clear;
      const f = along / L;
      return {
        x: bay.a.x + ux * along - uy * off,
        y: bay.a.y + uy * along + ux * off,
        z: z0 + (z1 - z0) * f,
      };
    };
    const g = gateOf(bay);
    if (g >= 0) {
      const gate = p.gates[g]!;
      const mid = at(0.5, bs.a, bs.b);
      parts.push({
        roleKey: `gates/${g}/leaf`,
        catalogItemId: gate.item,
        transform: {
          position: { x: mid.x, y: mid.y, z: bs.a },
          rotation: placeLinear({ x: 0, y: 0, z: 0 }, { x: ux, y: uy, z: 0 }).transform.rotation,
        },
        dims: { kind: 'unit' },
        layer: 'framing',
      });
      parts.push({
        roleKey: `gates/${g}/hinges`,
        catalogItemId: gate.hinges,
        transform: {
          position: { x: bay.a.x, y: bay.a.y, z: bs.a + 300 },
          rotation: TRANSFORM_IDENTITY.rotation,
        },
        dims: { kind: 'unit' },
        layer: 'hardware',
      });
      parts.push({
        roleKey: `gates/${g}/latch`,
        catalogItemId: gate.latch,
        transform: {
          position: { x: bay.b.x, y: bay.b.y, z: bs.b + p.height / 2 },
          rotation: TRANSFORM_IDENTITY.rotation,
        },
        dims: { kind: 'unit' },
        layer: 'hardware',
      });
      continue;
    }
    if (p.style === 'panel') {
      const mid = at(0.5, bs.a, bs.b);
      parts.push({
        roleKey: `panels/${bay.n}`,
        catalogItemId: p.panelItem,
        transform: {
          position: { x: mid.x, y: mid.y, z: bs.a },
          rotation: placeLinear({ x: 0, y: 0, z: 0 }, { x: ux, y: uy, z: 0 }).transform.rotation,
        },
        dims: { kind: 'unit' },
        layer: 'framing',
      });
      continue;
    }
    // rails: on the face of the posts, spaced down the height
    const rows = p.rails.count;
    for (let r = 0; r < rows; r++) {
      const h = 150 + (r * (p.height - 300)) / (rows - 1);
      const a = at(0, bs.a + h, bs.b + h);
      const b = at(1, bs.a + h, bs.b + h);
      parts.push({
        roleKey: `rails/${bay.n}/${r}`,
        catalogItemId: p.rails.item,
        transform: placeLinear(a, b, { roll: Math.PI / 2 }).transform,
        dims: { kind: 'linear', length: Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) },
        layer: 'framing',
      });
    }
    // boards: standing on the rails' outer face
    const gap = p.style === 'privacy' ? 0 : p.boards.gap;
    const pitch = bw + gap;
    const n = Math.max(1, Math.floor((clear + gap) / pitch + 1e-9));
    const layers = p.style === 'shadowbox' ? ['front', 'back'] : [''];
    const len = p.height - p.boards.clearance;
    if (len > boardLen + 1)
      diagnostics.push({
        severity: 'warning',
        code: 'FENCE_BOARD_TOO_SHORT',
        message: `A ${Math.round(p.height / IN)}" fence needs boards longer than the ${Math.round(boardLen / IN)}" ones chosen`,
      });
    for (const layer of layers) {
      const off = railT / 2 + bt / 2 + (layer === 'back' ? -(railT + bt) : 0);
      const count = layer === 'back' ? n - 1 : n;
      for (let k = 0; k < count; k++) {
        const t =
          ((layer === 'back' ? pitch : 0) + bw / 2 + k * pitch * (layer === 'back' ? 1 : 1)) /
          clear;
        const bottom = at(
          Math.min(1, t),
          bs.a + p.boards.clearance,
          bs.b + p.boards.clearance,
          off,
        );
        parts.push({
          roleKey: `boards/${bay.n}/${k}${layer ? `/${layer}` : ''}`,
          catalogItemId: p.boards.item,
          transform: placeLinear(bottom, { ...bottom, z: bottom.z + len }).transform,
          dims: { kind: 'linear', length: len },
          layer: 'finish',
        });
      }
    }
  }
  return { parts, diagnostics };
}

export const fenceDefinition: AssemblyDefinition<FenceParams> = {
  type: 'fence',
  version: 1,
  paramsSchema: FenceParams as z.ZodType<FenceParams, unknown>,
  migrations: [],
  defaults: () =>
    FenceParams.parse({
      path: [
        { x: 0, y: 0 },
        { x: 4876.8, y: 0 },
      ],
    }),
  generate: generateFence,
};
