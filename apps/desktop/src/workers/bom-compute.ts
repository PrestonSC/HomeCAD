import { buildMaterialList, type BuiltList } from '@homecad/bom';
import { resolverForProject } from '@homecad/catalog';
import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { createTerrain } from '@homecad/site';
import type { BomRequest } from './bom-api';

/** The whole takeoff, from a document to a built list. Runs in the BOM worker (and directly in tests). */
export function computeBom({ doc, scope, options }: BomRequest): BuiltList {
  const resolver = resolverForProject(doc);
  const parts = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver, {
    site: createTerrain(doc.site.terrain),
  }).parts;
  return buildMaterialList(doc, parts, resolver, scope, options);
}
