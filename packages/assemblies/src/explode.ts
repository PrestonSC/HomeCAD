import { composeTransforms, type Command, type Part, type ProjectDocument } from '@homecad/core';
import type { AssemblyOutput } from './engine';
import { worldTransformOf } from './engine';

/**
 * The `assembly.explode` command for an assembly (ADR-0004 §6): every generated part becomes an explicit part, with its
 * overrides already applied, placed where it stands in the world. `newId` supplies the ids (generated parts are named
 * `<assembly>#<role>`, which is not a valid id for a stored part).
 */
export function explodeCommand(
  doc: ProjectDocument,
  assemblyId: string,
  output: Pick<AssemblyOutput, 'parts' | 'world'>,
  newId: () => string,
): Command {
  const a = doc.assemblies[assemblyId];
  if (!a) throw new Error(`Assembly ${assemblyId} does not exist`);
  const parts: Part[] = output.parts.map((p) => ({
    id: newId(),
    ...(a.name ? { name: `${a.name} ${p.roleKey}` } : {}),
    phaseCreatedId: p.phaseCreatedId ?? a.phaseCreatedId,
    phaseDemolishedId: p.phaseDemolishedId ?? a.phaseDemolishedId ?? null,
    ...(a.optionId ? { optionId: a.optionId } : {}),
    ...(a.layerId ? { layerId: a.layerId } : {}),
    catalogItemId: p.catalogItemId,
    ...(p.variantId !== undefined ? { variantId: p.variantId } : {}),
    hostRef: a.host,
    transform: composeTransforms(output.world, p.transform),
    dims: p.dims,
    ops: [...(p.ops ?? [])],
    ...(p.finish ? { finish: [...p.finish] } : {}),
    ...(p.fastening ? { fastening: p.fastening } : {}),
  })) as Part[];
  const world = worldTransformOf(doc, a);
  const owned = Object.values(doc.parts)
    .filter((p) => p.ownerAssemblyId === assemblyId)
    .map((p) => ({ id: p.id, transform: composeTransforms(world, p.transform) }));
  return { type: 'assembly.explode', payload: { id: assemblyId, parts, owned } };
}
