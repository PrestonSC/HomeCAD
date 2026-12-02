import { describe, expect, it } from 'vitest';
import { openingDefinition } from '../opening/generate';
import { project } from '../test-fixtures';
import { seamStrip, seamsOf } from './sheet-details';
import { wallDefinition } from './generate';
import { wallBoxDefinition } from '../wall-box/generate';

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

describe('nails and screws go into framing', () => {
  it('every nail and screw drawn on a sheet lies on a stud, plate, header or sill, and none in an opening or a box', async () => {
    const { fastenerInstances } = await import('@homecad/geometry');
    const p = project([
      wallDefinition as never,
      openingDefinition as never,
      wallBoxDefinition as never,
    ]);
    const wall = p.addAssembly('wall', {
      length: 16 * FT,
      height: 8 * FT + 1,
      layers: [
        { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
        { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
      ],
    });
    p.addAssembly(
      'opening',
      { kind: 'window', offset: 6 * FT },
      { host: { kind: 'assembly', assemblyId: wall } },
    );
    p.addAssembly(
      'wallBox',
      {
        item: 'electrical.box.new-work-1gang',
        offset: 2.2 * FT,
        height: 16 * 25.4,
        side: 'interior',
      },
      { host: { kind: 'assembly', assemblyId: wall } },
    );
    const r = p.resolve();
    const get = (id: string) => p.catalog.get(id);
    const framing = r.parts.filter((x) =>
      new RegExp(`^${wall}#(studs/|plates/|opening:[^/]+/(king|jack|cripple|header|sill))`).test(
        x.id,
      ),
    );
    const onFraming = (x: number, z: number): boolean =>
      framing.some(
        (f) =>
          x >= f.bbox.min.x - 1 &&
          x <= f.bbox.max.x + 1 &&
          z >= f.bbox.min.z - 1 &&
          z <= f.bbox.max.z + 1,
      );
    const sheets = r.parts.filter((x) => new RegExp(`^${wall}#layer:\\d+/sheet/`).test(x.id));
    expect(sheets.length).toBeGreaterThan(4);
    let n = 0;
    const stray: string[] = [];
    for (const sheet of sheets)
      for (const f of fastenerInstances(sheet, get as never, 2000)) {
        n++;
        const { x, z } = f.worldTransform
          ? { x: f.worldTransform[12]!, z: f.worldTransform[14]! }
          : { x: 0, z: 0 };
        // the head's world position along the wall and up it
        if (!onFraming(x, z)) stray.push(`${sheet.id}@${Math.round(x)},${Math.round(z)}`);
      }
    expect(n).toBeGreaterThan(100);
    expect(stray).toEqual([]);
  });
});

describe('seams, tape and layout round openings', () => {
  const wallWithWindow = (extra: Record<string, unknown> = {}) => {
    const p = project([wallDefinition as never, openingDefinition as never]);
    const wall = p.addAssembly('wall', {
      length: 16 * FT,
      height: 8 * FT + 1,
      layers: [
        { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
        { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
      ],
      ...extra,
    });
    p.addAssembly(
      'opening',
      { kind: 'window', offset: 6 * FT },
      { host: { kind: 'assembly', assemblyId: wall } },
    );
    const r = p.resolve();
    return { wall, r };
  };
  it('no seam, tape or compound lies across the window', () => {
    const { wall, r } = wallWithWindow({
      sheathingTape: 'sheathing.zip-tape.3_75x90',
      drywallFinish: {
        tape: 'drywall.tape.paper-250',
        compound: 'drywall.compound.all-purpose',
        cornerBead: null,
        outsideCorners: 0,
      },
    });
    const win = r.parts.find((x) => x.id.startsWith(`${wall}#opening:`) && /sill/.test(x.id))!;
    const strips = r.parts.filter(
      (x) =>
        new RegExp(`^${wall}#layer:\\d+/(seam|tape|mud)/`).test(x.id) && !x.id.includes('dimple'),
    );
    expect(strips.length).toBeGreaterThan(5);
    // the glass area is above the sill and below the header: nothing of a strip is inside it
    const x0 = win.bbox.min.x + 5;
    const x1 = win.bbox.max.x - 5;
    for (const s of strips) {
      const inX = s.bbox.max.x > x0 && s.bbox.min.x < x1;
      const inZ = s.bbox.max.z > win.bbox.max.z + 5 && s.bbox.min.z < win.bbox.max.z + 900;
      if (inX && inZ) {
        // a strip over the window's column may only be above the header or below the sill, never across the opening itself
        expect(s.bbox.min.z >= win.bbox.max.z - 1 || s.bbox.max.z <= win.bbox.max.z + 1).toBe(true);
      }
    }
  });
  it('sheets laid horizontally are staggered unless told otherwise', () => {
    const rows = (stagger: boolean | undefined) => {
      const p = project([wallDefinition as never]);
      const wall = p.addAssembly('wall', {
        length: 16 * FT,
        height: 8 * FT + 1,
        layers: [
          {
            kind: 'drywall',
            item: 'drywall.regular.1_2',
            side: 'interior',
            orientation: 'horizontal',
            ...(stagger === undefined ? {} : { stagger }),
          },
        ],
      });
      const r = p.resolve();
      // the left edges of the sheets in each row of a wall with no openings
      const byRow = new Map<number, Set<number>>();
      for (const x of r.parts.filter((q) => new RegExp(`^${wall}#layer:0/sheet/`).test(q.id))) {
        const row = Math.round(x.bbox.min.z / 100);
        byRow.set(row, (byRow.get(row) ?? new Set()).add(Math.round(x.bbox.min.x)));
      }
      return [...byRow.values()].map((s) => [...s].sort((a, b) => a - b).join(','));
    };
    const on = rows(undefined);
    expect(on.length).toBeGreaterThan(1);
    expect(new Set(on).size).toBeGreaterThan(1);
    const off = rows(false);
    expect(new Set(off).size).toBe(1);
  });
  it('sheathing tape is drawn over the OSB seams and counted by its length', () => {
    const { wall, r } = wallWithWindow({ sheathingTape: 'sheathing.zip-tape.3_75x90' });
    expect(r.parts.some((x) => new RegExp(`^${wall}#layer:0/tape/`).test(x.id))).toBe(true);
    expect(r.parts.some((x) => x.id === `${wall}#sheathing/tape`)).toBe(true);
  });
});
