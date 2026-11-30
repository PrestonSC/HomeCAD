import { displayLayer, type DisplayKind } from '../lib/display';
import { TRANSFORM_IDENTITY, type PartDims } from '@homecad/core';
import {
  bounds,
  offsetPolygons,
  pointInPolygon,
  polygonArea,
  type Polygon,
} from '@homecad/geometry';
import { z } from 'zod';
import { placeLinear } from '../lib/layout';
import { longestStock, splitRun } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;
const Pt = z.object({ x: z.number(), y: z.number() });
const Polygon2 = z.object({
  outer: z.array(Pt).min(3),
  holes: z.array(z.array(Pt).min(3)).optional(),
});

export const YARD_KINDS = [
  'lawnSod',
  'lawnSeed',
  'bed',
  'mulch',
  'gravel',
  'groundcover',
  'groundPaint',
] as const;

/** What each kind of zone is made of, and how deep, unless told otherwise. */
const KIND_DEFAULTS: Record<(typeof YARD_KINDS)[number], { item: string; depth: number | null }> = {
  lawnSod: { item: 'landscape.sod.fescue', depth: null },
  lawnSeed: { item: 'landscape.seed.fescue-blend', depth: null },
  bed: { item: 'landscape.soil.garden-mix', depth: 6 * IN },
  mulch: { item: 'landscape.mulch.hardwood', depth: 3 * IN },
  gravel: { item: 'aggregate.gravel.clean-3_4', depth: 2 * IN },
  groundcover: { item: 'landscape.mulch.hardwood', depth: 2 * IN },
  /** Paint or sealer on the ground itself (a driveway, a court): no fill, only the coating's area. */
  groundPaint: { item: 'paint.ground.traffic', depth: null },
};

/** A lawn, bed, mulch or gravel area. Frame: z = 0 is the ground; fill goes above it. */
export const YardZoneParams = z.object({
  outline: Polygon2,
  kind: z.enum(YARD_KINDS).default('mulch'),
  /** The colour a ground paint is drawn in. */
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  /** Leave out to use the usual material for the kind. */
  surfaceItem: z.string().optional(),
  depth: z.number().positive().optional(),
  underlay: z
    .object({ item: z.string() })
    .nullable()
    .default({ item: 'landscape.fabric.weed-barrier' }),
  soilAmendment: z
    .object({ item: z.string(), depth: z.number().positive() })
    .nullable()
    .default(null),
  edging: z
    .object({
      item: z.string().default('landscape.edging.steel-4in'),
      stakeItem: z.string().default('landscape.edging.stake-10in'),
      stakeSpacing: z
        .number()
        .positive()
        .default(36 * IN),
    })
    .nullable()
    .default(null),
  plants: z
    .array(
      z.object({
        item: z.string(),
        spacing: z.number().positive(),
        pattern: z.enum(['grid', 'triangular']).default('grid'),
      }),
    )
    .default([]),
});
export type YardZoneParams = z.infer<typeof YardZoneParams>;

const at = (x: number, y: number, z: number) => ({
  position: { x, y, z },
  rotation: TRANSFORM_IDENTITY.rotation,
});
const bulk = (mm3: number): PartDims => ({ kind: 'bulk', volume: { mode: 'explicit', mm3 } });

/**
 * Role keys: `surface` (bulk volume of the fill, or the coverage of sod or seed), `underlay` (coverage), `amendment` (bulk),
 * `edging/<edge>/<i>`, `stakes/<edge>/<k>`, `plants/<set>/<ix>.<iy>` (kept from the grid, so adding area keeps the keys).
 */
