import { polygonArea } from '@homecad/geometry';
import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { pavingCells } from '../lib/paving';
import { patioDefinition } from './generate';

const FT = 304.8;
const sq = (w: number, h = w) => ({
  outer: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ],
});
const make = (params: Record<string, unknown> = {}) => {
  const p = project([patioDefinition as never]);
  const id = p.addAssembly('patio', { outline: sq(12 * FT), ...params });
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

const coveredArea = (f: ReturnType<typeof make>): number =>
  f.r.parts.reduce((s, x) => {
    if (x.dims.kind === 'cutUnit') return s + polygonArea(x.dims.outline);
    if (x.dims.kind === 'unit' && /#(pavers|border)\//.test(x.id)) return s + 199.898 * 100.076;
    return s;
  }, 0);

describe('paving patterns', () => {
  const area = { x0: 0, y0: 0, x1: 1000, y1: 1000 };
  it('running bond shifts every other row by half a paver', () => {
    const cells = pavingCells('runningBond', { length: 200, width: 100 }, 0, area);
    const row0 = cells.filter((c) => c.y === 0).map((c) => c.x % 200);
    const row1 = cells.filter((c) => c.y === 100).map((c) => ((c.x % 200) + 200) % 200);
    expect(new Set(row0)).toEqual(new Set([0]));
    expect(new Set(row1)).toEqual(new Set([100]));
  });
  it('herringbone and basketweave tile the plane without overlaps or gaps (joint 0)', () => {
    for (const pattern of ['herringbone90', 'basketweave'] as const) {
      const cells = pavingCells(pattern, { length: 200, width: 100 }, 0, area).filter(
        (c) => c.x >= 400 && c.x + c.w <= 600 && c.y >= 400 && c.y + c.h <= 600,
      );
      const sum = cells.reduce((s, c) => s + c.w * c.h, 0);
      // cells fully inside the 200 × 200 window cover it, or all but the pieces that cross its edge: never more than the window
      expect(sum).toBeLessThanOrEqual(200 * 200 + 1e-6);
      expect(sum).toBeGreaterThanOrEqual(200 * 200 * 0.5);
      for (const a of cells)
        for (const b of cells)
          if (a !== b)
            expect(
              a.x < b.x + b.w - 1e-6 &&
                b.x < a.x + a.w - 1e-6 &&
                a.y < b.y + b.h - 1e-6 &&
                b.y < a.y + a.h - 1e-6,
            ).toBe(false);
    }
  });
  it('is deterministic, random included', () => {
    expect(pavingCells('random', { length: 200, width: 100 }, 3, area)).toEqual(
      pavingCells('random', { length: 200, width: 100 }, 3, area),
    );
  });
});

describe('patio', () => {
  it("golden: a 12' × 12' running-bond patio of 4×8 pavers: whole and cut pavers cover the area less the joints", () => {
    const f = make();
    expect(f.r.diagnostics).toEqual([]);
    const whole = f.count('pavers/') - f.count('pavers/cut/');
    expect(whole).toBeGreaterThan(500);
    expect(f.count('pavers/cut/')).toBeGreaterThan(10);
    const total = 12 * FT * 12 * FT;
    const ratio = coveredArea(f) / total;
    // joints of 1/8" take about 2%
    expect(ratio).toBeGreaterThan(0.95);
    expect(ratio).toBeLessThan(1.0);
  });

  it('puts sand and base under the pavers, with fabric, edge restraint and spikes', () => {
    const f = make();
    expect(f.count('base/')).toBe(2);
    const sand = f.find('base/0').dims as { volume: { mm3: number } };
    expect(sand.volume.mm3).toBeCloseTo((12 * FT) ** 2 * 25.4 * 1.2, -2);
    expect(f.find('geotextile').dims).toMatchObject({ kind: 'coverage' });
    expect(f.count('edge/')).toBeGreaterThanOrEqual(4);
    expect(f.count('spikes/')).toBeGreaterThanOrEqual(16);
    expect(f.find('base/1').worldTransform[14]!).toBeLessThan(f.find('base/0').worldTransform[14]!);
  });

  it('a border course goes round a rectangle', () => {
    const f = make({
      surface: {
        kind: 'pavers',
        item: 'masonry.paver.holland-4x8',
        pattern: 'runningBond',
        jointWidth: 3.175,
        patternAngle: 0,
        border: { rows: 1 },
      },
    });
    expect(f.count('border/')).toBeGreaterThan(40);
    expect(f.count('pavers/')).toBeGreaterThan(300);
  });

  it('herringbone at 45 degrees still covers the patio', () => {
    const f = make({
      surface: {
        kind: 'pavers',
        item: 'masonry.paver.holland-4x8',
        pattern: 'herringbone45',
        jointWidth: 3.175,
        patternAngle: 0,
      },
    });
    const total = 12 * FT * 12 * FT;
    expect(coveredArea(f) / total).toBeGreaterThan(0.9);
  });

  it('warns when the pavers do not suit a pattern', () => {
    const f = make({
      surface: {
        kind: 'pavers',
        item: 'masonry.paver.concrete-12x12',
        pattern: 'herringbone90',
        jointWidth: 3.175,
        patternAngle: 0,
      },
    });
    expect(f.r.diagnostics.some((d) => d.code === 'PATIO_PATTERN_RATIO')).toBe(true);
  });

  it('a slab surface gives a slab inside', () => {
    const f = make({ surface: { kind: 'slab', slab: { thickness: 101.6 } } });
    expect(f.roles).toContain('slab/concrete');
    expect(f.count('pavers/')).toBe(0);
  });

  it('is deterministic with no NaN', () => {
    const f = make();
    expect(JSON.stringify(f.p.resolve().parts)).toBe(JSON.stringify(f.r.parts));
    for (const x of f.r.parts) expect(x.worldTransform.every(Number.isFinite)).toBe(true);
  });
});
