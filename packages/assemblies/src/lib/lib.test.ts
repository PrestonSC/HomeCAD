import { quatRotate } from '@homecad/core';
import { polygonArea } from '@homecad/geometry';
import { describe, expect, it } from 'vitest';
import { boardRuns, fillSheets } from './fill';
import { gridIndex, layoutOnCenter, placeLinear } from './layout';
import { DECK_JOIST_TABLE, maxSpan, nominalOf, spanGroupFor } from './span-tables';
import { stairCalc } from './stairs';
import { splitAtSupports, splitRun } from './stock';

const IN = 25.4;
const rect = (w: number, h: number) => ({
  outer: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ],
});

describe('layoutOnCenter', () => {
  it('16" O.C. on an 8\' line gives 7 members, the last at the end', () => {
    const p = layoutOnCenter(96 * IN, 16 * IN);
    expect(p).toHaveLength(7);
    expect(p[0]).toBe(0);
    expect(p.at(-1)).toBeCloseTo(96 * IN, 6);
  });
  it('adds an end member when the spacing does not divide the length, and not when told not to', () => {
    expect(layoutOnCenter(100, 30)).toEqual([0, 30, 60, 90, 100]);
    expect(layoutOnCenter(100, 30, { endMember: false })).toEqual([0, 30, 60, 90]);
    expect(layoutOnCenter(100, 30, { startOffset: 15 })).toEqual([15, 45, 75, 100]);
  });
  it('lengthening a run keeps the grid indexes of what is already there', () => {
    expect(layoutOnCenter(100, 30, { endMember: false }).map((x) => gridIndex(x, 30))).toEqual([
      0, 1, 2, 3,
    ]);
    expect(layoutOnCenter(130, 30, { endMember: false }).map((x) => gridIndex(x, 30))).toEqual([
      0, 1, 2, 3, 4,
    ]);
  });
  it('refuses a spacing that is not positive', () => {
    expect(() => layoutOnCenter(100, 0)).toThrow();
  });
});

describe('placeLinear', () => {
  it('runs the part along the line, wide face level, and reports the length', () => {
    const { transform, length } = placeLinear({ x: 0, y: 0, z: 0 }, { x: 0, y: 1000, z: 0 });
    expect(length).toBe(1000);
    const x = quatRotate(transform.rotation, { x: 1, y: 0, z: 0 });
    const y = quatRotate(transform.rotation, { x: 0, y: 1, z: 0 });
    expect([x.x, x.y, x.z].map((n) => Math.round(n * 1e6) / 1e6)).toEqual([0, 1, 0]);
    expect(Math.abs(quatRotate(transform.rotation, { x: 0, y: 0, z: 1 }).z)).toBeCloseTo(1, 6);
    expect(Math.abs(y.z)).toBeCloseTo(0, 6);
  });
  it('rolls a joist onto its edge', () => {
    const { transform } = placeLinear(
      { x: 0, y: 0, z: 0 },
      { x: 1000, y: 0, z: 0 },
      { roll: Math.PI / 2 },
    );
    const wide = quatRotate(transform.rotation, { x: 0, y: 1, z: 0 });
    expect(Math.abs(wide.z)).toBeCloseTo(1, 6);
  });
  it('stands a post up', () => {
    const { transform, length } = placeLinear({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 900 });
    expect(length).toBe(900);
    expect(quatRotate(transform.rotation, { x: 1, y: 0, z: 0 }).z).toBeCloseTo(1, 6);
  });
  it('refuses two equal points', () => {
    expect(() => placeLinear({ x: 1, y: 1, z: 1 }, { x: 1, y: 1, z: 1 })).toThrow();
  });
});

describe('stairCalc', () => {
  it('30" rise: 4 risers of 7-1/2" and 3 treads', () => {
    const s = stairCalc(30 * IN, 7.75 * IN, 10 * IN);
    expect(s.risers).toBe(4);
    expect(s.treads).toBe(3);
    expect(s.riser / IN).toBeCloseTo(7.5, 6);
    expect(s.totalRun / IN).toBeCloseTo(30, 6);
  });
  it('a rise of exactly one maximum riser is one riser', () => {
    expect(stairCalc(7.75 * IN, 7.75 * IN, 10 * IN).risers).toBe(1);
    expect(stairCalc(7.76 * IN, 7.75 * IN, 10 * IN).risers).toBe(2);
  });
  it('refuses nonsense', () => {
    expect(() => stairCalc(0, 1, 1)).toThrow();
  });
});

