import { PoolParams } from '@homecad/assemblies';
import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Assembly,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { retainingAroundPool } from './pool-retaining';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });
const doc = createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' });
const pool: Assembly = {
  id: ids(),
  type: 'pool',
  typeVersion: 1,
  phaseCreatedId: doc.phases[0]!.id,
  host: { kind: 'site' },
  placement: { position: { x: 0, y: 0, z: 0 }, rotation: TRANSFORM_IDENTITY.rotation },
  params: PoolParams.parse({
    shape: { kind: 'rectangle', length: 6000, width: 3000, cornerRadius: 0 },
  }),
  relations: [],
  overrides: {},
} as Assembly;

describe('retainingAroundPool', () => {
  it('needs nothing on flat ground', () => {
    expect(retainingAroundPool(doc, pool, { elevationAt: () => 0 }, ids)).toEqual([]);
  });

  it('is not for anything but a pool', () => {
    expect(
      retainingAroundPool(
        doc,
        { ...pool, type: 'patio' } as Assembly,
        { elevationAt: () => 1000 },
        ids,
      ),
    ).toEqual([]);
  });

  it('holds back the sides the ground rises on, not the one it falls away from, with its foot at the pool’s level', () => {
    // the ground climbs 1 m for every 10 m going north (+y), around the pool's height at its middle
    const rising = { elevationAt: (_x: number, y: number) => (y - 1500) * 0.1 + 0 };
    const walls = retainingAroundPool(doc, pool, rising, ids);
    const names = walls.map((w) => w.name).join(' ');
    expect(names).toContain('north');
    expect(names).not.toContain('south');
    const wall = walls.find((w) => (w.name ?? '').includes('north'))!;
    expect(wall.type).toBe('retainingWall');
    expect(wall.params['followGround']).toBe(false);
    // the earth is on the wall's +y side, which is north: so it runs west to east
    const path = wall.params['path'] as Array<{ x: number; y: number }>;
    expect(path[1]!.x).toBeGreaterThan(path[0]!.x);
    expect(path[0]!.y).toBeGreaterThan(1500 + 304.8);
    // it is as high as the bank behind it
    expect(wall.params['height'] as number).toBeGreaterThan(400);
    expect(wall.placement.position.z).toBeCloseTo(0, 3);
  });
});