export function generateYardZone(p: YardZoneParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const region: Polygon = p.outline;
  const area = polygonArea(region);
  const defaults = KIND_DEFAULTS[p.kind];
  const item = p.surfaceItem ?? defaults.item;
  const depth = p.depth ?? defaults.depth;

  if (defaults.depth === null)
    parts.push({
      roleKey: 'surface',
      catalogItemId: item,
      transform: at(0, 0, 0),
      dims: { kind: 'coverage', area },
      layer: 'surface',
    });
  else
    parts.push({
      roleKey: 'surface',
      catalogItemId: item,
      transform: at(0, 0, 0),
      dims: bulk(area * (depth ?? defaults.depth)),
      layer: 'surface',
    });
  if (p.kind === 'groundPaint')
    parts.push(
      displayLayer('surface', 'paint', p.outline, 5, 8, 'surface', p.color ?? '#6e6e70', item),
    );
  else {
    const kind: DisplayKind =
      p.kind === 'lawnSod' || p.kind === 'lawnSeed'
        ? 'lawn'
        : p.kind === 'gravel'
          ? 'gravel'
          : p.kind === 'mulch' || p.kind === 'groundcover'
            ? 'mulch'
            : 'soil';
    const thick = Math.max(25, depth ?? defaults.depth ?? 50);
    parts.push(displayLayer('surface', kind, p.outline, 0, thick, 'surface'));
  }
  if (p.underlay)
    parts.push({
      roleKey: 'underlay',
      catalogItemId: p.underlay.item,
      transform: at(0, 0, 0),
      dims: { kind: 'coverage', area },
      layer: 'surface',
    });
  if (p.soilAmendment)
    parts.push({
      roleKey: 'amendment',
      catalogItemId: p.soilAmendment.item,
      transform: at(0, 0, -p.soilAmendment.depth),
      dims: bulk(area * p.soilAmendment.depth),
      layer: 'surface',
    });

  if (p.edging && ctx.lod !== 'massing') {
    const ring = p.outline.outer;
    const max = longestStock(ctx.catalog.get(p.edging.item));
    ring.forEach((a, e) => {
      const b = ring[(e + 1) % ring.length]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1) return;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      splitRun(len, max, 0).forEach(([s, t], i) => {
        parts.push({
          roleKey: `edging/${e}/${i}`,
          catalogItemId: p.edging!.item,
          transform: placeLinear(
            { x: a.x + ux * s, y: a.y + uy * s, z: 50 },
            { x: a.x + ux * t, y: a.y + uy * t, z: 50 },
            { roll: Math.PI / 2 },
          ).transform,
          dims: { kind: 'linear', length: t - s },
          layer: 'edging',
        });
      });
      const n = Math.max(2, Math.ceil(len / p.edging!.stakeSpacing) + 1);
      for (let k = 0; k < n; k++) {
        const d = (len * k) / (n - 1);
        parts.push({
          roleKey: `stakes/${e}/${k}`,
          catalogItemId: p.edging!.stakeItem,
          transform: at(a.x + ux * d, a.y + uy * d, -100),
          dims: { kind: 'unit' },
          layer: 'edging',
        });
      }
    });
  }

  if (ctx.lod !== 'massing')
    p.plants.forEach((set, si) => {
      const inner = offsetPolygons([region], -set.spacing / 2)[0] ?? region;
      const b = bounds(inner.outer);
      const rowGap =
        set.pattern === 'triangular' ? set.spacing * Math.sin(Math.PI / 3) : set.spacing;
      for (let iy = 0; b.y0 + iy * rowGap <= b.y1 + 1e-6; iy++) {
        const shift = set.pattern === 'triangular' && iy % 2 === 1 ? set.spacing / 2 : 0;
        for (let ix = 0; b.x0 + shift + ix * set.spacing <= b.x1 + 1e-6; ix++) {
          const x = b.x0 + shift + ix * set.spacing;
          const y = b.y0 + iy * rowGap;
          if (!pointInPolygon({ x, y }, inner)) continue;
          parts.push({
            roleKey: `plants/${si}/${ix}.${iy}`,
            catalogItemId: set.item,
            transform: at(x, y, 0),
            dims: { kind: 'unit' },
            layer: 'planting',
          });
        }
      }
    });
  return { parts, diagnostics: [] };
}

export const yardZoneDefinition: AssemblyDefinition<YardZoneParams> = {
  type: 'yardZone',
  version: 1,
  paramsSchema: YardZoneParams as z.ZodType<YardZoneParams, unknown>,
  migrations: [],
  defaults: () =>
    YardZoneParams.parse({
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 3048, y: 0 },
          { x: 3048, y: 3048 },
          { x: 0, y: 3048 },
        ],
      },
    }),
  generate: generateYardZone,
  footprint: (p) => p.outline,
};
