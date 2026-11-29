import { describe, expect, it } from 'vitest';
import type { SurveyCall } from '@homecad/core';
import { azimuth, formatBearing, parseBearing, parseCall, traverse } from './survey';

const FT = 304.8;
const bearing = (s: string) => {
  const r = parseBearing(s);
  if (!r.ok) throw new Error(r.message);
  return r.bearing;
};
const call = (s: string) => {
  const r = parseCall(s);
  if (!r.ok) throw new Error(r.message);
  return r.call;
};

describe('bearings', () => {
  it('reads the usual plat notations', () => {
    expect(bearing('N12-30-15E')).toEqual({ ns: 'N', deg: 12, min: 30, sec: 15, ew: 'E' });
    expect(bearing(`N 12°30'15" E`)).toEqual({ ns: 'N', deg: 12, min: 30, sec: 15, ew: 'E' });
    expect(bearing('S 45° W')).toEqual({ ns: 'S', deg: 45, min: 0, sec: 0, ew: 'W' });
    expect(bearing('s45w')).toEqual({ ns: 'S', deg: 45, min: 0, sec: 0, ew: 'W' });
    expect(bearing('N45.5E')).toMatchObject({ deg: 45, min: 30 });
    expect(bearing('N90E')).toMatchObject({ deg: 90 });
  });
  it('refuses nonsense', () => {
    for (const bad of ['N100E', 'X12E', 'N12', 'N 12-61-00 E', 'N90-30-00E', ''])
      expect(parseBearing(bad).ok).toBe(false);
  });
  it('turns a bearing into an azimuth from north, clockwise', () => {
    const deg = (s: string) => (azimuth(bearing(s)) * 180) / Math.PI;
    expect(deg('N0E')).toBeCloseTo(0);
    expect(deg('N90E')).toBeCloseTo(90);
    expect(deg('S0E')).toBeCloseTo(180);
    expect(deg('S45W')).toBeCloseTo(225);
    expect(deg('N45W')).toBeCloseTo(315);
    expect(deg('S10-30-00E')).toBeCloseTo(169.5);
  });
  it('prints one back', () => {
    expect(formatBearing(bearing('N12-30-15E'))).toBe(`N 12°30'15" E`);
  });
});

describe('calls', () => {
  it('reads a line with its distance in feet, metres or inches', () => {
    expect(call(`N12-30-15E 125.40'`)).toMatchObject({
      kind: 'line',
      distance: expect.closeTo(125.4 * FT, 6),
    });
    expect(call('S 45° W 100.00 ft')).toMatchObject({ distance: 100 * FT });
    expect(call('N0E 30 m')).toMatchObject({ distance: 30000 });
    expect(call('N0E 24"').distance).toBeCloseTo(609.6, 9);
    expect(call('N0E 10')).toMatchObject({ distance: 10 * FT }); // bare numbers are feet
  });
  it('reads a curve by arc length or by chord', () => {
    expect(call(`CURVE R=100' L=50' RIGHT`)).toMatchObject({
      kind: 'curve',
      curve: { radius: 100 * FT, arcLength: 50 * FT, direction: 'R' },
    });
    const c = call(`C R=100' CH=49.5' N10E LEFT`);
    expect(c.curve).toMatchObject({
      direction: 'L',
      chordLength: 49.5 * FT,
      chordBearing: { deg: 10 },
    });
  });
  it('says what is wrong', () => {
    expect(parseCall('hello').ok).toBe(false);
    expect(parseCall('N12E abc').ok).toBe(false);
    expect(parseCall('CURVE R=100').ok).toBe(false);
  });
});

describe('traverse', () => {
  const lot = (calls: string[]): SurveyCall[] => calls.map(call);

  it('a clean four-call lot closes to well under 0.01 ft', () => {
    const t = traverse(lot([`N0E 150'`, `N90E 100'`, `S0E 150'`, `S90W 100'`]));
    expect(t.closureError).toBeLessThan(0.01 * FT);
    expect(t.polygon).toHaveLength(4);
    expect(t.polygon[2]!.x).toBeCloseTo(100 * FT, 3);
    expect(t.polygon[2]!.y).toBeCloseTo(150 * FT, 3);
    expect(t.perimeter).toBeCloseTo(500 * FT, 6);
  });

  it('a real-style plat of six calls and a curve, written with seconds', () => {
    // a lot with a slanted front and a curved corner; the last call is computed to close it
    const first = lot([
      `N 02-15-30 E 118.40'`,
      `N 87-44-30 E 62.10'`,
      `CURVE R=25' CH=35.36' S 47-44-30 E RIGHT`,
      `S 02-15-30 W 96.00'`,
    ]);
    const t0 = traverse(first);
    const back = t0.polygon.at(-1)!;
    // close with a line from the last corner back to the start
    const dx = -back.x;
    const dy = -back.y;
    const dist = Math.hypot(dx, dy);
    const az = (Math.atan2(dx, dy) * 180) / Math.PI; // from north, clockwise
    const ns = Math.abs(az) < 90 ? 'N' : 'S';
    const ang = ns === 'N' ? Math.abs(az) : 180 - Math.abs(az);
    const ew = az >= 0 ? 'E' : 'W';
    const d = Math.floor(ang);
    const m = Math.floor((ang - d) * 60);
    const s = ((ang - d) * 60 - m) * 60;
    const closing = call(`${ns}${d}-${m}-${s.toFixed(2)}${ew} ${(dist / FT).toFixed(4)}'`);
    const t = traverse([...first, closing]);
    expect(t.closureError).toBeLessThan(0.01 * FT);
    expect(t.polygon.length).toBeGreaterThan(5); // the arc adds points
    expect(t.precisionRatio).toBeGreaterThan(5000);
  });

  it('measures how badly a sloppy plat misses, as a ratio', () => {
    const t = traverse(lot([`N0E 150'`, `N90E 100'`, `S0E 149.5'`, `S90W 100'`]));
    expect(t.closureError).toBeCloseTo(0.5 * FT, 3);
    expect(t.precisionRatio).toBeCloseTo(499.5 / 0.5, 0);
    expect(t.polygon).toHaveLength(4);
  });

  it('an exact closure has an infinite ratio', () => {
    expect(
      traverse(lot([`N0E 10'`, `N90E 10'`, `S0E 10'`, `S90W 10'`])).precisionRatio,
    ).toBeGreaterThan(1e6);
  });

  it('starts from the point of beginning', () => {
    const t = traverse(lot([`N90E 10'`, `S0E 10'`, `S90W 10'`, `N0E 10'`]), { x: 1000, y: 2000 });
    expect(t.polygon[0]).toEqual({ x: 1000, y: 2000 });
  });

  it('a curve to the right turns right', () => {
    const t = traverse([call(`CURVE R=100' L=157.08' RIGHT`)]); // a quarter turn starting north
    const end = t.polygon.at(-1)!;
    expect(end.x).toBeGreaterThan(0);
    expect(end.y).toBeGreaterThan(0);
    expect(end.x).toBeCloseTo(100 * FT * (1 - Math.cos(Math.PI / 2)), -1);
  });
});
