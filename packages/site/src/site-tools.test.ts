import { describe, expect, it } from 'vitest';
import { createTerrain } from './terrain';
import { cutFill } from './cut-fill';
import { buildableArea, setbackViolations } from './setbacks';
import { localHourToUtcMs, sunDirection, sunPosition } from './sun';
import { parseSurveyCsv } from './survey-csv';

const FT = 304.8;
const CUYD = 764_554_857.984;
const rect = (x0: number, y0: number, w: number, h: number) => ({
  outer: [
    { x: x0, y: y0 },
    { x: x0 + w, y: y0 },
    { x: x0 + w, y: y0 + h },
    { x: x0, y: y0 + h },
  ],
});

describe('sun position', () => {
  it('solstice noon at the equator on the prime meridian: about 66.6° up', () => {
    const s = sunPosition('2026-06-21T12:00:00Z', 0, 0);
    expect(s.elevation).toBeGreaterThan(65.6);
    expect(s.elevation).toBeLessThan(67.6);
  });
  it('solar noon in London at the summer solstice is about 62° up, due south', () => {
    // 12:01 UTC is solar noon at 0° longitude on 21 June (equation of time about -1.8 min)
    const s = sunPosition('2026-06-21T12:02:00Z', 51.4779, -0.0015);
    expect(s.elevation).toBeCloseTo(61.96, 0);
    expect(Math.abs(s.azimuth - 180)).toBeLessThan(1.5);
  });
  it('rises in the east and sets in the west; below the horizon at night', () => {
    const am = sunPosition('2026-03-20T06:00:00Z', 0, 0);
    expect(am.azimuth).toBeGreaterThan(80);
    expect(am.azimuth).toBeLessThan(100);
    const pm = sunPosition('2026-03-20T18:00:00Z', 0, 0);
    expect(pm.azimuth).toBeGreaterThan(260);
    expect(pm.azimuth).toBeLessThan(280);
    expect(sunPosition('2026-03-20T00:00:00Z', 0, 0).elevation).toBeLessThan(0);
  });
  it('a known winter value: Denver at noon local on 21 December is about 26° up', () => {
    const s = sunPosition('2026-12-21T19:00:00Z', 39.74, -104.99); // 12:00 MST
    expect(s.elevation).toBeGreaterThan(25.5);
    expect(s.elevation).toBeLessThan(27.5);
  });
  it('turns into a direction in the project frame, honouring true north', () => {
    const d = sunDirection({ azimuth: 90, elevation: 0 });
    expect(d.x).toBeCloseTo(1, 9);
    const rotated = sunDirection({ azimuth: 90, elevation: 0 }, Math.PI / 2);
    expect(rotated.y).toBeCloseTo(1, 9);
    expect(sunDirection({ azimuth: 0, elevation: 90 }).z).toBeCloseTo(1, 9);
    expect(() => sunPosition('nope', 0, 0)).toThrow();
  });
});

describe('cut and fill', () => {
  it('a 10 ft × 10 ft pad cut 1 ft into flat ground is 3.70 cu yd', () => {
    const ground = createTerrain({ kind: 'flat', elevation: 0 });
    const r = cutFill(ground, rect(0, 0, 10 * FT, 10 * FT), -1 * FT);
    expect(r.cut / CUYD).toBeCloseTo(3.7, 2);
    expect(r.fill).toBe(0);
    expect(r.area).toBeCloseTo((10 * FT) ** 2, 3);
  });
  it('a pad on a slope cuts the high side and fills the low side', () => {
    const slope = createTerrain({
      kind: 'plane',
      origin: { x: 0, y: 0, z: 0 },
      slopeX: 0.1,
      slopeY: 0,
    });
    const r = cutFill(slope, rect(0, 0, 4000, 1000), 200);
    // the ground is 0 at x = 0 and 400 at x = 4000: it crosses the pad at x = 2000
    expect(r.fill).toBeCloseTo(0.5 * 2000 * 200 * 1000, -4);
    expect(r.cut).toBeCloseTo(0.5 * 2000 * 200 * 1000, -4);
  });
  it('counts only the part of an edge cell inside the pad', () => {
    const ground = createTerrain({ kind: 'flat', elevation: 0 });
    const odd = cutFill(ground, rect(0, 0, 1010, 1010), -100, 300);
    expect(odd.cut).toBeCloseTo(1010 * 1010 * 100, 0);
  });
  it('a pad level with the ground is nothing', () => {
    const r = cutFill(createTerrain({ kind: 'flat', elevation: 50 }), rect(0, 0, 3000, 3000), 50);
    expect(r.cut + r.fill).toBe(0);
  });
});

