import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { foundationDefinition } from './generate';

const FT = 304.8;
const CUYD = 764_554_857.984;
const rect = (w: number, d: number) => ({
  outer: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: d },
    { x: 0, y: d },
  ],
});
const make = (params: Record<string, unknown> = {}) => {
  const p = project([foundationDefinition as never]);
  const id = p.addAssembly('foundation', { outline: rect(24 * FT, 30 * FT), ...params });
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

describe('foundation', () => {
  it("golden: a 24' × 30' stem wall: 3.56 cu yd of footing, 10.67 of wall, 22 anchor bolts", () => {
    const f = make();
    expect(f.r.diagnostics).toEqual([]);
    const footing = f.r.parts
      .filter((x) => x.id.includes('#footing/'))
      .reduce((s, x) => s + vol(x), 0);
    const wall = f.r.parts.filter((x) => x.id.includes('#wall/')).reduce((s, x) => s + vol(x), 0);
    expect(footing / CUYD).toBeCloseTo(3.56, 2); // 108 ft × 16" × 8"
    expect(wall / CUYD).toBeCloseTo(10.67, 2); // 108 ft × 8" × 48"
    expect(f.count('bolts/')).toBe(22); // 6 along each 30' side, 5 along each 24' side
  });

  it('the wall tops out at z = 0 with the footing below it; bolts stick up from the wall', () => {
    const f = make();
    expect(f.find('bolts/0/0').bbox.max.z).toBeGreaterThan(0);
    expect(f.find('bolts/0/0').bbox.min.z).toBeLessThan(0);
  });

  it('rebar runs round the edges in stock lengths, two bars in the footing and two in the wall', () => {
    const f = make();
    expect(f.count('rebar/footing/0/')).toBeGreaterThanOrEqual(4);
    expect(f.count('rebar/footing/1/')).toBe(f.count('rebar/footing/0/'));
    expect(f.count('rebar/wall/')).toBe(2 * f.count('rebar/footing/0/'));
    for (const x of f.r.parts.filter((q) => q.id.includes('#rebar/')))
      expect((x.dims as { length: number }).length).toBeLessThanOrEqual(6096 + 1e-6);
  });

  it('a strip footing alone has no wall and no bolts', () => {
    const f = make({ kind: 'stripFooting' });
    expect(f.count('wall/')).toBe(0);
    expect(f.count('bolts/')).toBe(0);
    expect(f.count('footing/')).toBe(4);
  });

  it('warns when the footing is above the frost line, and with no bolts when asked', () => {
    expect(
      make({ aboveGrade: 0, wall: { height: 12 * 25.4 } }).r.diagnostics.some(
        (d) => d.code === 'FOOTING_ABOVE_FROST',
      ),
    ).toBe(true);
    expect(make({ anchorBolts: null }).count('bolts/')).toBe(0);
  });

  it('is deterministic and finite', () => {
    const f = make();
    expect(JSON.stringify(f.p.resolve().parts)).toBe(JSON.stringify(f.r.parts));
    for (const x of f.r.parts) expect(x.worldTransform.every(Number.isFinite)).toBe(true);
  });
});
