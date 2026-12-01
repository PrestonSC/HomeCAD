import { describe, expect, it } from 'vitest';
import { openingDefinition } from '../opening/generate';
import { project } from '../test-fixtures';
import { seamStrip, seamsOf } from './sheet-details';
import { wallDefinition } from './generate';

const FT = 304.8;
const R = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });

describe('seams between sheets', () => {
  it('four sheets in a block have a cross of seams: nothing on the outside edges', () => {
    const s = seamsOf([
      R(0, 0, 1219, 2438),
      R(1219, 0, 2438, 2438),
      R(0, 2438, 1219, 4876),
      R(1219, 2438, 2438, 4876),
    ]);
    const v = s.filter((x) => x.vertical);
    const h = s.filter((x) => !x.vertical);
    expect(v.map((x) => x.at).every((x) => x === 1219)).toBe(true);
    expect(v.reduce((a, x) => a + (x.to - x.from), 0)).toBeCloseTo(2 * 2438);
    expect(h.every((x) => x.at === 2438)).toBe(true);
    expect(h.reduce((a, x) => a + (x.to - x.from), 0)).toBeCloseTo(2 * 1219 * 1 + 0, -1);
  });
  it('a staggered row has its joints half a sheet over, and no seam where nothing meets', () => {
    const s = seamsOf([
      R(0, 0, 1219, 2438),
      R(1219, 0, 2438, 2438),
      R(-610, 2438, 610, 4876),
      R(610, 2438, 1829, 4876),
    ]);
    const upper = s.filter((x) => x.vertical && x.from >= 2438 - 1);
    expect(upper.map((x) => x.at)).toEqual([610]);
    expect(s.filter((x) => x.vertical && x.to <= 2438 + 1).map((x) => x.at)).toEqual([1219]);
  });
  it('a strip is as wide as asked, centred on the seam', () => {
    const p = seamStrip({ vertical: true, at: 100, from: 0, to: 500 }, 50);
    const xs = p.outer.map((q) => q.x);
    expect(Math.min(...xs)).toBe(75);
    expect(Math.max(...xs)).toBe(125);
  });
});

const make = (params: Record<string, unknown>) => {
  const p = project([wallDefinition as never, openingDefinition as never]);
  const id = p.addAssembly('wall', {
    length: 16 * FT,
    height: 8 * FT + 1,
    layers: [
      { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
      { kind: 'insulation', item: 'insulation.batt.r13', side: 'interior' },
      { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
    ],
    ...params,
  });
  const r = p.resolve();
  return { id, roles: r.parts.map((x) => x.id.slice(id.length + 1)), r };
};

describe('a wall shows its sheets', () => {
  const w = make({});
  it('has seams on the OSB and the drywall', () => {
    expect(w.roles.filter((k) => /^layer:0\/seam\//.test(k)).length).toBeGreaterThan(2);
    expect(w.roles.filter((k) => /^layer:2\/seam\//.test(k)).length).toBeGreaterThan(2);
  });
  it('draws no tape or joint compound until the finish is asked for', () => {
    expect(w.roles.some((k) => /\/(tape|mud)\//.test(k))).toBe(false);
  });
  it('with the finish on: tape and compound over each seam and a spot over every screw', () => {
    const f = make({
      drywallFinish: {
        tape: 'drywall.tape.paper-250',
        compound: 'drywall.compound.all-purpose',
        cornerBead: null,
        outsideCorners: 0,
      },
    });
    const seams = f.roles.filter((k) => /^layer:2\/seam\//.test(k)).length;
    expect(f.roles.filter((k) => /^layer:2\/tape\/\d+$/.test(k))).toHaveLength(seams);
    expect(f.roles.filter((k) => /^layer:2\/mud\/\d+$/.test(k))).toHaveLength(seams);
    // a 16 x 8 ft wall of 4 x 8 sheets is 4 sheets, each with dozens of screws
    expect(f.roles.filter((k) => k.includes('/mud/dimple/')).length).toBeGreaterThan(100);
    // none of it is bought: the tape and compound still come from the finish settings
    const drawn = f.r.parts.filter((x) => /\/(seam|tape|mud)\//.test(x.id));
    expect(drawn.every((x) => x.catalogItemId === 'display.mat.matte')).toBe(true);
  });
});
