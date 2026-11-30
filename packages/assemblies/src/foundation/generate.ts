import { displayLayer, stripOutline } from '../lib/display';
import { TRANSFORM_IDENTITY, type Diagnostic, type PartDims } from '@homecad/core';
import { z } from 'zod';
import { layoutOnCenter, placeLinear } from '../lib/layout';
import { longestStock, profileSize, splitRun } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;
const Pt = z.object({ x: z.number(), y: z.number() });

/**
 * A strip footing, with or without a stem wall on it, round a closed outline (the centre line of the wall). Frame: z = 0 is the top of
 * the wall, where the sill plate sits; the wall and footing go down from there.
 */
export const FoundationParams = z.object({
  kind: z.enum(['stemWall', 'stripFooting']).default('stemWall'),
  /** Corners of the centre line, in order. */
  outline: z.object({ outer: z.array(Pt).min(3) }),
  footing: z
    .object({
      width: z
        .number()
        .positive()
        .default(16 * IN),
      depth: z
        .number()
        .positive()
        .default(8 * IN),
    })
    .default({ width: 16 * IN, depth: 8 * IN }),
  wall: z
    .object({
      thickness: z
        .number()
        .positive()
        .default(8 * IN),
      height: z
        .number()
        .positive()
        .default(48 * IN),
    })
    .default({ thickness: 8 * IN, height: 48 * IN }),
  /** How far the top of the wall stands above the ground. */
  aboveGrade: z
    .number()
    .min(0)
    .default(8 * IN),
  concreteItem: z.string().default('concrete.mix.general'),
  rebar: z
    .object({
      item: z.string().default('concrete.rebar.4'),
      footingBars: z.number().int().min(0).default(2),
      wallBars: z.number().int().min(0).default(2),
    })
    .default({ item: 'concrete.rebar.4', footingBars: 2, wallBars: 2 }),
  anchorBolts: z
    .object({
      item: z.string().default('fastener.anchor.foundation-bolt-1_2x10'),
      spacing: z
        .number()
        .positive()
        .default(72 * IN),
      edgeInset: z
        .number()
        .min(0)
        .default(12 * IN),
    })
    .nullable()
    .default({
      item: 'fastener.anchor.foundation-bolt-1_2x10',
      spacing: 72 * IN,
      edgeInset: 12 * IN,
    }),
});
export type FoundationParams = z.infer<typeof FoundationParams>;

const bulk = (mm3: number): PartDims => ({ kind: 'bulk', volume: { mode: 'explicit', mm3 } });

/**
 * Role keys: `footing/<edge>` and `wall/<edge>` (bulk concrete), `rebar/footing/<bar>/<edge>/<piece>`, `rebar/wall/<bar>/<edge>/<piece>`,
 * `bolts/<edge>/<k>`. Each edge is counted along its centre line, so the concrete adds up exactly to the ring's volume.
 */
export function generateFoundation(p: FoundationParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const ring = p.outline.outer;
  const withWall = p.kind === 'stemWall';
  const wallH = withWall ? p.wall.height : 0;
  const zFooting = -wallH - p.footing.depth;
  const rebarItem = ctx.catalog.get(p.rebar.item);
  const max = longestStock(rebarItem, 6096);
  const dia = profileSize(rebarItem)[0];
  const frost = ctx.settings.defaults.frostDepth ?? 914.4;
  const belowGrade = wallH + p.footing.depth - p.aboveGrade;
  if (belowGrade < frost - 1)
    diagnostics.push({
      severity: 'warning',
      code: 'FOOTING_ABOVE_FROST',
      message: `The bottom of the footing is ${Math.round(belowGrade / IN)}" below the ground; frost depth here is ${Math.round(frost / IN)}"`,
    });
  const boltSize = p.anchorBolts ? ctx.catalog.get(p.anchorBolts.item)?.unit?.size : undefined;

  ring.forEach((a, e) => {
    const b = ring[(e + 1) % ring.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1) return;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    const at = (d: number, off: number, z: number) => ({
      x: a.x + ux * d - uy * off,
      y: a.y + uy * d + ux * off,
      z,
    });
    parts.push({
      roleKey: `footing/${e}`,
      catalogItemId: p.concreteItem,
      transform: {
        position: { x: a.x, y: a.y, z: zFooting },
        rotation: TRANSFORM_IDENTITY.rotation,
      },
      dims: bulk(len * p.footing.width * p.footing.depth),
      layer: 'concrete',
    });
    parts.push(
      displayLayer(
        `footing/${e}`,
        'concrete',
        stripOutline(a, b, p.footing.width),
        zFooting,
        p.footing.depth,
        'concrete',
      ),
    );
    if (withWall)
      parts.push({
        roleKey: `wall/${e}`,
        catalogItemId: p.concreteItem,
        transform: {
          position: { x: a.x, y: a.y, z: -wallH },
          rotation: TRANSFORM_IDENTITY.rotation,
        },
        dims: bulk(len * p.wall.thickness * wallH),
        layer: 'concrete',
      });
    if (withWall)
      parts.push(
        displayLayer(
          `wall/${e}`,
          'concrete',
          stripOutline(a, b, p.wall.thickness),
          -wallH,
          wallH,
          'concrete',
        ),
      );
    if (ctx.lod === 'massing') return;
    const bars = (group: 'footing' | 'wall', n: number, width: number, z: number): void => {
      for (let k = 0; k < n; k++) {
        const off = n === 1 ? 0 : (k / (n - 1) - 0.5) * (width - 2 * 75);
        splitRun(len, max, dia * 40).forEach(([s, t], i) => {
          parts.push({
            roleKey: `rebar/${group}/${k}/${e}/${i}`,
            catalogItemId: p.rebar.item,
            transform: placeLinear(at(s, off, z), at(t, off, z)).transform,
            dims: { kind: 'linear', length: t - s },
            layer: 'reinforcement',
          });
        });
      }
    };
    bars('footing', p.rebar.footingBars, p.footing.width, zFooting + 75);
    if (withWall) bars('wall', p.rebar.wallBars, p.wall.thickness, -wallH / 2);
    if (withWall && p.anchorBolts && boltSize) {
      // a bolt within 12" of each end of the edge, and none further apart than the spacing
      const inner = len - 2 * p.anchorBolts.edgeInset;
      const n = Math.max(1, Math.ceil(inner / p.anchorBolts.spacing - 1e-9));
      const offs = layoutOnCenter(inner, inner / n, { endMember: false });
      offs.forEach((d, k) =>
        parts.push({
          roleKey: `bolts/${e}/${k}`,
          catalogItemId: p.anchorBolts!.item,
          transform: {
            position: at(p.anchorBolts!.edgeInset + d, 0, -boltSize.z * 0.7),
            rotation: TRANSFORM_IDENTITY.rotation,
          },
          dims: { kind: 'unit' },
          layer: 'hardware',
        }),
      );
    }
  });
  return { parts, diagnostics };
}

export const foundationDefinition: AssemblyDefinition<FoundationParams> = {
  type: 'foundation',
  version: 1,
  paramsSchema: FoundationParams as z.ZodType<FoundationParams, unknown>,
  migrations: [],
  defaults: () =>
    FoundationParams.parse({
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 7315.2, y: 0 },
          { x: 7315.2, y: 9144 },
          { x: 0, y: 9144 },
        ],
      },
    }),
  generate: generateFoundation,
  footprint: (p) => ({ outer: p.outline.outer }),
};
