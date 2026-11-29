import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { yardZoneDefinition } from './generate';

const FT = 304.8;
const CUYD = 764_554_857.984;
const SQFT = 92_903.04;
const sq = (w: number, h: number) => ({
  outer: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ],
});
const make = (params: Record<string, unknown>) => {
  const p = project([yardZoneDefinition as never]);
  const id = p.addAssembly('yardZone', params);
  const r = p.resolve();
  const roles = r.parts.map((x) => x.id.slice(id.length + 1));
  return {
    p,
    id,
    r,
    roles,
    count: (pre: string) => roles.filter((k) => k.startsWith(pre)).length,
    find: (k: string) => r.parts.find((x) => x.id === `${id}#${k}`)!,
  };
};
const vol = (x: { dims: unknown }) => (x.dims as { volume: { mm3: number } }).volume.mm3;

describe('yard zone', () => {
  it('golden: a 200 sq ft mulch bed at 3" is 1.85 cu yd, with fabric under it', () => {
    const z = make({ outline: sq(20 * FT, 10 * FT), kind: 'mulch' });
    expect(z.r.diagnostics).toEqual([]);
    expect(vol(z.find('surface')) / CUYD).toBeCloseTo(1.85, 2);
    expect(z.find('underlay').dims).toMatchObject({ kind: 'coverage', area: 200 * SQFT });
    expect(z.find('surface').catalogItemId).toBe('landscape.mulch.hardwood');
  });

  it('sod and seed are measured by area, gravel and beds by volume', () => {
    expect(
      make({ outline: sq(10 * FT, 10 * FT), kind: 'lawnSod' }).find('surface').dims,
    ).toMatchObject({ kind: 'coverage', area: 100 * SQFT });
    expect(
      make({ outline: sq(10 * FT, 10 * FT), kind: 'lawnSeed' }).find('surface').catalogItemId,
    ).toBe('landscape.seed.fescue-blend');
    const gravel = make({ outline: sq(10 * FT, 10 * FT), kind: 'gravel', depth: 100 });
    expect(vol(gravel.find('surface'))).toBeCloseTo((10 * FT) ** 2 * 100, 0);
    expect(vol(make({ outline: sq(10 * FT, 10 * FT), kind: 'bed' }).find('surface'))).toBeCloseTo(
      (10 * FT) ** 2 * 6 * 25.4,
      0,
    );
  });

  it('soil amendment goes under the surface; the fabric can be left out', () => {
    const z = make({
      outline: sq(3000, 3000),
      kind: 'bed',
      soilAmendment: { item: 'landscape.compost', depth: 50 },
      underlay: null,
    });
    expect(vol(z.find('amendment'))).toBeCloseTo(3000 * 3000 * 50, 0);
    expect(z.roles).not.toContain('underlay');
  });

  it('edging runs round the outline in stock lengths, with stakes', () => {
    const z = make({ outline: sq(20 * FT, 10 * FT), edging: {} });
    expect(z.count('edging/')).toBe(10); // 8 ft pieces: three along each 20 ft side, two along each 10 ft side
    expect(z.count('stakes/')).toBeGreaterThanOrEqual(8);
  });

  it('plants go on a grid inside the zone, triangular rows are staggered', () => {
    const grid = make({
      outline: sq(3000, 3000),
      plants: [{ item: 'landscape.plant.shrub-3gal', spacing: 1000, pattern: 'grid' }],
    });
    expect(grid.count('plants/0/')).toBeGreaterThanOrEqual(4);
    const tri = make({
      outline: sq(3000, 3000),
      plants: [{ item: 'landscape.plant.shrub-3gal', spacing: 1000, pattern: 'triangular' }],
    });
    const xs0 = tri.roles
      .filter((k) => k.endsWith('.0'))
      .map((k) => Math.round(tri.find(k).worldTransform[12]!));
    const xs1 = tri.roles
      .filter((k) => k.endsWith('.1'))
      .map((k) => Math.round(tri.find(k).worldTransform[12]!));
    expect(Math.min(...xs1) - Math.min(...xs0)).toBe(500);
  });

  it('keys stay put when the zone grows', () => {
    const a = make({
      outline: sq(3000, 3000),
      plants: [{ item: 'landscape.plant.shrub-3gal', spacing: 1000 }],
    });
    const b = make({
      outline: sq(5000, 3000),
      plants: [{ item: 'landscape.plant.shrub-3gal', spacing: 1000 }],
    });
    for (const k of a.roles.filter((r) => r.startsWith('plants/'))) expect(b.roles).toContain(k);
  });

  it('is deterministic', () => {
    const z = make({
      outline: sq(3000, 3000),
      edging: {},
      plants: [{ item: 'landscape.plant.shrub-3gal', spacing: 700 }],
    });
    expect(JSON.stringify(z.p.resolve().parts)).toBe(JSON.stringify(z.r.parts));
  });
});
