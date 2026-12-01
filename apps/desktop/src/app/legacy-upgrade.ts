import { hasModel } from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';
import type { CatalogResolver } from '@homecad/catalog';

/**
 * Furniture and appliances placed by hand before they were drawn from models are parts of a catalog item that is now counted but not drawn:
 * they would be in the Material List and invisible. This turns each into a `furnishing` assembly of the same item, in the same place, so
 * old projects keep their furniture. Returns the document (the same one when nothing needed doing) and how many were changed.
 */
export function upgradeLegacyParts(
  doc: ProjectDocument,
  resolver: Pick<CatalogResolver, 'get'>,
  newId: () => string,
): { doc: ProjectDocument; changed: number } {
  const parts = { ...doc.parts };
  const assemblies = { ...doc.assemblies };
  let changed = 0;
  for (const [id, part] of Object.entries(doc.parts)) {
    if (part.dims.kind !== 'unit') continue;
    const item = resolver.get(part.catalogItemId);
    if (!item?.unit?.model || !hasModel(item.unit.model) || !item.tags?.includes('nodraw'))
      continue;
    const a = {
      id: newId(),
      type: 'furnishing',
      name: item.name,
      typeVersion: 1,
      phaseCreatedId: part.phaseCreatedId,
      ...(part.phaseDemolishedId !== undefined
        ? { phaseDemolishedId: part.phaseDemolishedId }
        : {}),
      host: { kind: 'site' },
      placement: part.transform,
      params: { item: item.id },
      relations: [],
      overrides: {},
    } as unknown as Assembly;
    assemblies[a.id] = a;
    delete parts[id];
    changed++;
  }
  return changed === 0 ? { doc, changed } : { doc: { ...doc, parts, assemblies }, changed };
}
