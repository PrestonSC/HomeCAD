import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { wallDefinition } from '../wall/generate';
import { openingDefinition } from '../opening/generate';
import { closetDefinition, stockFor } from './generate';

const IN = 25.4;
const FT = 304.8;
const LAYERS = [
  { kind: 'insulation', item: 'insulation.batt.r13', side: 'interior' },
  { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
  { kind: 'drywall', item: 'drywall.regular.1_2', side: 'exterior' },
];

const make = (params: Record<string, unknown>) => {
  const p = project([wallDefinition as never, closetDefinition as never]);
  const wall = p.addAssembly('wall', { length: 12 * FT, height: 8 * FT + 1, layers: LAYERS });
  const id = p.addAssembly('closet', params, { host: { kind: 'assembly', assemblyId: wall } });
  const r = p.resolve();
  const mine = r.parts.filter((x) => x.id.startsWith(`${id}#`));
  return { r, mine, roles: mine.map((x) => x.id.slice(id.length + 1)) };
};

describe('closet', () => {
  it('buys the stock length that covers the width: 48, 72 or 96 in, or several 96s', () => {
    expect(stockFor(40 * IN)).toEqual({ id: 48, pieces: 1 });
    expect(stockFor(60 * IN)).toEqual({ id: 72, pieces: 1 });
    expect(stockFor(96 * IN)).toEqual({ id: 96, pieces: 1 });
    expect(stockFor(120 * IN)).toEqual({ id: 96, pieces: 2 });
  });
  it('a 6 ft closet has one rod and one wire shelf, counted once each', () => {
    const m = make({ width: 72 * IN });
    expect(m.r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(m.mine.filter((x) => x.catalogItemId === 'closet.rod-72')).toHaveLength(1);
    expect(m.mine.filter((x) => x.catalogItemId === 'closet.wire-shelf-72')).toHaveLength(1);
    expect(m.roles.some((r) => r.startsWith('display/rod0-rod-'))).toBe(true);
  });
  it('the rod is at its height and the shelf above it', () => {
    const m = make({ width: 72 * IN, rodHeight: 66 * IN, shelfHeight: 84 * IN });
    const rod = m.mine.find((x) => /#display\/rod0-rod-/.test(x.id))!;
    expect(rod.bbox.max.z).toBeCloseTo(66 * IN, 0);
    const top = Math.max(
      ...m.mine.filter((x) => /#display\/shelf0-/.test(x.id)).map((x) => x.bbox.max.z),
    );
    expect(top).toBeCloseTo(84 * IN, 0);
  });
  it('a double-hang closet has two rods', () => {
    const m = make({ width: 48 * IN, doubleRod: true, shelfHeight: 88 * IN });
    expect(m.mine.filter((x) => /#rod\/\d$/.test(x.id))).toHaveLength(2);
  });
  it('wood shelves are 1x12 boards on 1x2 cleats, one set per shelf', () => {
    const m = make({ width: 60 * IN, shelfStyle: 'wood', depth: 24 * IN, extraShelves: 1 });
    expect(m.mine.filter((x) => x.catalogItemId === 'lumber.spf.1x12').length).toBe(6);
    expect(m.mine.filter((x) => x.catalogItemId === 'lumber.spf.1x2')).toHaveLength(6);
  });
  it('the closet is on the side of the wall it says', () => {
    const inside = make({ width: 48 * IN }).mine.find((x) => x.id.endsWith('#shelf/0'))!;
    const outside = make({ width: 48 * IN, side: 'exterior' }).mine.find((x) =>
      x.id.endsWith('#shelf/0'),
    )!;
    expect(inside.bbox.min.y).toBeGreaterThan(0);
    expect(outside.bbox.max.y).toBeLessThan(0);
  });
  it('warns about a shallow closet and errors on a shelf too close to the rod', () => {
    const m = make({ depth: 14 * IN, shelfHeight: 68 * IN });
    const codes = m.r.diagnostics.map((d) => d.code);
    expect(codes).toContain('CLOSET_TOO_SHALLOW');
    expect(codes).toContain('CLOSET_SHELF_TOO_LOW');
  });
});

describe('a built-in closet', () => {
  const m = make({ width: 72 * IN, depth: 24 * IN, shelfStyle: 'builtin', extraShelves: 1 });
  const find = (suffix: string) => m.mine.find((x) => x.id.endsWith(`#${suffix}`))!;
  it('has two sides, a back and fixed shelves of sheet goods, each counted', () => {
    expect(m.r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    for (const r of ['side/left', 'side/right', 'back', 'shelf/0', 'shelf/1'])
      expect(find(r).catalogItemId).toBe('sheet.plywood.sanded.3_4');
    expect(m.mine.some((x) => x.catalogItemId.startsWith('closet.wire-shelf'))).toBe(false);
  });
  it('the sides stand on the floor at each end and run front to back, up to the top shelf', () => {
    const l = find('side/left').bbox;
    const r = find('side/right').bbox;
    expect(l.min.z).toBeCloseTo(0, 0);
    expect(l.max.z).toBeCloseTo(84 * IN, 0);
    expect(l.max.x - l.min.x).toBeCloseTo(18.2562, 1);
    expect(l.max.y - l.min.y).toBeCloseTo(24 * IN, 0);
    expect(r.max.x - l.min.x).toBeCloseTo(72 * IN, 0);
  });
  it('the back is against the back wall and the shelves are between the sides and in front of it', () => {
    const b = find('back').bbox;
    const s = find('shelf/0').bbox;
    expect(b.max.y - b.min.y).toBeCloseTo(18.2562, 1);
    expect(b.max.x - b.min.x).toBeCloseTo(72 * IN - 2 * 18.2562, 0);
    expect(s.max.y).toBeLessThanOrEqual(b.min.y + 0.5);
    expect(s.max.z).toBeCloseTo(84 * IN, 0);
    expect(s.max.x - s.min.x).toBeCloseTo(72 * IN - 2 * 18.2562, 0);
  });
  it('on the other side of the wall the built-in is mirrored across it', () => {
    const o = make({ width: 72 * IN, shelfStyle: 'builtin', side: 'exterior' });
    const b = o.mine.find((x) => x.id.endsWith('#back'))!.bbox;
    expect(b.max.y).toBeLessThan(0);
  });
});

describe('a cased opening', () => {
  const make2 = (kind: string) => {
    const p = project([wallDefinition as never, openingDefinition as never]);
    const wall = p.addAssembly('wall', { length: 12 * FT, height: 8 * FT + 1, layers: LAYERS });
    const id = p.addAssembly(
      'opening',
      { kind, offset: 6 * FT, roughWidth: 60 * IN, roughHeight: 82 * IN },
      { host: { kind: 'assembly', assemblyId: wall } },
    );
    const r = p.resolve();
    return { r, id, wall, parts: r.parts };
  };
  const cased = make2('cased');
  it('is framed to the floor like a door, with no door in it', () => {
    const jack = cased.parts.find((x) => x.id.includes(`opening:${cased.id}/jack/l`))!;
    expect(jack.bbox.min.z).toBeLessThan(60); // stands on the floor plate level, not at a sill
    expect(cased.parts.some((x) => x.id.startsWith(`${cased.id}#fixture`))).toBe(false);
    expect(cased.parts.some((x) => x.id.includes('/sill'))).toBe(false);
  });
  it('still has casing, and the bottom plate stops at the opening', () => {
    expect(
      cased.parts.filter((x) => x.id.startsWith(`${cased.id}#trim/`)).length,
    ).toBeGreaterThanOrEqual(3);
    const door = make2('door');
    const plates = (m: typeof door) => m.parts.filter((x) => /plate\/bottom/.test(x.id)).length;
    expect(plates(cased)).toBe(plates(door));
  });
});

describe('a built-in with a toe kick', () => {
  const m = make({ width: 72 * IN, depth: 24 * IN, shelfStyle: 'builtin' });
  const find = (s: string) => m.mine.find((x) => x.id.endsWith(`#${s}`))!;
  it('has a bottom shelf on a kick board set back from the front', () => {
    const shelf = find('shelf/bottom').bbox;
    const kick = find('kick').bbox;
    expect(shelf.max.z).toBeCloseTo(4 * IN, 0);
    expect(kick.min.z).toBeCloseTo(0, 0);
    expect(kick.max.z).toBeCloseTo(4 * IN - 18.2562, 0);
    // the kick is back from the front edge of the shelf (the wall face is at y0, the front)
    const front = Math.min(shelf.min.y, kick.min.y);
    expect(kick.min.y - front).toBeGreaterThan(2 * IN);
  });
  it('no kick, no bottom shelf', () => {
    const none = make({ width: 72 * IN, shelfStyle: 'builtin', toeKick: 0 });
    expect(none.mine.some((x) => x.id.endsWith('#kick'))).toBe(false);
    expect(none.mine.some((x) => x.id.endsWith('#shelf/bottom'))).toBe(false);
  });
});

describe('built-in drawers', () => {
  const m = make({ width: 72 * IN, depth: 24 * IN, shelfStyle: 'builtin', drawers: 3 });
  const has = (s: string) => m.mine.some((x) => x.id.endsWith(`#${s}`));
  it('makes a front, two sides, a back and a bottom for each drawer, counted as sheets', () => {
    for (let i = 0; i < 3; i++)
      for (const part of ['front', 'left', 'right', 'back', 'bottom'])
        expect(has(`drawer/${i}/${part}`), `${i}/${part}`).toBe(true);
    expect(has('drawer/3/front')).toBe(false);
  });
  it('the fronts stack from the toe kick, each 8 in, flush with the closet front', () => {
    const f = (i: number) => m.mine.find((x) => x.id.endsWith(`#drawer/${i}/front`))!.bbox;
    expect(f(0).min.z).toBeCloseTo(4 * IN + 3, 0);
    expect(f(1).min.z - f(0).min.z).toBeCloseTo(8 * IN, 0);
    const shelfFront = m.mine.find((x) => x.id.endsWith('#shelf/bottom'))!.bbox.min.y;
    expect(f(0).min.y).toBeLessThanOrEqual(shelfFront + 0.5);
  });
  it('the box is inside: the sides are behind the front and shorter than it', () => {
    const f = m.mine.find((x) => x.id.endsWith('#drawer/0/front'))!.bbox;
    const s = m.mine.find((x) => x.id.endsWith('#drawer/0/left'))!.bbox;
    expect(s.min.y).toBeGreaterThanOrEqual(f.min.y);
    expect(s.max.z - s.min.z).toBeLessThan(f.max.z - f.min.z);
  });
  it('too many drawers for the shelf height warns', () => {
    const tall = make({
      shelfStyle: 'builtin',
      drawers: 5,
      shelfHeight: 46 * IN,
      rodHeight: 30 * IN,
    });
    expect(tall.r.diagnostics.map((d) => d.code)).toContain('CLOSET_DRAWERS_TOO_TALL');
  });
});

describe('built-in doors and hardware', () => {
  type Rules = { fastening?: { rules: Array<{ catalogItemId: string; value: number }> } };
  const rules = (m: ReturnType<typeof make>, role: string) =>
    (
      (m.mine.find((x) => x.id.endsWith(`#${role}`)) as unknown as Rules)?.fastening?.rules ?? []
    ).map((r) => [r.catalogItemId, r.value]);
  const m = make({ width: 72 * IN, depth: 24 * IN, shelfStyle: 'builtin', drawers: 2, doors: 2 });
  it('drawers count a pair of slides and a pull each', () => {
    expect(rules(m, 'drawer/0/front')).toEqual([
      ['cabinet.hardware.slide-full-18', 1],
      ['cabinet.hardware.pull-5-nickel', 1],
    ]);
  });
  it('doors sit beside the drawers, count two hinges and a pull, and are topped with a shelf', () => {
    const d0 = m.mine.find((x) => x.id.endsWith('#door/0'))!.bbox;
    const d1 = m.mine.find((x) => x.id.endsWith('#door/1'))!.bbox;
    const drawer = m.mine.find((x) => x.id.endsWith('#drawer/0/front'))!.bbox;
    expect(d0.min.x).toBeGreaterThanOrEqual(drawer.max.x - 0.5);
    expect(d1.min.x).toBeGreaterThan(d0.max.x - 0.5);
    expect(d0.max.z).toBeCloseTo(36 * IN - 1.5, 0);
    expect(rules(m, 'door/0')).toEqual([
      ['cabinet.hardware.hinge-concealed', 2],
      ['cabinet.hardware.pull-5-nickel', 1],
    ]);
    expect(m.mine.some((x) => x.id.endsWith('#shelf/doors-top'))).toBe(true);
  });
  it('wide doors warn, and a tall door takes three hinges', () => {
    const wide = make({ width: 72 * IN, shelfStyle: 'builtin', doors: 2 });
    expect(wide.r.diagnostics.map((d) => d.code)).toContain('CLOSET_DOOR_WIDE');
    const tall = make({ width: 72 * IN, shelfStyle: 'builtin', doors: 3, doorHeight: 60 * IN });
    expect(rules(tall, 'door/0')[0]).toEqual(['cabinet.hardware.hinge-concealed', 3]);
  });
});

describe('closet towers', () => {
  it('towers stand at the right end, each with a divider, shelves and a top, and the hanging space is narrower', () => {
    const plain = make({ width: 96 * IN, depth: 24 * IN, shelfStyle: 'builtin' });
    const at = (o: ReturnType<typeof make>, k: string) =>
      o.mine.find((x) => x.id.endsWith(`#${k}`))!;
    const m = make({
      width: 96 * IN,
      depth: 24 * IN,
      shelfStyle: 'builtin',
      towers: 2,
      towerWidth: 14 * IN,
      towerHeight: 72 * IN,
      towerShelves: 4,
    });
    for (const k of [0, 1]) {
      expect(m.roles).toContain(`tower/${k}/divider`);
      expect(m.roles).toContain(`tower/${k}/top`);
      expect(m.roles.filter((r) => r.startsWith(`tower/${k}/shelf/`))).toHaveLength(4 + 1);
    }
    // a tower is as tall as asked and 14 in wide
    const top = at(m, 'tower/0/top');
    expect(top.bbox.max.z).toBeCloseTo(72 * IN, 1);
    expect(top.bbox.max.x - top.bbox.min.x).toBeCloseTo(14 * IN, 1);
    // the main bay's fixed shelf is shorter by the towers
    const shelf = (o: typeof m) => at(o, 'shelf/0').bbox;
    const w = (b: { min: { x: number }; max: { x: number } }) => b.max.x - b.min.x;
    expect(w(shelf(plain)) - w(shelf(m))).toBeCloseTo(2 * (14 * IN + 18.2562), 0);
  });
});
