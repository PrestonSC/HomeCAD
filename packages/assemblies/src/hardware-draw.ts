import { composeTransforms } from '@homecad/core';
import type { CatalogLookup, GeneratedPart } from './types';
import { paletteFrom } from './furnishing/kit';
import { buildModel, hasModel } from './furnishing/models';

/**
 * Connectors, brackets and the like are placed by the assemblies that need them as plain counted units (a hanger at each joist end). When
 * the catalog item has a model and the tag `autodraw`, the detailed model is drawn at each of them here, in one place, so every assembly
 * that uses a hanger or a post base gets the real shape. The counted unit itself is not drawn (the item is tagged `nodraw`).
 */
export function withHardwareModels(
  parts: readonly GeneratedPart[],
  catalog: CatalogLookup,
  lod: string,
): GeneratedPart[] {
  if (lod === 'massing') return [...parts];
  const out: GeneratedPart[] = [];
  for (const p of parts) {
    out.push(p);
    if (p.dims.kind !== 'unit') continue;
    const item = catalog.get(p.catalogItemId);
    const model = item?.unit?.model;
    if (!item || !model || !item.tags?.includes('autodraw') || !hasModel(model)) continue;
    const size = item.unit!.size;
    const drawn = buildModel(
      model,
      { w: size.x, d: size.y, h: size.z },
      paletteFrom(item.appearance?.color ?? '#b0b4b8', false),
    );
    drawn.forEach((g, i) =>
      out.push({
        ...g,
        // the model's own role keys are `display/<name>-<n>`: keep them under the counted part's key so each is unique and the display prefix stays
        roleKey: `display/${p.roleKey}~${g.roleKey.slice('display/'.length)}.${i}`,
        transform: composeTransforms(p.transform, g.transform),
        ...(p.layer ? { layer: p.layer } : {}),
      }),
    );
  }
  return out;
}
