import {
  createDefaultRegistry,
  grow,
  poolRing,
  PoolParams,
  worldTransformOf,
} from '@homecad/assemblies';
import { transformPoint, type Assembly, type ProjectDocument } from '@homecad/core';
import type { TerrainQuery } from '@homecad/site';

const FT = 304.8;
const IN = 25.4;
/** Ground this much above the pool's level, beside it, needs holding back, mm. */
const BANK = 6 * IN;

/**
 * Retaining walls for a pool that is cut into a bank. A pool is flat, so where the ground beside it stands above the coping the
 * earth has to be held back: one wall along each side of the pool where that is so, set `gap` out from the coping and as high as the
 * bank behind it. Each wall's foot is at the pool's level (not the sloping ground) and its retained side faces away from the pool.
 * Returns nothing when the pool is not cut into anything, or when the assembly is not a pool.
 */
export function retainingAroundPool(
  doc: ProjectDocument,
  pool: Assembly,
  terrain: Pick<TerrainQuery, 'elevationAt'>,
  newId: () => string,
  gap = 2 * FT,
): Assembly[] {
  if (pool.type !== 'pool') return [];
  const params = PoolParams.parse(pool.params);
  const ring = poolRing(params);
  const edge = grow(ring, params.coping?.width ?? 0);
  const world = worldTransformOf(doc, pool);
  const ground = (x: number, y: number): number => {
    const w = transformPoint(world, { x, y, z: 0 });
    return terrain.elevationAt(w.x, w.y);
  };
  // the pool sits at the average of the ground under it (as the assembly engine lays it flat)
  const cx = ring.reduce((s, q) => s + q.x, 0) / ring.length;
  const cy = ring.reduce((s, q) => s + q.y, 0) / ring.length;
  const mine = [...ring, { x: cx, y: cy }];
  const level = mine.reduce((s, q) => s + ground(q.x, q.y), 0) / mine.length;

  const xs = edge.map((q) => q.x);
  const ys = edge.map((q) => q.y);
  const x0 = Math.min(...xs) - gap;
  const x1 = Math.max(...xs) + gap;
  const y0 = Math.min(...ys) - gap;
  const y1 = Math.max(...ys) + gap;
  // clockwise round the pool, so the earth is always to the left of the way the wall runs (its +y side)
  const sides: Array<{
    name: string;
    a: [number, number];
    b: [number, number];
    back: [number, number];
  }> = [
    { name: 'south', a: [x1, y0], b: [x0, y0], back: [0, -1] },
    { name: 'west', a: [x0, y0], b: [x0, y1], back: [-1, 0] },
    { name: 'north', a: [x0, y1], b: [x1, y1], back: [0, 1] },
    { name: 'east', a: [x1, y1], b: [x1, y0], back: [1, 0] },
  ];
  const def = createDefaultRegistry().get('retainingWall');
  const base = def
    ? (def.defaults({ settings: doc.settings, catalog: { get: () => undefined } }) as Record<
        string,
        unknown
      >)
    : {};
  const n = Object.values(doc.assemblies).filter((a) => a.type === 'retainingWall').length;
  const out: Assembly[] = [];
  for (const s of sides) {
    // how high the bank is along this side, and a little way behind it
    let top = level;
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const x = s.a[0] + ((s.b[0] - s.a[0]) * i) / steps;
      const y = s.a[1] + ((s.b[1] - s.a[1]) * i) / steps;
      for (const d of [0, 2 * FT, 4 * FT])
        top = Math.max(top, ground(x + s.back[0] * d, y + s.back[1] * d));
    }
    const rise = top - level;
    if (rise < BANK) continue;
    out.push({
      id: newId(),
      type: 'retainingWall',
      name: `Pool retaining wall ${n + out.length + 1} (${s.name})`,
      typeVersion: def?.version ?? 1,
      phaseCreatedId: pool.phaseCreatedId,
      host: pool.host,
      placement: {
        ...pool.placement,
        // the pool is laid flat at `level`; the wall's foot is there too
        position: {
          ...pool.placement.position,
          z: pool.placement.position.z + (level - world.position.z),
        },
      },
      params: {
        ...base,
        path: [
          { x: s.a[0], y: s.a[1] },
          { x: s.b[0], y: s.b[1] },
        ],
        height: Math.ceil((rise + 4 * IN) / (4 * IN)) * 4 * IN,
        followGround: false,
      },
      relations: [],
      overrides: {},
    } as Assembly);
  }
  return out;
}
