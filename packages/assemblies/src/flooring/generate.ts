import { TRANSFORM_IDENTITY, type Diagnostic } from '@homecad/core';
import { z } from 'zod';
import { findSurfaces, surfaceDependencies } from '../lib/surfaces';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

/**
 * Floating or glued floor covering on floor surfaces: the product (bought by the box or roll from its yield), an underlayment, and
 * transition strips at doorways. The floor's own waste factor takes care of cuts at the walls.
 */
export const FlooringParams = z.object({
  surfaces: z.array(z.string()).default([]),
  product: z.string().default('flooring.lvp.generic'),
  underlayment: z.string().nullable().default('flooring.underlayment.foam-3mm'),
  /** Transition strips at doorways: one length each. */
  transitions: z
    .object({
      item: z.string().default('flooring.transition.reducer'),
      lengths: z.array(z.number().positive()).default([]),
      width: z.number().positive().default(50.8),
    })
    .default({ item: 'flooring.transition.reducer', lengths: [], width: 50.8 }),
  color: z.string().optional(),
  colorName: z.string().optional(),
});
export type FlooringParams = z.infer<typeof FlooringParams>;

/** Role keys: `floor`, `underlayment`, `transition/<i>` (all coverage). */
export function generateFlooring(p: FlooringParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const { found, missing } = findSurfaces(p.surfaces, ctx);
  for (const m of missing)
    diagnostics.push({
      severity: 'warning',
      code: 'FINISH_SURFACE_MISSING',
      message: `The surface “${m}” is gone: it is not floored`,
    });
  const notFloor = found.filter((f) => f.surface.kind !== 'floor');
  if (notFloor.length > 0)
    diagnostics.push({
      severity: 'warning',
      code: 'FLOORING_NOT_A_FLOOR',
      message: `${notFloor.length} of the surfaces is not a floor (flooring goes on floor tops)`,
    });
  const area = found.reduce((s, f) => s + f.area, 0);
  if (area <= 0) return { parts, diagnostics };
  const cover = (
    key: string,
    item: string,
    a: number,
    extra: Partial<GeneratedPart> = {},
  ): void => {
    parts.push({
      roleKey: key,
      catalogItemId: item,
      transform: TRANSFORM_IDENTITY,
      dims: { kind: 'coverage', area: a },
      layer: 'finish',
      ...extra,
    });
  };
  cover(
    'floor',
    p.product,
    area,
    p.color
      ? {
          finish: [
            {
              catalogItemId: p.product,
              color: p.color,
              ...(p.colorName ? { colorName: p.colorName } : {}),
            },
          ],
        }
      : {},
  );
  if (p.underlayment) cover('underlayment', p.underlayment, area);
  p.transitions.lengths.forEach((len, i) =>
    cover(`transition/${i}`, p.transitions.item, len * p.transitions.width),
  );
  return { parts, diagnostics };
}

export const flooringDefinition: AssemblyDefinition<FlooringParams> = {
  type: 'flooring',
  version: 1,
  paramsSchema: FlooringParams as z.ZodType<FlooringParams, unknown>,
  migrations: [],
  defaults: () => FlooringParams.parse({}),
  dependencies: surfaceDependencies,
  generate: generateFlooring,
};