describe('survey points from text', () => {
  it('reads x,y,z in feet, with a header and comments', () => {
    const r = parseSurveyCsv('x,y,z\n# a note\n0,0,100\n10, 20, 101.5\n');
    expect(r.points).toEqual([
      { x: 0, y: 0, z: 100 * FT },
      { x: 10 * FT, y: 20 * FT, z: 101.5 * FT },
    ]);
    expect(r.skipped).toEqual([]);
  });
  it('swaps to easting and northing when the header says northing first, and takes a point name column', () => {
    const r = parseSurveyCsv('Point,Northing,Easting,Elevation\nA1,200,100,50\nA2,210,110,51', 'm');
    expect(r.points[0]).toEqual({ x: 100000, y: 200000, z: 50000 });
    expect(r.points).toHaveLength(2);
  });
  it('accepts tabs and spaces, and says which lines it could not read', () => {
    const r = parseSurveyCsv('1\t2\t3\n4 5 6\nbad line\n7,8');
    expect(r.points).toHaveLength(2);
    expect(r.skipped.map((s) => s.line)).toEqual([3, 4]);
  });
});

describe('setbacks', () => {
  const lot = [
    { x: 0, y: 0 },
    { x: 30000, y: 0 },
    { x: 30000, y: 40000 },
    { x: 0, y: 40000 },
  ];
  it('takes a strip off each edge that has one', () => {
    const area = buildableArea(lot, [
      { edgeIndex: 0, distance: 5000 },
      { edgeIndex: 2, distance: 6000 },
    ]);
    expect(area).toHaveLength(1);
    const xs = area[0]!.outer.map((p) => p.y);
    expect(Math.min(...xs)).toBeCloseTo(5000, 3);
    expect(Math.max(...xs)).toBeCloseTo(34000, 3);
  });
  it('says which footprints cross into a setback, and by how much', () => {
    const inside = rect(10000, 10000, 5000, 5000);
    const crossing = rect(10000, 2000, 5000, 5000);
    const v = setbackViolations(
      lot,
      [{ edgeIndex: 0, distance: 5000 }],
      new Map([
        ['a', inside],
        ['b', crossing],
      ]),
    );
    expect([...v.keys()]).toEqual(['b']);
    expect(v.get('b')).toBeCloseTo(5000 * 3000, -2);
  });
  it('no setbacks, no violations; a lot with no corners has no buildable area', () => {
    expect(setbackViolations(lot, [], new Map([['x', rect(100, 100, 500, 500)]])).size).toBe(0);
    expect(buildableArea([{ x: 0, y: 0 }], [])).toEqual([]);
  });
});

describe('local time', () => {
  it('puts noon in Denver (zone -7) at 19:00 UTC, and the sun about 26° up in December', () => {
    const ms = localHourToUtcMs('2026-12-21', 12, -104.99);
    expect(new Date(ms).toISOString()).toBe('2026-12-21T19:00:00.000Z');
    expect(sunPosition(ms, 39.74, -104.99).elevation).toBeGreaterThan(25.5);
    expect(() => localHourToUtcMs('nope', 12, 0)).toThrow();
  });
});
