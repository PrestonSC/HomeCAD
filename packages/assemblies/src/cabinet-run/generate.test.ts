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
    expect(m.count(/^base\/\d+$/)).toBe(4);
    // the cabinets are drawn in detail, so the counted unit is not drawn: where it stands is its transform
    const at = m.mine.filter((x) => /#base\/\d+$/.test(x.id)).map((x) => x.worldTransform);
    expect(at).toHaveLength(4);
    // 36, 36, 36 and 12 wide, side by side from the start of the run
    expect(at.map((t) => Math.round(t[12]! / IN))).toEqual([18, 54, 90, 114]);
    for (const t of at) {
      expect(t[14]).toBeCloseTo(0, 3); // on the floor
      expect(t[13]! / IN).toBeCloseTo(12, 3); // 24" deep, backs to the wall at y = 24"
    }
    // and the detail is there: doors, carcass and pulls
    expect(m.mine.filter((x) => x.id.includes('#base/0/display/')).length).toBeGreaterThan(8);
    // the last one ends at 10 ft: 114" is the middle of a 12" cabinet
    expect(at.at(-1)![12]! / IN + 6).toBeCloseTo(120, 3);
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
    const w = m.mine.filter((x) => /#wall\/\d+$/.test(x.id));
    expect(w.length).toBeGreaterThan(2);
    for (const c of w) {
      expect(c.worldTransform[14]! / IN).toBeCloseTo(54, 3);
      expect(c.worldTransform[13]! / IN).toBeCloseTo(18, 3); // 12" deep, its back at 24"
    }
  });
  it('a run that does not divide says what is left; an unknown item is an error', () => {
    expect(make({ length: 50 * IN }).diag).toContain('CABINET_GAP');
    expect(make({ base: ['lumber.spf.2x4'] }).diag).toContain('CABINET_NO_ITEM');
  });
});
