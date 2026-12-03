import { describe, expect, it } from 'vitest';
import { joinWalls } from '../lib/wall-joins';
import { openingDefinition } from '../opening/generate';
import { project } from '../test-fixtures';
import { wallDefinition } from './generate';

const IN = 25.4;
const FT = 304.8;

const make = (
  params: Record<string, unknown> = {},
  openings: Array<Record<string, unknown>> = [],
) => {
  const p = project([wallDefinition as never, openingDefinition as never]);
  const id = p.addAssembly('wall', { length: 12 * FT, ...params });
  const oids = openings.map((o) =>
    p.addAssembly('opening', o, { host: { kind: 'assembly', assemblyId: id } }),
  );
  const r = p.resolve();
  const roles = r.parts.map((x) => x.id.slice(id.length + 1));
  return {
    p,
    id,
    oids,
    r,
    roles,
    count: (pre: string) => roles.filter((k) => k.startsWith(pre)).length,
    find: (k: string) => r.parts.find((x) => x.id === `${id}#${k}`)!,
  };
};

describe('wall: a plain 12 ft wall', () => {
  const w = make();
  it('golden: 3 plates and 10 studs at 16" on center, all 92-5/8" long', () => {
    expect(w.r.diagnostics).toEqual([]);
    expect(w.count('plates/bottom/')).toBe(1);
    expect(w.count('plates/top/')).toBe(2);
    expect(w.count('studs/')).toBe(10); // 0, 16 … 144 inches
    const len = (w.find('studs/field/3').dims as { length: number }).length;
    expect(len).toBeCloseTo(92.625 * IN, 3);
    expect(w.find('studs/field/3').bbox.min.z).toBeCloseTo(1.5 * IN, 3);
    expect(w.find('plates/top/1/0').bbox.max.z).toBeCloseTo(97.125 * IN, 3);
  });
  it('studs stand on the grid from the start, keyed by their grid number', () => {
    expect(w.find('studs/field/3').bbox.min.x + 19.05).toBeCloseTo(48 * IN, 3);
    expect(w.roles).toContain('studs/end/start');
    expect(w.roles).toContain('studs/end/end');
    expect(w.roles).not.toContain('studs/field/0'); // the end stud stands there
  });
  it('lengthening the wall keeps the keys it had', () => {
    const longer = make({ length: 16 * FT });
    for (const k of w.roles.filter((r) => r.startsWith('studs/field/')))
      expect(longer.roles).toContain(k);
  });
  it('counting from the end puts the grid at the other end', () => {
    const e = make({ length: 100 * IN, layoutFrom: 'end' });
    expect(e.roles.some((k) => k.startsWith('studs/field/e'))).toBe(true);
  });
  it('splices plates longer than the stock over a stud, staggered between the two top plates', () => {
    const long = make({ length: 30 * FT });
    expect(long.count('plates/top/0/')).toBeGreaterThan(1);
    const first = (n: number) => (long.find(`plates/top/${n}/0`).dims as { length: number }).length;
    expect(first(0)).not.toBe(first(1));
    expect(long.r.diagnostics.some((d) => d.code === 'PLATE_SPLICE_OFF_STUD')).toBe(false);
  });
  it('a single top plate', () => {
    expect(make({ plates: { top: 1 } }).count('plates/top/')).toBe(1);
  });
  it('is deterministic with no NaN', () => {
    expect(JSON.stringify(w.p.resolve().parts)).toBe(JSON.stringify(w.r.parts));
    for (const x of w.r.parts) expect(x.worldTransform.every(Number.isFinite)).toBe(true);
  });
});

