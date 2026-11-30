import { PoolParams } from '@homecad/assemblies';
import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Assembly,
} from '@homecad/core';
import { polygonArea } from '@homecad/geometry';
import { describe, expect, it } from 'vitest';
import { patioAroundPool } from './pool-patio';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });
const doc = createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' });
const pool = (params: Record<string, unknown> = {}): Assembly =>
  ({
    id: ids(),
    type: 'pool',
    typeVersion: 1,
    phaseCreatedId: doc.phases[0]!.id,
    host: { kind: 'site' },
    placement: { position: { x: 5000, y: 2000, z: 0 }, rotation: TRANSFORM_IDENTITY.rotation },
    params: PoolParams.parse(params),
    relations: [],
    overrides: {},
  }) as Assembly;

describe('patioAroundPool', () => {
  it('is a patio with the pool left out, at the pool’s own place', () => {
    const p = pool({ shape: { kind: 'rectangle', length: 6000, width: 3000, cornerRadius: 0 } });
    const patio = patioAroundPool(doc, p, ids, 3000)!;
    expect(patio.type).toBe('patio');
    expect(patio.placement).toEqual(p.placement);
    const o = (
      patio.params as {
        outline: { outer: { x: number; y: number }[]; holes: { x: number; y: number }[][] };
      }
    ).outline;
    // the outer edge is the pool plus the 12" coping plus 3 m; the hole is the pool plus its coping
    const outer = polygonArea({ outer: o.outer });
    expect(outer).toBeCloseTo((6000 + 2 * (304.8 + 3000)) * (3000 + 2 * (304.8 + 3000)), -4);
    expect(polygonArea({ outer: o.holes[0]! })).toBeCloseTo((6000 + 609.6) * (3000 + 609.6), -4);
  });
  it('says no to anything that is not a pool', () => {
    const p = { ...pool(), type: 'deck' } as Assembly;
    expect(patioAroundPool(doc, p, ids)).toBeNull();
  });
});
