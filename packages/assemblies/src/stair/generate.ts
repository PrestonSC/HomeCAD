import { TRANSFORM_IDENTITY, type Diagnostic } from '@homecad/core';
import { z } from 'zod';
import { layoutOnCenter, placeLinear } from '../lib/layout';
import { stairCalc } from '../lib/stairs';
import { longestStock, profileSize } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;

/**
 * A straight stair. Frame: the stair climbs along +X from x = 0 (the face of the first riser, on the ground) to the top riser at
 * x = total run, which meets the deck or landing; its width runs along +Y from y = 0; z = 0 is the ground at the foot.
 */
export const StairParams = z.object({
  width: z
    .number()
    .positive()
    .default(36 * IN),
  totalRise: z
    .number()
    .positive()
    .default(30 * IN),
  /** Taller risers than this are not allowed (the code limit is 7-3/4"). */
  maxRiser: z
    .number()
    .positive()
    .default(7.75 * IN),
  minTread: z
    .number()
    .positive()
    .default(10 * IN),
  nosing: z
    .number()
    .min(0)
    .default(1 * IN),
  stringer: z
    .object({
      item: z.string().default('pt-lumber.gc.2x12'),
      /** `auto`: no more than 16" on center. */
      count: z.union([z.literal('auto'), z.number().int().min(2).max(12)]).default('auto'),
    })
    .default({ item: 'pt-lumber.gc.2x12', count: 'auto' }),
  tread: z
    .object({ item: z.string().default('decking.pt.5_4x6'), gap: z.number().min(0).default(6.35) })
    .default({ item: 'decking.pt.5_4x6', gap: 6.35 }),
  riser: z.object({ item: z.string() }).nullable().default(null),
  kicker: z.string().nullable().default('pt-lumber.gc.2x4'),
  /**
   * For stairs that climb through a floor: how far from the foot the opening in the floor above begins (the floor covers the stairs up to there), and how thick that floor
   * is (framing and subfloor). The headroom there is checked against 6'8". Leave out for stairs in the open.
   */
  headroom: z
    .object({
      openingEdge: z.number().min(0),
      floorThickness: z
        .number()
        .min(0)
        .default(10 * IN),
    })
    .nullable()
    .default(null),
});
export type StairParams = z.infer<typeof StairParams>;