describe('boardRuns', () => {
  it('rows of boards across a rectangle, each the full width', () => {
    const runs = boardRuns(rect(4000, 1000), { width: 140, gap: 6 });
    expect(runs.length).toBe(Math.ceil(1000 / 146));
    expect(runs[0]!.a.y).toBeCloseTo(70, 6);
    expect(runs.every((r) => Math.abs(r.b.x - r.a.x - 4000) < 1)).toBe(true);
  });
  it('splits a row around a notch', () => {
    const l = {
      outer: [
        { x: 0, y: 0 },
        { x: 3000, y: 0 },
        { x: 3000, y: 1000 },
        { x: 2000, y: 1000 },
        { x: 2000, y: 500 },
        { x: 1000, y: 500 },
        { x: 1000, y: 1000 },
        { x: 0, y: 1000 },
      ],
    };
    const top = boardRuns(l, { width: 140, gap: 6 }).filter((r) => r.a.y > 600);
    expect(top.some((r) => r.seg === 1)).toBe(true);
  });
  it('diagonal boards still cover the region', () => {
    const runs = boardRuns(rect(2000, 2000), { width: 140, gap: 6, angle: Math.PI / 4 });
    expect(runs.length).toBeGreaterThan(15);
    const total = runs.reduce((s, r) => s + Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y) * 140, 0);
    expect(total / (2000 * 2000)).toBeGreaterThan(0.9);
    expect(total / (2000 * 2000)).toBeLessThan(1.0);
  });
});

describe('fillSheets', () => {
  it('a 10 ft × 10 ft area takes 2 × 2 sheets of 4 × 8, the pieces adding up to the area', () => {
    const cells = fillSheets(rect(120 * IN, 120 * IN), { width: 48 * IN, length: 96 * IN });
    expect(cells).toHaveLength(6);
    expect(cells.filter((c) => c.full)).toHaveLength(2);
    expect(cells.reduce((s, c) => s + polygonArea(c.outline), 0)).toBeCloseTo(
      120 * IN * 120 * IN,
      0,
    );
  });
  it('staggers alternate rows', () => {
    const plain = fillSheets(rect(4000, 4000), { width: 1220, length: 2440 });
    const stag = fillSheets(rect(4000, 4000), { width: 1220, length: 2440 }, { stagger: true });
    expect(stag.length).toBeGreaterThanOrEqual(plain.length);
    expect(stag.reduce((s, c) => s + polygonArea(c.outline), 0)).toBeCloseTo(4000 * 4000, 0);
  });
});

describe('span tables', () => {
  it('say where they come from and that they are unverified', () => {
    expect(DECK_JOIST_TABLE.source).toMatch(/R507/);
    expect(DECK_JOIST_TABLE.verified).toBe(false);
  });
  it('look a span up by species group, size and spacing', () => {
    expect(spanGroupFor('pt-lumber.gc.2x8')).toBe('southern-pine');
    expect(spanGroupFor('lumber.spf.2x8')).toBe('dfl-hem-fir-spf');
    expect(nominalOf('pt-lumber.gc.2x10')).toBe('2x10');
    expect(maxSpan(DECK_JOIST_TABLE, 'southern-pine', '2x8', 16 * IN)).toBe(3607);
    expect(maxSpan(DECK_JOIST_TABLE, 'southern-pine', '2x8', 12 * IN)).toBe(3988);
    // between listed spacings the wider one governs
    expect(maxSpan(DECK_JOIST_TABLE, 'southern-pine', '2x8', 20 * IN)).toBe(2997);
    expect(maxSpan(DECK_JOIST_TABLE, 'southern-pine', '2x8', 30 * IN)).toBeUndefined();
    expect(maxSpan(DECK_JOIST_TABLE, 'southern-pine', '4x4', 16 * IN)).toBeUndefined();
  });
  it('spans get shorter as spacing widens and longer as joists get deeper', () => {
    for (const g of Object.values(DECK_JOIST_TABLE.groups)) {
      for (const row of Object.values(g.spans))
        expect(row['12']! > row['16']! && row['16']! > row['24']!).toBe(true);
      const sizes = ['2x6', '2x8', '2x10', '2x12'].map((s) => g.spans[s]!['16']!);
      expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
    }
  });
});

describe('splitting runs', () => {
  it('a run that fits is one piece; shift is ignored', () => {
    expect(splitAtSupports(1000, [500], 1200, 400).pieces).toEqual([[0, 1000]]);
  });
  it('breaks at the farthest support within reach, and counts breaks with nothing to rest on', () => {
    expect(splitAtSupports(3000, [400, 800, 1200, 1600, 2000, 2400], 1700)).toEqual({
      pieces: [
        [0, 1600],
        [1600, 3000],
      ],
      unsupported: 0,
    });
    expect(splitAtSupports(3000, [], 1700)).toEqual({
      pieces: [
        [0, 1700],
        [1700, 3000],
      ],
      unsupported: 1,
    });
  });
  it('shift shortens the first piece so neighbouring runs break in different places', () => {
    const a = splitAtSupports(3000, [400, 800, 1200, 1600, 2000, 2400], 1700, 0).pieces[0]![1];
    const b = splitAtSupports(3000, [400, 800, 1200, 1600, 2000, 2400], 1700, 500).pieces[0]![1];
    expect(b).toBeLessThan(a);
  });
  it('splitRun overlaps pieces by the lap', () => {
    expect(splitRun(1000, 600, 100)).toEqual([
      [0, 600],
      [500, 1000],
    ]);
    expect(splitRun(500, 600)).toEqual([[0, 500]]);
  });
});
