import { polygonArea } from '@homecad/geometry';
import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { pathDefinition } from './generate';

const FT = 304.8;
const make = (params: Record<string, unknown>) => {
  const p = project([pathDefinition as never]);
  const id = p.addAssembly('path', params);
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

describe('path', () => {
  it("golden: a 3' × 40' walkway of pavers, covered to within the joints, with base along its length", () => {
    const w = make({
      centerline: [
        { x: 0, y: 0 },
        { x: 40 * FT, y: 0 },
      ],
      width: 3 * FT,
    });
    expect(w.r.diagnostics).toEqual([]);
    const covered = w.r.parts.reduce((s, x) => {
      if (x.dims.kind === 'cutUnit') return s + polygonArea(x.dims.outline);
      if (x.dims.kind === 'unit' && x.id.includes('#pavers/')) return s + 199.898 * 100.076;
      return s;
    }, 0);
    const area = 40 * FT * 3 * FT;
    expect(covered / area).toBeGreaterThan(0.95);
    expect(covered / area).toBeLessThan(1);
    expect((w.find('base/1').dims as { volume: { mm3: number } }).volume.mm3).toBeCloseTo(
      area * 101.6 * 1.2,
      -3,
    );
    expect(w.count('edge/')).toBeGreaterThanOrEqual(4);
  });

  it('bends round a corner', () => {
    const w = make({
      centerline: [
        { x: 0, y: 0 },
        { x: 3000, y: 0 },
        { x: 3000, y: 3000 },
      ],
      width: 900,
    });
    expect(w.r.diagnostics).toEqual([]);
    expect(w.count('pavers/')).toBeGreaterThan(100);
  });

  it('a concrete walkway is a slab on the same outline', () => {
    const w = make({
      centerline: [
        { x: 0, y: 0 },
        { x: 6000, y: 0 },
      ],
      width: 1200,
      surface: { kind: 'slab', slab: { thickness: 101.6 } },
    });
    expect(w.roles).toContain('slab/concrete');
  });

  it('refuses a path of no length', () => {
    const w = make({
      centerline: [
        { x: 5, y: 5 },
        { x: 5, y: 5 },
      ],
    });
    expect(w.r.diagnostics.some((d) => d.severity === 'error')).toBe(true);
  });
});