/** Role keys: `stringers/<k>`, `treads/<n>/<b>`, `risers/<n>`, `kicker`. Tread 1 is the lowest. */
export function generateStair(p: StairParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const calc = stairCalc(p.totalRise, p.maxRiser, p.minTread);
  const { riser, tread: run, risers, treads } = calc;
  if (p.maxRiser > 7.75 * IN + 0.5)
    diagnostics.push({
      severity: 'warning',
      code: 'STAIR_RISER_LIMIT',
      message: `A riser limit above 7-3/4" is more than most codes allow (IRC R311.7.5.1)`,
    });
  if (p.minTread < 10 * IN - 0.5)
    diagnostics.push({
      severity: 'warning',
      code: 'STAIR_TREAD_LIMIT',
      message: `A tread under 10" is less than most codes allow (IRC R311.7.5.2)`,
    });
  if (p.width < 36 * IN - 0.5)
    diagnostics.push({
      severity: 'warning',
      code: 'STAIR_NARROW',
      message: 'Stairs are usually at least 36" wide (IRC R311.7.1)',
    });

  if (p.headroom) {
    // the floor above covers the stairs up to the opening's edge, and the nose line is highest there: the clear height is measured straight up from it
    const edge = Math.min(p.headroom.openingEdge, calc.totalRun);
    const nose = riser + (riser / run) * edge;
    const clear = p.totalRise - p.headroom.floorThickness - nose;
    if (clear < 80 * IN - 1)
      diagnostics.push({
        severity: 'error',
        code: 'STAIR_HEADROOM',
        message: `Headroom under the floor above is ${(clear / IN).toFixed(1)}" where it begins; the code asks for 80" (6'8"): make the stairwell begin sooner (longer)`,
      });
  }
  const stringerItem = ctx.catalog.get(p.stringer.item);
  const [sw, st] = profileSize(stringerItem);
  const treadItem = ctx.catalog.get(p.tread.item);
  const [tw, tt] = profileSize(treadItem);
  const alpha = Math.atan2(riser, run);
  const cos = Math.cos(alpha);
  const sin = Math.sin(alpha);

  // stringers: the board's top edge follows the line of the tread noses, from (0, riser) to (total run, total rise)
  const count =
    p.stringer.count === 'auto'
      ? Math.max(2, Math.ceil(p.width / (16 * IN)) + 1)
      : p.stringer.count;
  const ys = layoutOnCenter(p.width - st, (p.width - st) / (count - 1)).map((y) => y + st / 2);
  const lineStart = { x: 0, z: riser };
  const lineEnd = { x: calc.totalRun, z: p.totalRise };
  // the board hangs below the nose line by half its width, measured square to the slope
  const dx = (sw / 2) * sin;
  const dz = -(sw / 2) * cos;
  const length = Math.hypot(lineEnd.x - lineStart.x, lineEnd.z - lineStart.z);
  if (length > longestStock(stringerItem))
    diagnostics.push({
      severity: 'error',
      code: 'STAIR_STRINGER_TOO_LONG',
      message: 'The stringer is longer than the boards come: use a landing or shorten the rise',
    });
  ys.forEach((y, k) => {
    const a = { x: lineStart.x + dx, y, z: lineStart.z + dz };
    const b = { x: a.x + length * cos, y, z: a.z + length * sin };
    parts.push({
      roleKey: `stringers/${k}`,
      catalogItemId: p.stringer.item,
      transform: placeLinear(a, b, { roll: Math.PI / 2 }).transform,
      dims: { kind: 'linear', length },
      layer: 'framing',
    });
  });

  // treads: boards across the full width, the first one overhanging the riser by the nosing
  const pitch = tw + p.tread.gap;
  const perTread = Math.max(1, Math.ceil((run + p.nosing + p.tread.gap) / pitch - 1e-9));
  for (let i = 1; i <= treads; i++) {
    const front = (i - 1) * run - p.nosing;
    for (let b = 0; b < perTread; b++) {
      const x = front + tw / 2 + b * pitch;
      parts.push({
        roleKey: `treads/${i}/${b}`,
        catalogItemId: p.tread.item,
        transform: placeLinear(
          { x, y: 0, z: i * riser - tt / 2 },
          { x, y: p.width, z: i * riser - tt / 2 },
        ).transform,
        dims: { kind: 'linear', length: p.width },
        layer: 'finish',
      });
    }
  }
  if (p.riser) {
    const [rw, rt] = profileSize(ctx.catalog.get(p.riser.item));
    for (let i = 1; i <= risers; i++) {
      const h = riser - (i === 1 ? 0 : tt);
      const x = (i - 1) * run + rt / 2;
      const zc = i === 1 ? h / 2 : (i - 1) * riser + h / 2;
      parts.push({
        roleKey: `risers/${i}`,
        catalogItemId: p.riser.item,
        transform: placeLinear({ x, y: 0, z: zc }, { x, y: p.width, z: zc }, { roll: Math.PI / 2 })
          .transform,
        dims: { kind: 'linear', length: p.width, ...(h < rw ? { ripWidth: h } : {}) },
        layer: 'finish',
      });
    }
  }
  if (p.kicker) {
    const [kw] = profileSize(ctx.catalog.get(p.kicker));
    parts.push({
      roleKey: 'kicker',
      catalogItemId: p.kicker,
      transform: placeLinear(
        { x: -kw / 2 - 50, y: 0, z: 19 },
        { x: -kw / 2 - 50, y: p.width, z: 19 },
      ).transform,
      dims: { kind: 'linear', length: p.width },
      layer: 'framing',
    });
  }
  return { parts, diagnostics };
}

export const stairDefinition: AssemblyDefinition<StairParams> = {
  type: 'stair',
  version: 1,
  paramsSchema: StairParams as z.ZodType<StairParams, unknown>,
  migrations: [],
  defaults: () => StairParams.parse({}),
  generate: generateStair,
  footprint: (p) => {
    const run = stairCalc(p.totalRise, p.maxRiser, p.minTread).totalRun + p.nosing;
    return {
      outer: [
        { x: -p.nosing, y: 0 },
        { x: run, y: 0 },
        { x: run, y: p.width },
        { x: -p.nosing, y: p.width },
      ],
    };
  },
};
void TRANSFORM_IDENTITY;
