import { TRANSFORM_IDENTITY, type PartDims } from '@homecad/core';
import { bounds, difference, type Polygon } from '@homecad/geometry';
import { z } from 'zod';
import { fillSheets } from '../lib/fill';
import { layoutOnCenter, placeLinear } from '../lib/layout';
import { longestStock, profileSize, splitRun } from '../lib/stock';
import { CeilingFixtureParams, CEILING_KINDS } from '../ceiling-fixture/generate';
import type {
  AssemblyDefinition,
  GeneratedPart,
  GeneratedSurface,
  GenContext,
  GenResult,
} from '../types';

const Pt = z.object({ x: z.number(), y: z.number() });

/**
 * A drywall ceiling under joists. Frame: z = 0 is the finished ceiling surface; the drywall is above it and the furring above that.
 * The outline is the room (rectangular: furring runs along x unless `furringAcross` turns it).
 */
export const CeilingParams = z.object({
  outline: z.object({ outer: z.array(Pt).min(3), holes: z.array(z.array(Pt).min(3)).optional() }),
  drywall: z
    .object({ item: z.string().default('drywall.regular.5_8'), stagger: z.boolean().default(true) })
    .default({ item: 'drywall.regular.5_8', stagger: true }),
  /** Strips screwed across the joists, to carry the drywall flat; `null` fixes the drywall to the joists. */
  furring: z
    .object({
      item: z.string().default('lumber.spf.1x3'),
      spacing: z.number().positive().default(406.4),
    })
    .nullable()
    .default(null),
  tape: z.string().nullable().default('drywall.tape.paper-250'),
  compound: z.string().nullable().default('drywall.compound.all-purpose'),
});
export type CeilingParams = z.infer<typeof CeilingParams>;

/** Role keys: `drywall/<row>/<col>`, `furring/<n>/<i>`, `tape`, `compound` (coverage). */
export function generateCeiling(p: CeilingParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  // lights hosted on this ceiling: the drywall is cut round each (a box or a recessed light, a round hole)
  const holes: Polygon[] = ctx.hosted.flatMap((h) => {
    if (h.type !== 'ceilingFixture') return [];
    const r = CeilingFixtureParams.safeParse(h.params);
    if (!r.success) return [];
    const radius = CEILING_KINDS[r.data.kind].hole / 2;
    return [
      {
        outer: Array.from({ length: 20 }, (_, i) => ({
          x: r.data.x + radius * Math.cos((i * Math.PI * 2) / 20),
          y: r.data.y + radius * Math.sin((i * Math.PI * 2) / 20),
        })),
      },
    ];
  });
  const whole: Polygon = p.outline;
  const region: Polygon = holes.length > 0 ? (difference([whole], holes)[0] ?? whole) : whole;
  const b = bounds(whole.outer);
  const sheet = ctx.catalog.get(p.drywall.item)?.sheet;
  const thickness = sheet?.thickness ?? 15.9;
  let area = 0;
  if (!sheet)
    return {
      parts,
      diagnostics: [
        {
          severity: 'error',
          code: 'CEILING_NO_SHEET',
          message: `${p.drywall.item} is not a sheet: choose drywall`,
        },
      ],
    };
  for (const c of fillSheets(
    region,
    { width: sheet.width, length: sheet.length },
    { stagger: p.drywall.stagger, origin: { x: b.x0, y: b.y0 } },
  )) {
    const dims: PartDims = {
      kind: 'sheet',
      outline: {
        outer: c.outline.outer.map((q) => ({ x: q.x, y: q.y })),
        ...(c.outline.holes
          ? { holes: c.outline.holes.map((h) => h.map((q) => ({ x: q.x, y: q.y }))) }
          : {}),
      },
    };
    area += 0;
    parts.push({
      roleKey: `drywall/${c.row}/${c.col}`,
      catalogItemId: p.drywall.item,
      transform: { position: { x: 0, y: 0, z: -thickness }, rotation: TRANSFORM_IDENTITY.rotation },
      dims,
      fastening: {
        rules: [
          { catalogItemId: 'fastener.screw.drywall-1_625in', pattern: 'perSqFt', value: 1.7 },
        ],
      } as never,
      layer: 'finish',
    });
  }
  if (p.furring && ctx.lod !== 'massing') {
    const item = ctx.catalog.get(p.furring.item);
    const [fw, ft] = profileSize(item);
    const max = longestStock(item);
    layoutOnCenter(b.y1 - b.y0 - fw, p.furring.spacing).forEach((off, n) => {
      const y = b.y0 + fw / 2 + off;
      splitRun(b.x1 - b.x0, max, 0).forEach(([s, e], i) =>
        parts.push({
          roleKey: `furring/${n}/${i}`,
          catalogItemId: p.furring!.item,
          transform: placeLinear({ x: b.x0 + s, y, z: ft / 2 }, { x: b.x0 + e, y, z: ft / 2 })
            .transform,
          dims: { kind: 'linear', length: e - s },
          layer: 'framing',
        }),
      );
    });
  }
  const sheetArea = difference([region], []).reduce(
    (s, q) =>
      s +
      Math.abs(
        q.outer.reduce(
          (t, a, i) =>
            t +
            (a.x * q.outer[(i + 1) % q.outer.length]!.y -
              q.outer[(i + 1) % q.outer.length]!.x * a.y) /
              2,
          0,
        ),
      ),
    0,
  );
  void area;
  const cover = (roleKey: string, id: string): void => {
    parts.push({
      roleKey,
      catalogItemId: id,
      transform: { position: { x: 0, y: 0, z: 0 }, rotation: TRANSFORM_IDENTITY.rotation },
      dims: { kind: 'coverage', area: sheetArea },
      layer: 'finish',
    });
  };
  if (p.tape) cover('tape', p.tape);
  if (p.compound) cover('compound', p.compound);
  // the underside of the drywall, facing down: turned over about x, so its y runs the other way
  const flip = (q: { x: number; y: number }) => ({ x: q.x, y: -q.y });
  const surfaces: GeneratedSurface[] = [
    {
      id: 'bottom',
      label: 'Ceiling',
      kind: 'ceiling',
      side: 'bottom',
      outline: {
        outer: p.outline.outer.map(flip).reverse(),
        ...(p.outline.holes ? { holes: p.outline.holes.map((h) => h.map(flip).reverse()) } : {}),
      },
      transform: { position: { x: 0, y: 0, z: -thickness }, rotation: { x: 1, y: 0, z: 0, w: 0 } },
    },
  ];
  return { parts, diagnostics: [], surfaces };
}

export const ceilingDefinition: AssemblyDefinition<CeilingParams> = {
  type: 'ceiling',
  version: 1,
  paramsSchema: CeilingParams as z.ZodType<CeilingParams, unknown>,
  migrations: [],
  defaults: () =>
    CeilingParams.parse({
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 4267.2, y: 0 },
          { x: 4267.2, y: 3657.6 },
          { x: 0, y: 3657.6 },
        ],
      },
    }),
  generate: generateCeiling,
  footprint: (p) => ({ outer: p.outline.outer }),
};
