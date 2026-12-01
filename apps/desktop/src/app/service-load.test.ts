import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Assembly,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { serviceLoad, utilityProblems } from './utilities';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });
const FT = 304.8;
const base = createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' });
const asm = (type: string, params: Record<string, unknown>, name = type): Assembly =>
  ({
    id: ids(),
    type,
    name,
    typeVersion: 1,
    phaseCreatedId: base.phases[0]!.id,
    host: { kind: 'site' },
    placement: TRANSFORM_IDENTITY,
    params,
    relations: [],
    overrides: {},
  }) as Assembly;
const house = (fixtures: string[], sqft = 2000) => {
  const side = Math.sqrt(sqft) * FT;
  const list = [
    asm('floor', {
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: side, y: 0 },
          { x: side, y: side },
          { x: 0, y: side },
        ],
      },
    }),
    asm('fixture', { kind: 'panel' }, 'Main panel'),
    ...fixtures.map((k) => asm('fixture', { kind: k })),
  ];
  return { ...base, assemblies: Object.fromEntries(list.map((a) => [a.id, a])) };
};

describe('service load (NEC 220.82 optional method)', () => {
  it('a 2,000 sq ft house with a range, dryer and AC: general 10.5 kVA, appliances 17 kVA, a 100 A-ish remainder', () => {
    const l = serviceLoad(house(['electricRange', 'dryerElectric', 'condenser']))!;
    expect(l.sqft).toBeCloseTo(2000, 0);
    expect(l.generalVA).toBeCloseTo(2000 * 3 + 4500, 0);
    expect(l.applianceVA).toBe(12000 + 5000);
    // 10 kVA in full, the rest (10.5 + 17 − 10 = 17.5 kVA) at 40 %, plus the 4 kVA of cooling
    expect(l.totalVA).toBeCloseTo(10_000 + 0.4 * 17_500 + 4000, 0);
    expect(l.amps).toBeCloseTo(l.totalVA / 240, 3);
  });
  it('reports the load as information, and warns when it passes the service', () => {
    const ok = utilityProblems(house(['electricRange', 'dryerElectric'])).find((p) =>
      p.code.startsWith('SERVICE'),
    );
    expect(ok?.code).toBe('SERVICE_LOAD');
    const big = utilityProblems(house(Array(12).fill('electricRange'), 6000)).find((p) =>
      p.code.startsWith('SERVICE'),
    );
    expect(big?.code).toBe('SERVICE_OVERLOADED');
  });
  it('has nothing to say without floors or loads', () => {
    expect(serviceLoad({ ...base, assemblies: {} })).toBeNull();
  });
});