describe('wall: layers', () => {
  const layers = [
    { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
    { kind: 'insulation', item: 'insulation.batt.r13', side: 'interior' },
    { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
  ];
  it('sheathing and drywall are sheets laid on the framing, one each side', () => {
    const w = make({ layers });
    const sheathing = w.r.parts.filter((x) => x.id.includes('#layer:0/sheet/'));
    const drywall = w.r.parts.filter((x) => x.id.includes('#layer:2/sheet/'));
    // 12' of wall: three 4' sheets across, an 8' sheet for the 97-1/8" wall plus a strip above
    expect(sheathing.length).toBeGreaterThanOrEqual(6);
    expect(drywall.length).toBe(sheathing.length);
    expect(Math.max(...sheathing.map((x) => x.bbox.max.y))).toBeLessThan(-44.45 + 1e-6 + 1);
    expect(Math.min(...drywall.map((x) => x.bbox.min.y))).toBeGreaterThan(44.45 - 1);
    expect(sheathing[0]!.dims.kind).toBe('sheet');
    expect(w.find('layer:1/area').dims).toMatchObject({ kind: 'coverage' });
  });
  it('the sheets cover the wall face exactly (the pieces add up to the area)', () => {
    const w = make({ layers: [layers[0]] });
    const area = w.r.parts
      .filter((x) => x.id.includes('#layer:0/sheet/'))
      .reduce((s, x) => s + (x.bbox.max.x - x.bbox.min.x) * (x.bbox.max.z - x.bbox.min.z), 0);
    expect(area).toBeCloseTo(12 * FT * 97.125 * IN, -1);
  });
});

describe('wall: openings', () => {
  const door = { kind: 'door', offset: 6 * FT, roughWidth: 38 * IN, roughHeight: 82 * IN };
  const window = {
    kind: 'window',
    offset: 9 * FT,
    sillHeight: 36 * IN,
    roughWidth: 36 * IN,
    roughHeight: 36 * IN,
  };

  it('golden: a 36" door in a 12 ft wall: kings, jacks, a 2-ply header and no plate across it', () => {
    const w = make({}, [door]);
    const id = w.oids[0]!;
    expect(w.r.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    for (const k of ['king/l', 'king/r', 'jack/l', 'jack/r', 'header/0', 'header/1'])
      expect(w.roles).toContain(`opening:${id}/${k}`);
    expect(w.count(`opening:${id}/sill`)).toBe(0);
    // the header sits on the jacks, 82" up
    expect(w.find(`opening:${id}/header/0`).bbox.min.z).toBeCloseTo(82 * IN, 3);
    expect((w.find(`opening:${id}/header/0`).dims as { length: number }).length).toBeCloseTo(
      38 * IN + 2 * 38.1,
      3,
    );
    // the bottom plate is cut at the door
    expect(w.count('plates/bottom/')).toBe(2);
    // cripples above the header, none below
    expect(w.roles.some((k) => k.startsWith(`opening:${id}/cripple/top/`))).toBe(true);
    expect(w.roles.some((k) => k.startsWith(`opening:${id}/cripple/bottom/`))).toBe(false);
    // no field stud stands in the opening
    const xs = w.r.parts
      .filter((x) => x.id.includes('#studs/field/'))
      .map((x) => x.bbox.min.x + 19.05);
    expect(xs.every((x) => x < 6 * FT - 19 * IN - 38.1 || x > 6 * FT + 19 * IN + 38.1)).toBe(true);
  });

  it('sizes the header from the span: 2x6 for a narrow door, bigger as the opening widens, and keeps a chosen one when auto is off', () => {
    const item = (width: number, header?: Record<string, unknown>) => {
      const w = make({}, [{ ...door, roughWidth: width * IN, ...(header ? { header } : {}) }]);
      const id = w.oids[0]!;
      return {
        w,
        id,
        cat: (w.find(`opening:${id}/header/0`) as unknown as { catalogItemId?: string })
          .catalogItemId,
      };
    };
    const small = item(36);
    const wide = item(120);
    expect(small.cat).toBe('lumber.spf.2x6');
    expect(wide.cat).not.toBe('lumber.spf.2x6');
    // a wider opening never gets a smaller header
    const h = (n: number) => Number(/2x(\d+)/.exec(item(n).cat ?? '')?.[1]);
    expect(h(72)).toBeGreaterThanOrEqual(h(48));
    expect(h(120)).toBeGreaterThanOrEqual(h(72));
    // auto off keeps the chosen lumber
    expect(item(36, { item: 'lumber.spf.2x10', plies: 2, auto: false }).cat).toBe(
      'lumber.spf.2x10',
    );
  });

  it('a window has a doubled sill, and a spacer between the header plies', () => {
    const win = {
      kind: 'window',
      offset: 6 * FT,
      sillHeight: 36 * IN,
      roughWidth: 36 * IN,
      roughHeight: 36 * IN,
    };
    const w = make({ studItem: 'lumber.spf.2x6' }, [win]);
    const id = w.oids[0]!;
    expect(w.find(`opening:${id}/sill/1`).bbox.max.z).toBeCloseTo(
      w.find(`opening:${id}/sill`).bbox.min.z,
      3,
    );
    expect(w.roles).toContain(`opening:${id}/header/spacer`);
    const a = w.find(`opening:${id}/header/0`).bbox;
    const b = w.find(`opening:${id}/header/1`).bbox;
    // the plies sit on the two faces of the wall
    expect(b.max.y - a.min.y).toBeCloseTo(139.7, 1);
    // a 2x4 wall has the usual half-inch spacer
    const n = make({}, [win]);
    expect(n.roles).toContain(`opening:${n.oids[0]!}/header/spacer`);
  });

  it('a wide opening gets a second jack stud at each end, under a header that bears on both', () => {
    const w = make({}, [{ ...door, roughWidth: 60 * IN, offset: 6 * FT }]);
    const id = w.oids[0]!;
    expect(w.r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    for (const k of ['jack/l', 'jack/l/1', 'jack/r', 'jack/r/1'])
      expect(w.roles).toContain(`opening:${id}/${k}`);
    const j1 = w.find(`opening:${id}/jack/l/1`).bbox;
    const king = w.find(`opening:${id}/king/l`).bbox;
    expect(j1.min.x).toBeCloseTo(king.max.x, 3);
    expect(w.find(`opening:${id}/header/0`).bbox.min.x).toBeCloseTo(j1.min.x, 3);
  });

  it('a window has a sill, cripples below it, and a header', () => {
    const w = make({}, [window]);
    const id = w.oids[0]!;
    expect(w.roles).toContain(`opening:${id}/sill`);
    expect(w.roles.some((k) => k.startsWith(`opening:${id}/cripple/bottom/`))).toBe(true);
    expect(w.count('plates/bottom/')).toBe(1);
    expect(w.find(`opening:${id}/sill`).bbox.max.z).toBeCloseTo(36 * IN, 3);
  });

  it('moving the opening keeps an edit made to its king stud', () => {
    const w = make({}, [door]);
    const id = w.oids[0]!;
    w.p.run({
      type: 'assembly.setOverride',
      payload: { id: w.id, roleKey: `opening:${id}/king/l`, override: { suppress: true } },
    });
    expect(w.p.resolve().parts.some((x) => x.id.endsWith(`opening:${id}/king/l`))).toBe(false);
    w.p.run({ type: 'assembly.updateParams', payload: { id, patch: { offset: 8 * FT } } });
    const r = w.p.resolve();
    expect(r.parts.some((x) => x.id.endsWith(`opening:${id}/king/l`))).toBe(false);
    expect(r.parts.some((x) => x.id.endsWith(`opening:${id}/king/r`))).toBe(true);
    expect(r.diagnostics.some((d) => d.code === 'ORPHANED_OVERRIDE')).toBe(false);
  });

  it('sheets are cut round a window and round a door', () => {
    const layers = [{ kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' }];
    const w = make({ layers }, [window, { ...door, offset: 3 * FT }]);
    const area = w.r.parts
      .filter((x) => x.id.includes('#layer:0/sheet/') && x.dims.kind === 'sheet')
      .reduce(
        (s, x) =>
          s +
          (x.dims.kind === 'sheet'
            ? Math.abs(shoelace(x.dims.outline.outer)) -
              (x.dims.outline.holes ?? []).reduce((h, r) => h + Math.abs(shoelace(r)), 0)
            : 0),
        0,
      );
    const full = 12 * FT * 97.125 * IN;
    const holes = 36 * IN * 36 * IN + 38 * IN * 82 * IN;
    expect(area).toBeCloseTo(full - holes, -1);
  });

  it('refuses an opening off the end of the wall, overlaps, and too tall', () => {
    expect(
      make({}, [{ ...door, offset: 11.9 * FT }]).r.diagnostics.some(
        (d) => d.code === 'OPENING_OUTSIDE_WALL',
      ),
    ).toBe(true);
    expect(
      make({}, [door, { ...door, offset: 6.5 * FT }]).r.diagnostics.some(
        (d) => d.code === 'OPENING_OVERLAP',
      ),
    ).toBe(true);
    expect(
      make({}, [{ ...door, roughHeight: 95 * IN }]).r.diagnostics.some(
        (d) => d.code === 'OPENING_TOO_TALL',
      ),
    ).toBe(true);
  });

  it('warns about a header too small for the span, and gives the opening a fixture and trim', () => {
    const wide = make({}, [
      {
        kind: 'window',
        offset: 6 * FT,
        sillHeight: 30 * IN,
        roughWidth: 96 * IN,
        roughHeight: 48 * IN,
        header: { item: 'lumber.spf.2x6', plies: 2, auto: false },
      },
    ]);
    expect(wide.r.diagnostics.some((d) => d.code === 'HEADER_UNDERSIZED')).toBe(true);
    const id = wide.oids[0]!;
    const open = wide.r.parts.filter((x) => x.id.startsWith(id));
    expect(open.some((x) => x.id.endsWith('#fixture'))).toBe(true);
    expect(open.filter((x) => x.id.includes('#trim/interior/casing/')).length).toBe(3);
  });
});

function shoelace(r: ReadonlyArray<{ x: number; y: number }>): number {
  return r.reduce(
    (s, a, i) => s + (a.x * r[(i + 1) % r.length]!.y - r[(i + 1) % r.length]!.x * a.y) / 2,
    0,
  );
}

describe('wall: insulation, house wrap and siding are drawn and counted', () => {
  const layers = [
    { kind: 'siding', item: 'siding.lap.fibercement-8_25', side: 'exterior' },
    { kind: 'wrb', item: 'siding.housewrap', side: 'exterior' },
    { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
    { kind: 'insulation', item: 'insulation.batt.r13', side: 'interior' },
    { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
  ];
  const w = make({ layers });
  it('has a batt in every stud bay, between the studs and inside the wall', () => {
    const batts = w.r.parts.filter((x) => /\/batt\/\d+(\.\d+)?$/.test(x.id));
    expect(batts.length).toBeGreaterThanOrEqual(8);
    for (const b of batts) {
      expect(b.bbox.max.y - b.bbox.min.y).toBeCloseTo(86.9, 0); // R-13 in a 2x4 wall: 3-1/2" less 2 mm, so it does not touch the sheathing
      expect(b.bbox.min.y).toBeGreaterThanOrEqual(-44.5);
      expect(b.bbox.max.y).toBeLessThanOrEqual(44.5);
    }
    // never over a stud
    const studs = w.r.parts.filter((x) => /#studs\/field\//.test(x.id));
    for (const b of batts)
      for (const s of studs)
        expect(
          Math.min(b.bbox.max.x, s.bbox.max.x) - Math.max(b.bbox.min.x, s.bbox.min.x),
        ).toBeLessThan(0.5);
  });
  it('fiberglass batts are faced with kraft paper on the room side with the R-value printed on it', () => {
    const facing = w.r.parts.filter((x) => x.id.endsWith('/facing'));
    expect(facing.length).toBeGreaterThanOrEqual(8);
    const batt = w.r.parts.find((x) => /\/batt\/0$/.test(x.id))!;
    // the paper is on the room side (+y) of its batt
    expect(w.r.parts.find((x) => x.id === `${batt.id}/facing`)!.bbox.min.y).toBeGreaterThanOrEqual(
      batt.bbox.max.y - 0.5,
    );
    // R-13: an R, a dash and two digits, each stroke a thin part
    expect(w.r.parts.filter((x) => x.id.startsWith(`${batt.id}/print/`)).length).toBeGreaterThan(8);
    // a bare layer (facing none) and rock wool have no paper
    const bare = make({
      layers: [
        { kind: 'insulation', item: 'insulation.batt.r13', side: 'interior', facing: 'none' },
      ],
    });
    expect(bare.r.parts.some((x) => x.id.endsWith('/facing'))).toBe(false);
    const rock = make({
      layers: [
        { kind: 'insulation', item: 'insulation.rockwool.comfortbatt-3_5in-r15', side: 'interior' },
      ],
    });
    expect(rock.r.parts.some((x) => x.id.endsWith('/facing'))).toBe(false);
  });
  it('foam board is a continuous layer over the framing and pushes the other layers out', () => {
    const base = make({
      layers: [{ kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' }],
    });
    const foam = make({
      layers: [
        { kind: 'insulation', item: 'insulation.foam-board.xps-2in-r10', side: 'exterior' },
        { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
      ],
    });
    const sheetsOf = (m: typeof foam, item: string): number =>
      m.r.parts.filter((x) => x.catalogItemId === item && /\/sheet\//.test(x.id)).length;
    expect(sheetsOf(foam, 'insulation.foam-board.xps-2in-r10')).toBeGreaterThan(0);
    expect(foam.r.parts.some((x) => /\/batt\//.test(x.id))).toBe(false);
    const minY = (m: typeof foam, item: string): number =>
      Math.min(...m.r.parts.filter((x) => x.catalogItemId === item).map((x) => x.bbox.min.y));
    // the foam goes over the sheathing, further out by the sheathing's thickness
    expect(minY(foam, 'insulation.foam-board.xps-2in-r10')).toBeLessThan(
      minY(foam, 'sheet.osb.7_16') - 40,
    );
    expect(minY(foam, 'sheet.osb.7_16')).toBeCloseTo(minY(base, 'sheet.osb.7_16'), 1);
  });
  it('ZIP R-sheathing is a thick sheathing layer that pushes the siding out and takes seam tape', () => {
    const thin = make({
      layers: [{ kind: 'sheathing', item: 'sheet.osb.zip-7_16', side: 'exterior' }],
      sheathingTape: 'sheathing.zip-tape.3_75x90',
    });
    const thick = make({
      layers: [{ kind: 'sheathing', item: 'sheet.osb.zip-r9', side: 'exterior' }],
      sheathingTape: 'sheathing.zip-tape.3_75x90',
    });
    const reach = (m: typeof thin): number =>
      Math.min(
        ...m.r.parts
          .filter((x) => x.catalogItemId.startsWith('sheet.osb.zip'))
          .map((x) => x.bbox.min.y),
      );
    expect(reach(thin) - reach(thick)).toBeGreaterThan(35);
    expect(thick.r.parts.some((x) => /tape/i.test(x.id))).toBe(true);
  });
  it('closed-cell spray foam is a skin against the sheathing, open-cell fills the bay', () => {
    const skin = make({
      layers: [
        { kind: 'insulation', item: 'insulation.sprayfoam.closed-cell-2in-r13', side: 'interior' },
      ],
    });
    const b = skin.r.parts.find((x) => /\/batt\/0$/.test(x.id))!;
    expect(b.bbox.max.y - b.bbox.min.y).toBeCloseTo(50.8, 0);
    expect(b.bbox.min.y).toBeLessThan(-30); // against the outside of the bay
    expect(b.bbox.max.y).toBeLessThan(10);
  });
  it('board and board siding is vertical boards with a proud over-board, and pushes layers out', () => {
    const m = make({
      layers: [{ kind: 'siding', item: 'siding.wood.board-on-board-cedar', side: 'exterior' }],
    });
    const under = m.r.parts.filter((x) => /\/under\//.test(x.id));
    const over = m.r.parts.filter((x) => /\/over\//.test(x.id));
    expect(under.length).toBeGreaterThan(5);
    expect(over.length).toBeGreaterThan(5);
    const u = under[1]!;
    expect(u.bbox.max.z - u.bbox.min.z).toBeGreaterThan(2000); // upright
    expect(u.bbox.max.x - u.bbox.min.x).toBeLessThan(250);
    expect(Math.min(...over.map((x) => x.bbox.min.y))).toBeLessThan(
      Math.min(...under.map((x) => x.bbox.min.y)) - 10,
    );
    const lap = make({
      layers: [{ kind: 'siding', item: 'siding.wood.vertical-shiplap-pine', side: 'exterior' }],
    });
    expect(lap.r.parts.some((x) => /\/rabbet\//.test(x.id))).toBe(true);
  });
  it('wall carpet is a skin over the wall and acoustic panels are tiles, both pushing drywall layers', () => {
    const base = make({ layers: [{ kind: 'drywall', item: 'drywall.5_8', side: 'interior' }] });
    const carpet = make({
      layers: [
        { kind: 'drywall', item: 'drywall.5_8', side: 'interior' },
        { kind: 'finish', item: 'wallcovering.carpet.theater-charcoal', side: 'interior' },
      ],
    });
    expect(carpet.r.parts.some((x) => /\/cover/.test(x.id))).toBe(true);
    const reach = (m: typeof base): number => Math.max(...m.r.parts.map((x) => x.bbox.max.y));
    expect(reach(carpet)).toBeGreaterThan(reach(base) + 10);
    const panels = make({
      layers: [{ kind: 'finish', item: 'wallcovering.acoustic.panel-2in-black', side: 'interior' }],
    });
    expect(panels.r.parts.filter((x) => /\/panel\//.test(x.id)).length).toBeGreaterThan(8);
  });
  it('sheathing with foam on it gets long screws, plain sheathing keeps nails', () => {
    const fasteners = (item: string): string[] => {
      const m = make({ layers: [{ kind: 'sheathing', item, side: 'exterior' }] });
      const sheet = m.r.parts.find((x) => x.catalogItemId === item)!;
      return (sheet.fastening?.rules ?? []).map((r: { catalogItemId: string }) => r.catalogItemId);
    };
    expect(fasteners('sheet.osb.7_16')).toEqual(['fastener.nail.common-8d']);
    expect(fasteners('sheet.osb.zip-r6')).toEqual(['fastener.screw.sheathing-3in']);
    expect(fasteners('sheet.osb.zip-r12')).toEqual(['fastener.screw.sheathing-4in']);
  });
  it('unfaced batts have no paper, and R-23 fills a 2x6 bay', () => {
    const un = make({
      layers: [{ kind: 'insulation', item: 'insulation.batt-unfaced.r13', side: 'interior' }],
    });
    expect(un.r.parts.some((x) => x.id.endsWith('/facing'))).toBe(false);
    expect(un.r.parts.some((x) => /\/batt\/\d+$/.test(x.id))).toBe(true);
    const r23 = make({
      layers: [{ kind: 'insulation', item: 'insulation.batt.r23', side: 'interior' }],
      studItem: 'lumber.spf.2x6',
    });
    const b = r23.r.parts.find((x) => /\/batt\/0$/.test(x.id))!;
    expect(b.bbox.max.y - b.bbox.min.y).toBeGreaterThan(100);
  });
  it('spray foam fills the bays like a batt, with no paper', () => {
    const sp = make({
      layers: [
        { kind: 'insulation', item: 'insulation.sprayfoam.open-cell-3_5in-r13', side: 'interior' },
      ],
    });
    expect(sp.r.parts.filter((x) => /\/batt\/\d+(\.\d+)?$/.test(x.id)).length).toBeGreaterThan(0);
    expect(sp.r.parts.some((x) => x.id.endsWith('/facing'))).toBe(false);
  });
  it('stops at headers and sills: no batt runs across a header or the sill of a window', () => {
    const win = {
      kind: 'window',
      offset: 6 * FT,
      sillHeight: 36 * IN,
      roughWidth: 36 * IN,
      roughHeight: 36 * IN,
    };
    const ww = make({ layers }, [win]);
    const id = ww.oids[0]!;
    const hdr = ww.find(`opening:${id}/header/0`).bbox;
    const sill = ww.find(`opening:${id}/sill`).bbox;
    const batts = ww.r.parts.filter((x) => x.id.includes('/batt/'));
    for (const b of batts) {
      const overX = Math.min(b.bbox.max.x, hdr.max.x) - Math.max(b.bbox.min.x, hdr.min.x) > 1;
      if (overX) {
        // over the header's span a batt is above it or below the opening, never across them
        expect(b.bbox.min.z >= hdr.max.z - 0.5 || b.bbox.max.z <= hdr.min.z + 0.5).toBe(true);
        expect(b.bbox.min.z >= sill.max.z - 0.5 || b.bbox.max.z <= sill.min.z + 0.5).toBe(true);
      }
    }
    expect(batts.some((b) => b.bbox.min.z >= hdr.max.z - 0.5)).toBe(true);
  });
  it('has courses of siding up the outside, outside the sheathing and the wrap', () => {
    const courses = w.r.parts.filter((x) => x.id.includes('/course/'));
    expect(courses.length).toBeGreaterThan(10); // 8 ft of 7 in exposure
    const sheathing = w.r.parts.find((x) => x.id.includes('layer:2/sheet'))!;
    for (const c of courses) expect(c.bbox.max.y).toBeLessThanOrEqual(sheathing.bbox.min.y + 1);
    expect(Math.min(...courses.map((c) => c.bbox.min.z))).toBeCloseTo(0, 0);
  });
  it('has the wrap as a thin skin between them', () => {
    const wrap = w.r.parts.find((x) => x.id.includes('/wrap'))!;
    const sheathing = w.r.parts.find((x) => x.id.includes('layer:2/sheet'))!;
    expect(wrap.bbox.max.y - wrap.bbox.min.y).toBeLessThan(2);
    expect(wrap.bbox.max.y).toBeLessThanOrEqual(sheathing.bbox.min.y + 1);
  });
  it('still counts each by the area (the drawn pieces are never bought)', () => {
    const area = w.r.parts.filter((x) => /layer:[013]\/area$/.test(x.id));
    expect(area).toHaveLength(3);
    expect(
      w.r.parts
        .filter((x) => x.id.includes('/batt/'))
        .every((x) => x.catalogItemId.startsWith('display.mat.')),
    ).toBe(true);
  });
  it('leaves the openings clear, and the siding changes where the outside face is', () => {
    const o = make({ layers }, [
      {
        kind: 'window',
        offset: 6 * FT,
        roughWidth: 36 * IN,
        roughHeight: 48 * IN,
        sillHeight: 36 * IN,
      },
    ]);
    const courses = o.r.parts.filter((x) => x.id.includes('/course/'));
    // the courses are cut round the opening, so there are more pieces of siding than in a plain wall
    expect(courses.length).toBeGreaterThan(
      w.r.parts.filter((x) => x.id.includes('/course/')).length,
    );
    // and the batts stop at the opening's framing
    expect(o.r.parts.filter((x) => x.id.includes('/batt/')).length).toBeGreaterThan(0);
    const bare = make({ layers: layers.slice(2) });
    const out = (m: ReturnType<typeof make>) =>
      Math.min(
        ...m.r.surfaces.filter((x) => x.id.includes('#exterior')).map((x) => x.world.position.y),
      );
    expect(out(w)).toBeLessThan(out(bare) - 8); // the siding and wrap stand the finished face further out
  });
});

describe('wall corners and joins', () => {
  const rect = [
    { id: 'w1', start: { x: 0, y: 0 }, end: { x: 5000, y: 0 } },
    { id: 'w2', start: { x: 5000, y: 0 }, end: { x: 5000, y: 4000 } },
    { id: 'w3', start: { x: 5000, y: 4000 }, end: { x: 0, y: 4000 } },
    { id: 'w4', start: { x: 0, y: 4000 }, end: { x: 0, y: 0 } },
  ];
  it('a four-wall room: at every corner one wall runs through and one butts', () => {
    const j = joinWalls(rect);
    let through = 0;
    let butt = 0;
    for (const w of j.values())
      for (const e of [w.ends.start, w.ends.end]) {
        if (e.kind === 'through') through++;
        if (e.kind === 'butt') butt++;
      }
    expect([through, butt]).toEqual([4, 4]);
    expect(j.get('w1')!.relations.filter((r) => r.kind === 'joins')).toHaveLength(2);
    expect(j.get('w1')!.ends.start.kind).toBe('through');
  });
  it('a wall ending on the side of another butts and gives it studs to nail to', () => {
    const j = joinWalls([
      { id: 'a', start: { x: 0, y: 0 }, end: { x: 6000, y: 0 } },
      { id: 'b', start: { x: 2000, y: 0 }, end: { x: 2000, y: 3000 } },
    ]);
    expect(j.get('b')!.ends.start.kind).toBe('butt');
    expect(j.get('a')!.tees).toEqual([{ at: 2000 }]);
    expect(j.get('a')!.ends.start.kind).toBe('free');
  });
  it('a butt wall stops at the face of the wall it meets: its own studs do not change its length', () => {
    const j = joinWalls([
      { id: 'a', start: { x: 0, y: 0 }, end: { x: 6000, y: 0 } },
      { id: 'b', start: { x: 6000, y: 0 }, end: { x: 6000, y: 3000 } },
    ]);
    const build = (aStud: string, bStud: string) => {
      const p = project([wallDefinition as never]);
      const a = p.addAssembly('wall', { length: 6000, studItem: aStud, ends: j.get('a')!.ends });
      const b = p.addAssembly('wall', { length: 3000, studItem: bStud, ends: j.get('b')!.ends });
      // the ids are made by the harness: point each end at the other's real id
      p.run({
        type: 'assembly.updateParams',
        payload: {
          id: a,
          patch: { ends: { ...j.get('a')!.ends, end: { ...j.get('a')!.ends.end, meets: b } } },
        },
      } as never);
      p.run({
        type: 'assembly.updateParams',
        payload: {
          id: b,
          patch: { ends: { ...j.get('b')!.ends, start: { ...j.get('b')!.ends.start, meets: a } } },
        },
      } as never);
      const r = p.resolve();
      const xs = (id: string) =>
        r.parts.filter((q) => q.assemblyId === id && q.id.includes('plates/bottom'));
      const ext = (id: string) => {
        const q = xs(id)[0]!;
        return [q.bbox.min.x, q.bbox.max.x];
      };
      return { a: ext(a), b: ext(b) };
    };
    const base = build('lumber.spf.2x4', 'lumber.spf.2x4');
    // making the butt wall 2x6 changes nothing about where it ends
    const bigB = build('lumber.spf.2x4', 'lumber.spf.2x6');
    expect(bigB.b[1]! - bigB.b[0]!).toBeCloseTo(base.b[1]! - base.b[0]!, 3);
    // making the through wall 2x6 moves the face the butt wall stops at, by half the difference (25.4 mm)
    const bigA = build('lumber.spf.2x6', 'lumber.spf.2x4');
    expect(base.b[1]! - base.b[0]! - (bigA.b[1]! - bigA.b[0]!)).toBeCloseTo(25.4, 1);
  });
  it('walls that do not touch stay free', () => {
    const j = joinWalls([
      { id: 'a', start: { x: 0, y: 0 }, end: { x: 1000, y: 0 } },
      { id: 'b', start: { x: 5000, y: 0 }, end: { x: 6000, y: 0 } },
    ]);
    expect(j.get('a')!.ends.end.kind).toBe('free');
  });

  it('three-stud corner is three studs in all; golden room framed with keys that survive a change of length', () => {
    const p = project([wallDefinition as never]);
    const j = joinWalls(rect);
    const ids = new Map<string, string>();
    for (const w of rect) {
      const wj = j.get(w.id)!;
      ids.set(
        w.id,
        p.addAssembly('wall', {
          length: Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y),
          ends: wj.ends,
          tees: wj.tees,
        }),
      );
    }
    const studsAt = (wallId: string, end: string) =>
      p
        .resolve()
        .parts.filter(
          (x) => x.id.startsWith(ids.get(wallId)!) && x.id.includes(`studs/corner/${end}/`),
        ).length;
    // corner w1-start/w4-end: w1 through (1 stud), w4 butt (2 studs): three in all
    expect(studsAt('w1', 'start') + studsAt('w4', 'end')).toBe(3);
    const before = p
      .resolve()
      .parts.filter((x) => x.id.startsWith(ids.get('w1')!))
      .map((x) => x.id.slice(ids.get('w1')!.length))
      .filter((k) => k.includes('corner') || k.includes('end'));
    p.run({
      type: 'assembly.updateParams',
      payload: { id: ids.get('w1')!, patch: { length: 6000 } },
    });
    const after = p
      .resolve()
      .parts.filter((x) => x.id.startsWith(ids.get('w1')!))
      .map((x) => x.id.slice(ids.get('w1')!.length));
    for (const k of before) expect(after).toContain(k);
  });

  it('through walls cover the corner; butt walls stop at its face', () => {
    const p = project([wallDefinition as never]);
    const through = p.addAssembly('wall', {
      length: 3000,
      ends: { start: { kind: 'through' }, end: { kind: 'free' } },
    });
    const butt = p.addAssembly('wall', {
      length: 3000,
      ends: { start: { kind: 'butt' }, end: { kind: 'free' } },
    });
    const r = p.resolve();
    const minX = (id: string) =>
      Math.min(
        ...r.parts
          .filter((x) => x.id.startsWith(id) && x.id.includes('plates/bottom'))
          .map((x) => x.bbox.min.x),
      );
    expect(minX(through)).toBeCloseTo(-44.45, 3);
    expect(minX(butt)).toBeCloseTo(44.45, 3);
  });

  it('california and ladder corners', () => {
    const p = project([wallDefinition as never]);
    const cal = p.addAssembly('wall', {
      length: 3000,
      ends: { start: { kind: 'through', style: 'california' }, end: { kind: 'free' } },
    });
    const lad = p.addAssembly('wall', {
      length: 3000,
      ends: { start: { kind: 'butt', style: 'ladder' }, end: { kind: 'free' } },
    });
    const roles = p.resolve().parts.map((x) => x.id);
    expect(roles.filter((k) => k.startsWith(cal) && k.includes('studs/corner/start/')).length).toBe(
      2,
    );
    expect(roles.some((k) => k.startsWith(lad) && k.includes('blocking/ladder/'))).toBe(true);
  });
});

describe('a sheet cut by an opening', () => {
  it('gives every piece its own role key', () => {
    const p = project([wallDefinition as never, openingDefinition as never]);
    const wall = p.addAssembly('wall', {
      length: 13411.2,
      layers: [
        { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior', orientation: 'vertical' },
      ],
    });
    // the openings of a real back wall: a slider to the floor, then two windows
    for (const [kind, offset, width, sillHeight, roughHeight] of [
      ['door', 12 * FT, 6 * FT, 0, 82 * IN],
      ['window', 26 * FT, 4 * FT, 36 * IN, 48 * IN],
      ['window', 36 * FT, 4 * FT, 36 * IN, 48 * IN],
    ] as const)
      p.addAssembly(
        'opening',
        { kind, offset, sillHeight, roughWidth: width, roughHeight },
        { host: { kind: 'assembly', assemblyId: wall } },
      );
    const r = p.resolve();
    expect(r.diagnostics.filter((d) => d.code === 'DUPLICATE_ROLE_KEY')).toEqual([]);
  });
});
