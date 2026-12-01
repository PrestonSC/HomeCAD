import { TRANSFORM_IDENTITY, type Diagnostic } from '@homecad/core';
import { z } from 'zod';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';
import { buildModel, hasModel } from './models';
import { paletteFrom } from './kit';

/**
 * A piece of furniture, an appliance or a cabinet drawn in detail. The product is a catalog item (`item`) that is counted in the Material List;
 * the model is built from flat pieces that are never counted. Frame: the middle of its footprint on the floor, the front along +y.
 * Role keys: `item` (the counted product) and `display/<piece>-<n>`.
 */
export const FurnishingParams = z.object({
  item: z.string().default('furniture.bed-queen'),
  /** Draw it with another model than the item's own, or with options (`chest:cols=3,rows=2`). */
  model: z.string().nullable().default(null),
  /** Size; blank takes the item's own. */
  width: z.number().positive().nullable().default(null),
  depth: z.number().positive().nullable().default(null),
  height: z.number().positive().nullable().default(null),
  /** The product's main colour; blank takes the item's own. */
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .default(null),
  /** Which side doors hinge, for a single door. */
  hinge: z.enum(['left', 'right']).default('right'),
});
export type FurnishingParams = z.infer<typeof FurnishingParams>;

export function generateFurnishing(p: FurnishingParams, ctx: GenContext): GenResult {
  const diagnostics: Diagnostic[] = [];
  const item = ctx.catalog.get(p.item);
  const size0 = item?.unit?.size;
  if (!item || !size0) {
    diagnostics.push({
      severity: 'error',
      code: 'FURNISHING_NO_ITEM',
      message: `“${p.item}” is not a unit in the catalog`,
    });
    return { parts: [], diagnostics };
  }
  const size = { w: p.width ?? size0.x, d: p.depth ?? size0.y, h: p.height ?? size0.z };
  const spec = p.model ?? item.unit?.model;
  const palette = paletteFrom(
    p.color ?? item.appearance?.color ?? '#a67c52',
    (item.appearance?.metalness ?? 0) > 0.5,
  );
  const parts: GeneratedPart[] = [
    {
      roleKey: 'item',
      catalogItemId: item.id,
      transform: TRANSFORM_IDENTITY,
      dims: { kind: 'unit' as const },
      layer: 'furnishing',
    },
  ];
  if (spec && hasModel(spec)) parts.push(...buildModel(spec, size, palette, { hinge: p.hinge }));
  else if (spec)
    diagnostics.push({
      severity: 'warning',
      code: 'FURNISHING_NO_MODEL',
      message: `There is no model “${spec}”: it is drawn as a block`,
    });
  return { parts, diagnostics };
}

export const furnishingDefinition: AssemblyDefinition<FurnishingParams> = {
  type: 'furnishing',
  version: 1,
  paramsSchema: FurnishingParams as z.ZodType<FurnishingParams, unknown>,
  migrations: [],
  defaults: () => FurnishingParams.parse({}),
  generate: generateFurnishing,
  footprint: (p) => {
    const w = p.width ?? 900;
    const d = p.depth ?? 600;
    return {
      outer: [
        { x: -w / 2, y: -d / 2 },
        { x: w / 2, y: -d / 2 },
        { x: w / 2, y: d / 2 },
        { x: -w / 2, y: d / 2 },
      ],
    };
  },
};
