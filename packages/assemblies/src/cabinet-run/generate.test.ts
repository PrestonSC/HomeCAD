import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { cabinetRunDefinition, fillWidths } from './generate';

const IN = 25.4;
const make = (params: Record<string, unknown> = {}) => {
  const p = project([cabinetRunDefinition as never]);
  const id = p.addAssembly('cabinetRun', params);
  const r = p.resolve();
  const mine = r.parts.filter((x) => x.assemblyId === id);
  const roles = mine.map((x) => x.id.slice(id.length + 1));
  return {
    mine,
    roles,
    count: (re: RegExp) => roles.filter((k) => re.test(k)).length,
    diag: r.diagnostics.map((d) => d.code),
    find: (k: string) => mine.find((x) => x.id === `${id}#${k}`)!,
  };
};

describe('fillWidths', () => {
  it('uses the widest cabinets first', () => {
    expect(fillWidths(120 * IN, [36, 30, 24, 18, 15, 12])).toEqual({
      used: [36, 36, 36, 12],
      left: 0,
    });
    expect(fillWidths(100 * IN, [36, 30, 24, 18, 15, 12]).used).toEqual([36, 36, 24]);
  });
  it('says how much is left over', () => {
    expect(fillWidths(50 * IN, [36, 30, 24, 18, 15, 12]).left / IN).toBeCloseTo(2, 5);
  });
});

describe('a 10 ft run of base cabinets', () => {
  const m = make();
  it('is 3 × 36" and a 12", standing on the floor, backs to the wall', () => {
    expect(m.count(/^base\//)).toBe(4);
    const widths = m.mine
      .filter((x) => x.id.includes('#base/'))
      .map((x) => (x.bbox.max.x - x.bbox.min.x) / IN);
    expect(widths.map((w) => Math.round(w))).toEqual([36, 36, 36, 12]);
    for (const c of m.mine.filter((x) => x.id.includes('#base/'))) {
      expect(c.bbox.min.z).toBeCloseTo(0, 3);
      expect(c.bbox.max.z / IN).toBeCloseTo(34.5, 3);
      expect(c.bbox.min.y).toBeCloseTo(0, 3);
      expect(c.bbox.max.y / IN).toBeCloseTo(24, 3);
    }
    // side by side with no gaps
    const sorted = m.mine
      .filter((x) => x.id.includes('#base/'))
      .sort((a, b) => a.bbox.min.x - b.bbox.min.x);
    for (let i = 1; i < sorted.length; i++)
      expect(sorted[i]!.bbox.min.x).toBeCloseTo(sorted[i - 1]!.bbox.max.x, 3);
    expect(sorted.at(-1)!.bbox.max.x / IN).toBeCloseTo(120, 3);
  });
  it('has a countertop on top that reaches past the fronts, cut from 8 ft blanks', () => {
    expect(m.count(/^countertop\//)).toBe(2);
    const top = m.find('countertop/0');
    expect(top.bbox.min.z / IN).toBeCloseTo(34.5, 3);
    expect(top.bbox.min.y / IN).toBeCloseTo(-1.25, 3);
    expect(top.bbox.max.y / IN).toBeCloseTo(24, 1);
  });
  it('has a pull on each base cabinet', () => {
    expect(m.count(/^pulls\//)).toBe(4);
  });
});

describe('wall cabinets and bad input', () => {
  it('wall cabinets hang 54" up with their backs in line with the base', () => {
    const m = make({ wallCabinets: true });
    const w = m.mine.filter((x) => x.id.includes('#wall/'));
    expect(w.length).toBeGreaterThan(2);
    for (const c of w) {
      expect(c.bbox.min.z / IN).toBeCloseTo(54, 3);
      expect(c.bbox.max.y / IN).toBeCloseTo(24, 3);
      expect(c.bbox.min.y / IN).toBeCloseTo(12, 3);
    }
  });
  it('a run that does not divide says what is left; an unknown item is an error', () => {
    expect(make({ length: 50 * IN }).diag).toContain('CABINET_GAP');
    expect(make({ base: ['lumber.spf.2x4'] }).diag).toContain('CABINET_NO_ITEM');
  });
});
