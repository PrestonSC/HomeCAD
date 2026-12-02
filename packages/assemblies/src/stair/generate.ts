import {
  TRANSFORM_IDENTITY,
  type Diagnostic,
  type FasteningSpec,
  type PartOp,
} from '@homecad/core';
import { displayLayer, rectOutline } from '../lib/display';
import { z } from 'zod';
import { layoutOnCenter, placeLinear } from '../lib/layout';
import { stairCalc } from '../lib/stairs';
import { longestStock, profileSize } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;

const nails = (...rules: Array<[string, number]>): { fastening: FasteningSpec } => ({
  fastening: {
    rules: rules.map(([catalogItemId, value]) => ({ catalogItemId, pattern: 'count', value })),
  } as FasteningSpec,
});
/** Screws for a tread: composite boards take color-match screws and a plug in each hole, wood boards plain deck screws. */
const treadScrews = (item: string, n: number): Array<[string, number]> =>
  item.includes('composite')
    ? [
        ['fastener.screw.composite-2_5in', n],
        ['fastener.plug.composite', n],
      ]
    : [['fastener.screw.deck-2_5in', n]];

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
  /** Closed risers: boards across the front of each step. Leave out for open risers (not allowed over 30" with a gap of 4" or more). */
  riser: z.object({ item: z.string() }).nullable().default({ item: 'pt-lumber.gc.1x8' }),
  kicker: z.string().nullable().default('pt-lumber.gc.2x4'),
  /** What holds the foot of the stringers: where they bear on the ground. A concrete landing pad, or `null` for none. */
  pad: z
    .object({
      depth: z
        .number()
        .positive()
        .default(36 * IN),
      thickness: z
        .number()
        .positive()
        .default(4 * IN),
      item: z.string().default('concrete.mix.general'),
    })
    .nullable()
    .default({ depth: 36 * IN, thickness: 4 * IN, item: 'concrete.mix.general' }),
  /** Hardware that ties the top of each stringer to the deck's outermost joist. */
  connector: z.string().nullable().default('hardware.stringer-connector-lsc'),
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

  // The stringers are cut ("notched") boards. Their top edge runs through the underside of the treads, from the first seat (one
  // riser up, less the tread's thickness) to the deck's joist level at the top; each tread's seat and riser cut is a right-angled
  // triangle (the riser and the tread) taken out of that edge, which leaves a throat of solid board under every notch.
  const count =
    p.stringer.count === 'auto'
      ? Math.max(2, Math.ceil(p.width / (16 * IN)) + 1)
      : p.stringer.count;
  const ys = layoutOnCenter(p.width - st, (p.width - st) / (count - 1)).map((y) => y + st / 2);
  const lineStart = { x: 0, z: riser - tt };
  const lineEnd = { x: calc.totalRun, z: p.totalRise - tt };
  // the board hangs below that line by its whole width, measured square to the slope
  const dx = sw * sin;
  const dz = -sw * cos;
  const length = Math.hypot(lineEnd.x - lineStart.x, lineEnd.z - lineStart.z);
  const throat = sw - (riser * run) / Math.hypot(riser, run);
  if (throat < 3.5 * IN - 1)
    diagnostics.push({
      severity: 'warning',
      code: 'STAIR_THROAT',
      message: `Cutting the notches leaves ${(throat / IN).toFixed(1)}" of solid board under them; at least 3-1/2" is needed: use a wider stringer`,
    });
  if (length > longestStock(stringerItem))
    diagnostics.push({
      severity: 'error',
      code: 'STAIR_STRINGER_TOO_LONG',
      message: 'The stringer is longer than the boards come: use a landing or shorten the rise',
    });
  const notches: PartOp[] = [];
  for (let i = 1; i <= treads; i++) {
    const to = (i * run) / cos;
    notches.push({
      op: 'wedge',
      edge: 'y+',
      from: ((i - 1) * run) / cos,
      to,
      apexAt: to - riser * sin,
      depth: riser * cos,
    });
  }
  // the top end is cut plumb against the deck's rim, the foot level on the ground
  const ends: PartOp[] = [
    { op: 'miter', end: 'end', angle: alpha, axis: 'width' },
    { op: 'miter', end: 'start', angle: -(Math.PI / 2 - alpha), axis: 'width' },
  ];
  const conn = p.connector ? ctx.catalog.get(p.connector)?.unit?.size : undefined;
  ys.forEach((y, k) => {
    const a = { x: lineStart.x + (dx / 2) * 0 + dx, y, z: lineStart.z + dz };
    void a;
    // the board's centre line is half its width below the top edge
    const c0 = { x: lineStart.x + (sw / 2) * sin, y, z: lineStart.z - (sw / 2) * cos };
    const c1 = { x: c0.x + length * cos, y, z: c0.z + length * sin };
    parts.push({
      roleKey: `stringers/${k}`,
      catalogItemId: p.stringer.item,
      transform: placeLinear(c0, c1, { roll: Math.PI / 2 }).transform,
      dims: { kind: 'linear', length },
      ops: [...notches, ...ends],
      // the foot is toe-screwed to the kicker
      ...nails(['fastener.screw.structural-3in', 2]),
      layer: 'framing',
    });
    if (p.connector)
      parts.push({
        roleKey: `connectors/${k}`,
        catalogItemId: p.connector,
        // on the face of the deck's rim at the top end (its leg flat against it, inside the rim's depth), its other leg against the side of
        // the stringer: turned so its rim leg faces the deck (the model's -y becomes the stair's +x)
        transform: {
          position: {
            x: calc.totalRun - (conn?.y ?? 76.2) / 2,
            y: y + st / 2 - (conn?.x ?? 76.2) / 2 + 2,
            z: p.totalRise - tt - 15 - (conn?.z ?? 127),
          },
          rotation: { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 },
        },
        dims: { kind: 'unit' },
        // eight connector screws (SD9 x 1-1/2") per connector: half into the deck's rim, half into the stringer
        ...nails(['fastener.screw.sd-9x1_5', 8]),
        layer: 'hardware',
      });
  });

  // closed risers stand against the plumb face of each notch; each tread sits on its seat, butted to the riser behind it and
  // overhanging the riser in front by the nosing
  const rItem = p.riser ? ctx.catalog.get(p.riser.item) : undefined;
  const [rw, rt] = rItem ? profileSize(rItem) : [0, 0];
  const pitch = tw + p.tread.gap;
  const perTread = Math.max(1, Math.ceil((run + p.nosing + p.tread.gap) / pitch - 1e-9));
  for (let i = 1; i <= treads; i++) {
    const front = (i - 1) * run - rt - p.nosing;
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
        // two screws into every stringer (composite treads: color-match screws with a plug in each hole)
        ...nails(...treadScrews(p.tread.item, 2 * count)),
        layer: 'finish',
      });
    }
  }
  if (p.riser) {
    // the top riser is the deck's own rim, so the boards stop one short
    for (let i = 1; i <= risers - 1; i++) {
      const h = i === 1 ? riser - tt : riser;
      const x = (i - 1) * run - rt / 2;
      const zc = i === 1 ? h / 2 : (i - 1) * riser - tt + h / 2;
      parts.push({
        roleKey: `risers/${i}`,
        catalogItemId: p.riser.item,
        transform: placeLinear({ x, y: 0, z: zc }, { x, y: p.width, z: zc }, { roll: Math.PI / 2 })
          .transform,
        dims: { kind: 'linear', length: p.width, ...(h < rw ? { ripWidth: h } : {}) },
        ...nails(['fastener.screw.deck-2_0in', 2 * count]),
        layer: 'finish',
      });
    }
  } else if (p.totalRise > 30 * IN && riser - tt > 4 * IN)
    diagnostics.push({
      severity: 'warning',
      code: 'STAIR_OPEN_RISERS',
      message: `With open risers a 4" sphere must not pass between the treads (IRC R311.7.5.1): the opening is ${((riser - tt) / IN).toFixed(1)}". Add risers`,
    });
  // the foot: a concrete pad, and a treated 2x4 kicker lying on it that the stringers bear against
  const footX = sw * sin;
  if (p.pad) {
    const x0 = -p.pad.depth;
    const x1 = footX + 4 * IN;
    const area = (x1 - x0) * (p.width + 4 * IN);
    parts.push({
      roleKey: 'pad',
      catalogItemId: p.pad.item,
      transform: {
        position: { x: 0, y: 0, z: -p.pad.thickness },
        rotation: TRANSFORM_IDENTITY.rotation,
      },
      dims: { kind: 'bulk', volume: { mode: 'explicit', mm3: area * p.pad.thickness } },
      layer: 'concrete',
    });
    parts.push(
      displayLayer(
        'pad',
        'concrete',
        rectOutline(x0, -2 * IN, x1, p.width + 2 * IN),
        -p.pad.thickness,
        p.pad.thickness,
        'concrete',
      ),
    );
  }
  if (p.kicker) {
    const [kw, kt] = profileSize(ctx.catalog.get(p.kicker));
    const x = footX + kw / 2;
    parts.push({
      roleKey: 'kicker',
      catalogItemId: p.kicker,
      transform: placeLinear({ x, y: 0, z: kt / 2 }, { x, y: p.width, z: kt / 2 }).transform,
      dims: { kind: 'linear', length: p.width },
      // anchored to the pad with concrete screws, and against the pad with a bead of construction adhesive (not counted)
      ...nails(['fastener.screw.concrete-3_25in', Math.max(3, Math.ceil(p.width / (16 * IN)))]),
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
