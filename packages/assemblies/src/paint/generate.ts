import { TRANSFORM_IDENTITY, type Diagnostic } from '@homecad/core';
import { z } from 'zod';
import { findSurfaces, surfaceDependencies } from '../lib/surfaces';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

/**
 * Paint or stain on a list of surfaces (`assemblyId#surfaceId`, see `GeneratedSurface`): the area of the faces, openings taken out,
 * times the coats, bought as gallons by the catalog item's yield. An optional primer goes on first.
 */
export const PaintParams = z.object({
  surfaces: z.array(z.string()).default([]),
  product: z
    .object({
      item: z.string().default('paint.interior.eggshell'),
      coats: z.number().int().min(1).max(6).default(2),
    })
    .default({ item: 'paint.interior.eggshell', coats: 2 }),
  primer: z
    .object({
      item: z.string().default('paint.primer.interior'),
      coats: z.number().int().min(1).max(3).default(1),
    })
    .nullable()
    .default(null),
  /** For the picture: a CSS colour. */
  color: z.string().optional(),
  /** What the paint store calls it: "Sherwin-Williams SW 7005 Pure White". */
  colorName: z.string().optional(),
});
export type PaintParams = z.infer<typeof PaintParams>;

/** The jobsite supplies painting uses, and how many square metres of surface one of each covers (rule-of-thumb figures). */
export const SUPPLIES: ReadonlyArray<readonly [string, number]> = [
  ['paint.supply.painters-tape-1_88x60', 40],
  ['paint.supply.drop-cloth-canvas-9x12', 50],
  ['paint.supply.plastic-sheeting-10x100', 400],
  ['paint.supply.sandpaper-assorted', 80],
  ['paint.supply.sanding-sponge-3', 150],
  ['paint.supply.roller-cover-9in-pack', 60],
  ['paint.supply.roller-frame-tray', 150],
  ['paint.supply.brush-angled-2_5', 150],
];

/** Role keys: `primer`, `paint` (both coverage). */
export function generatePaint(p: PaintParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const { found, missing } = findSurfaces(p.surfaces, ctx);
  for (const m of missing)
    diagnostics.push({
      severity: 'warning',
      code: 'FINISH_SURFACE_MISSING',
      message: `The surface “${m}” is gone (the wall or floor it was on was deleted or changed): it is not painted`,
    });
  const area = found.reduce((s, f) => s + f.area, 0);
  if (area <= 0) return { parts, diagnostics };
  // the catalog item multiplies by its default number of coats when it is priced, so ask for the difference
  const coverage = (item: string, coats: number): number =>
    area * (coats / (ctx.catalog.get(item)?.coverage?.coatsDefault ?? 1));
  if (p.primer)
    parts.push({
      roleKey: 'primer',
      catalogItemId: p.primer.item,
      transform: TRANSFORM_IDENTITY,
      dims: { kind: 'coverage', area: coverage(p.primer.item, p.primer.coats) },
      layer: 'finish',
    });
  // what it takes to put the paint on: tape, cloths, sanding, brushes and rollers, in proportion to the area (so many square metres each)
  const m2 = area / 1_000_000;
  const supplies = SUPPLIES.flatMap(([item, perM2]) =>
    ctx.catalog.get(item)
      ? [{ catalogItemId: item, pattern: 'count' as const, value: m2 / perM2 }]
      : [],
  );
  parts.push({
    roleKey: 'paint',
    catalogItemId: p.product.item,
    transform: TRANSFORM_IDENTITY,
    dims: { kind: 'coverage', area: coverage(p.product.item, p.product.coats) },
    layer: 'finish',
    ...(supplies.length > 0 ? { fastening: { rules: supplies } as never } : {}),
    ...(p.color
      ? {
          finish: [
            {
              catalogItemId: p.product.item,
              coats: p.product.coats,
              color: p.color,
              ...(p.colorName ? { colorName: p.colorName } : {}),
            },
          ],
        }
      : {}),
  });
  return { parts, diagnostics };
}

export const paintDefinition: AssemblyDefinition<PaintParams> = {
  type: 'paint',
  version: 1,
  paramsSchema: PaintParams as z.ZodType<PaintParams, unknown>,
  migrations: [],
  defaults: () => PaintParams.parse({}),
  dependencies: surfaceDependencies,
  generate: generatePaint,
};
