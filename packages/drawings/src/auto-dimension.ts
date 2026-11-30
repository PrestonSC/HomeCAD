import { worldTransformOf } from '@homecad/assemblies';
import {
  transformPoint,
  type Annotation,
  type Assembly,
  type ProjectDocument,
} from '@homecad/core';

/** Marks dimensions made by `autoDimensionPlan`, so running it again can replace them. */
export const AUTO_DIMENSION = 'auto-plan';

interface Wall {
  readonly a: Assembly;
  readonly start: { x: number; y: number };
  readonly end: { x: number; y: number };
}

/** The walls on a level, with their world ends. */
function wallsOn(doc: ProjectDocument, levelId: string): Wall[] {
  const out: Wall[] = [];
  for (const a of Object.values(doc.assemblies)) {
    if (a.type !== 'wall' || a.host.kind !== 'level' || a.host.levelId !== levelId) continue;
    const length = (a.params as { length?: number }).length ?? 0;
    const t = worldTransformOf(doc, a);
    out.push({
      a,
      start: transformPoint(t, { x: 0, y: 0, z: 0 }),
      end: transformPoint(t, { x: length, y: 0, z: 0 }),
    });
  }
  return out;
}

/**
 * Dimensions for a level's plan, made of references (not numbers) so they follow the walls when those are edited:
 * the overall width and depth, and along each wall a chain from its start through every opening to its end.
 * `newId` supplies ids; the caller dispatches `annotation.create` for each.
 */
export function autoDimensionPlan(
  doc: ProjectDocument,
  levelId: string,
  newId: () => string,
): Annotation[] {
  const walls = wallsOn(doc, levelId);
  if (walls.length === 0) return [];
  const phaseCreatedId = doc.settings.currentPhaseId;
  const out: Annotation[] = [];
  const dim = (
    refs: Annotation['refs'],
    style: 'linear' | 'aligned',
    offset: number,
    name: string,
  ): Annotation => ({
    id: newId(),
    kind: 'dimension',
    name,
    style,
    refs,
    offset,
    levelId,
    viewId: null,
    template: AUTO_DIMENSION,
    phaseCreatedId,
  });

  // the walls that own the extreme ends
  type End = { wall: Wall; feature: 'start' | 'end'; x: number; y: number };
  const ends: End[] = walls.flatMap((w) => [
    { wall: w, feature: 'start' as const, x: w.start.x, y: w.start.y },
    { wall: w, feature: 'end' as const, x: w.end.x, y: w.end.y },
  ]);
  const pick = (cmp: (a: End, b: End) => number): End =>
    ends.reduce((m, e) => (cmp(e, m) < 0 ? e : m));
  const minX = pick((a, b) => a.x - b.x);
  const maxX = pick((a, b) => b.x - a.x);
  const minY = pick((a, b) => a.y - b.y);
  const maxY = pick((a, b) => b.y - a.y);
  const ref = (e: End) => ({ entityId: e.wall.a.id, feature: e.feature });
  if (maxX.x - minX.x > 1) out.push(dim([ref(minX), ref(maxX)], 'linear', -1500, 'Overall width'));
  if (maxY.y - minY.y > 1) out.push(dim([ref(minY), ref(maxY)], 'linear', 1500, 'Overall depth'));

  // along each wall: start, each opening's centre in order, end
  for (const w of walls) {
    const openings = Object.values(doc.assemblies)
      .filter(
        (o) => o.type === 'opening' && o.host.kind === 'assembly' && o.host.assemblyId === w.a.id,
      )
      .sort(
        (a, b) =>
          ((a.params as { offset?: number }).offset ?? 0) -
          ((b.params as { offset?: number }).offset ?? 0),
      );
    if (openings.length === 0) continue;
    const chain = [
      { entityId: w.a.id, feature: 'start' as const },
      ...openings.map((o) => ({ entityId: o.id, feature: 'center' as const })),
      { entityId: w.a.id, feature: 'end' as const },
    ];
    for (let i = 0; i + 1 < chain.length; i++)
      out.push(dim([chain[i]!, chain[i + 1]!], 'aligned', -600, `${w.a.name ?? 'Wall'} ${i + 1}`));
  }
  return out;
}
