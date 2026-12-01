import { createDefaultRegistry, type ResolvedSurface } from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';

export type FinishKind = 'paint' | 'flooring' | 'tile' | 'veneer' | 'trimRun';

export const FINISH_LABELS: Readonly<Record<FinishKind, string>> = {
  paint: 'Paint',
  flooring: 'Flooring',
  tile: 'Tile',
  veneer: 'Brick or stone veneer',
  trimRun: 'Baseboard',
};

/** What can go on a kind of surface. */
export function finishesFor(surface: Pick<ResolvedSurface, 'kind'>): readonly FinishKind[] {
  switch (surface.kind) {
    case 'wall':
      return ['paint', 'tile', 'veneer', 'trimRun'];
    case 'floor':
      return ['flooring', 'tile'];
    case 'ceiling':
      return ['paint'];
    default:
      return [];
  }
}

const registry = createDefaultRegistry();

/** A finish assembly on the given surfaces, with the generator's own defaults. */
export function finishAssembly(
  doc: ProjectDocument,
  kind: FinishKind,
  surfaceIds: readonly string[],
  newId: () => string,
): Assembly {
  const def = registry.get(kind);
  const base = def
    ? (def.defaults({ settings: doc.settings, catalog: { get: () => undefined } }) as Record<
        string,
        unknown
      >)
    : {};
  const n = Object.values(doc.assemblies).filter((a) => a.type === kind).length;
  return {
    id: newId(),
    type: kind,
    name: `${FINISH_LABELS[kind]} ${n + 1}`,
    typeVersion: def?.version ?? 1,
    phaseCreatedId: doc.settings.currentPhaseId,
    host: { kind: 'site' },
    placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
    params: { ...base, surfaces: [...surfaceIds] },
    relations: [],
    overrides: {},
  } as Assembly;
}

/** The finish assemblies that point at any of this assembly's surfaces. */
export function finishesOn(doc: ProjectDocument, assemblyId: string): Assembly[] {
  return Object.values(doc.assemblies).filter((a) =>
    ((a.params as { surfaces?: string[] }).surfaces ?? []).some((s) =>
      s.startsWith(`${assemblyId}#`),
    ),
  );
}
