import { createDefaultRegistry, type ResolvedSurface } from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';

export type FinishKind = 'paint' | 'flooring' | 'tile' | 'veneer' | 'trimRun' | 'crown';

export const FINISH_LABELS: Readonly<Record<FinishKind, string>> = {
  paint: 'Paint',
  flooring: 'Flooring',
  tile: 'Tile',
  veneer: 'Brick or stone veneer',
  trimRun: 'Baseboard',
  crown: 'Crown molding',
};

/** What can go on a kind of surface. */
export function finishesFor(surface: Pick<ResolvedSurface, 'kind'>): readonly FinishKind[] {
  switch (surface.kind) {
    case 'wall':
      return ['paint', 'tile', 'veneer', 'trimRun', 'crown'];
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
  // crown molding is a run of trim hung from the top of the wall
  const type = kind === 'crown' ? 'trimRun' : kind;
  const def = registry.get(type);
  const base = def
    ? (def.defaults({ settings: doc.settings, catalog: { get: () => undefined } }) as Record<
        string,
        unknown
      >)
    : {};
  const n = Object.values(doc.assemblies).filter(
    (a) =>
      a.type === type &&
      (kind !== 'crown' && type === 'trimRun'
        ? (a.params as { from?: string }).from !== 'top'
        : kind === 'crown'
          ? (a.params as { from?: string }).from === 'top'
          : true),
  ).length;
  return {
    id: newId(),
    type,
    name: `${FINISH_LABELS[kind]} ${n + 1}`,
    typeVersion: def?.version ?? 1,
    phaseCreatedId: doc.settings.currentPhaseId,
    host: { kind: 'site' },
    placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
    params: {
      ...base,
      ...(kind === 'crown' ? { item: 'trim.crown-3_5', from: 'top' } : {}),
      surfaces: [...surfaceIds],
    },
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
