import { createDefaultRegistry, grow, poolRing, PoolParams } from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';

const FT = 304.8;

/**
 * A paver patio all round a pool: its outline is the pool's coping edge grown by `reach` with the pool left out as a hole,
 * in the pool's own frame, and it is placed where the pool is, so the two always line up. Returns `null` if the assembly is not a pool.
 */
export function patioAroundPool(
  doc: ProjectDocument,
  pool: Assembly,
  newId: () => string,
  reach = 10 * FT,
): Assembly | null {
  if (pool.type !== 'pool') return null;
  const params = PoolParams.parse(pool.params);
  const ring = poolRing(params);
  const copingEdge = grow(ring, params.coping?.width ?? 0);
  const outer = grow(ring, (params.coping?.width ?? 0) + reach);
  const def = createDefaultRegistry().get('patio');
  const base = def
    ? (def.defaults({ settings: doc.settings, catalog: { get: () => undefined } }) as Record<
        string,
        unknown
      >)
    : {};
  const n = Object.values(doc.assemblies).filter((a) => a.type === 'patio').length;
  return {
    id: newId(),
    type: 'patio',
    name: `Pool patio ${n + 1}`,
    typeVersion: def?.version ?? 1,
    phaseCreatedId: pool.phaseCreatedId,
    host: pool.host,
    placement: pool.placement,
    params: {
      ...base,
      // the hole is the pool and its coping, wound the other way round
      outline: { outer, holes: [[...copingEdge].reverse()] },
    },
    relations: [],
    overrides: {},
  } as Assembly;
}
