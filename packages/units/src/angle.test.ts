import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  formatAngle,
  formatPercentSlope,
  formatPitch,
  parseAngle,
  parsePitch,
  slopeToAngle,
} from './angle';
import { RAD_PER_DEG } from './constants';

const deg = (d: number) => d * RAD_PER_DEG;

describe('parseAngle', () => {
  it.each([
    ['45', 45],
    ['45°', 45],
    ['45 deg', 45],
    ['45deg', 45],
    ['45 degrees', 45],
    ['-30', -30],
    ['+30', 30],
    ['0', 0],
    ['.5', 0.5],
    ['12.25°', 12.25],
    ["12°30'", 12.5],
    ['12°30\'15"', 12 + 30 / 60 + 15 / 3600],
    ['12° 30\' 15"', 12 + 30 / 60 + 15 / 3600],
    ["-12°30'", -12.5],
    ["12deg30'", 12.5],
    ['90', 90],
    ['360', 360],
  ])('%s -> %d°', (input, expectedDeg) => {
    const r = parseAngle(input);
    expect(r.ok, input).toBe(true);
    if (r.ok) expect(r.value).toBeCloseTo(deg(expectedDeg), 10);
  });

  it('parses radians', () => {
    expect(parseAngle('1.5 rad')).toEqual({ ok: true, value: 1.5 });
    expect(parseAngle('-2rad')).toEqual({ ok: true, value: -2 });
    expect(parseAngle('0.5 radians')).toEqual({ ok: true, value: 0.5 });
  });

  it('honors defaultUnit for bare numbers', () => {
    expect(parseAngle('1.5', { defaultUnit: 'rad' })).toEqual({ ok: true, value: 1.5 });
    const r = parseAngle('90', { defaultUnit: 'deg' });
    expect(r.ok && r.value).toBeCloseTo(Math.PI / 2, 12);
  });

  it.each(['', '  ', 'abc', '12°x', '1 2 3', '°', '12°30"', 'rad'])('rejects %j', (input) => {
    expect(parseAngle(input).ok).toBe(false);
  });
});

describe('formatAngle', () => {
  it.each([
    [deg(45), {}, '45°'],
    [deg(12.345), {}, '12.35°'],
    [deg(12.345), { decimals: 1 }, '12.3°'],
    [deg(-30), {}, '-30°'],
    [0, {}, '0°'],
    [1.5, { unit: 'rad' as const }, '1.5 rad'],
    [deg(12.5), { unit: 'dms' as const }, `12°30'0"`],
    [deg(12 + 30 / 60 + 15 / 3600), { unit: 'dms' as const }, `12°30'15"`],
    [deg(-0.5), { unit: 'dms' as const }, `-0°30'0"`],
    [deg(59.9999999), { unit: 'dms' as const }, `60°0'0"`], // carries cleanly
    [deg(-0.00001), { unit: 'dms' as const }, `0°0'0"`], // no negative zero
  ])('%d %j -> %s', (rad, opts, expected) => {
    expect(formatAngle(rad, opts)).toBe(expected);
  });

  it('round-trips through degrees', () => {
    fc.assert(
      fc.property(fc.double({ min: -360, max: 360, noNaN: true }), (d) => {
        const r = parseAngle(formatAngle(deg(d), { decimals: 6 }));
        expect(r.ok && Math.abs(r.value - deg(d))).toBeLessThan(1e-6);
      }),
    );
  });
  it('round-trips through DMS to within a second', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 359, noNaN: true }), (d) => {
        const r = parseAngle(formatAngle(deg(d), { unit: 'dms' }));
        expect(r.ok && Math.abs(r.value - deg(d))).toBeLessThanOrEqual(deg(0.5 / 3600) + 1e-12);
      }),
    );
  });
});

describe('roof pitch and slope', () => {
  it.each([
    ['6/12', Math.atan(0.5)],
    ['6:12', Math.atan(0.5)],
    ['6 in 12', Math.atan(0.5)],
    ['6 / 12', Math.atan(0.5)],
    ['12/12', Math.PI / 4],
    ['4.5/12', Math.atan(0.375)],
    ['0/12', 0],
    ['6', Math.atan(0.5)],
    ['50%', Math.atan(0.5)],
    ['2%', Math.atan(0.02)],
    ['100 %', Math.PI / 4],
    ['26.565°', deg(26.565)],
    ['1 rad', 1],
    ['3/4', Math.atan(0.75)], // rise/run with run = 4
  ])('%s', (input, expectedRad) => {
    const r = parsePitch(input);
    expect(r.ok, input).toBe(true);
    if (r.ok) expect(r.value).toBeCloseTo(expectedRad, 9);
  });

  it('honors a custom run', () => {
    const r = parsePitch('3', { run: 10 });
    expect(r.ok && r.value).toBeCloseTo(Math.atan(0.3), 12);
  });

  it.each(['', 'abc', '6/0', '6/12/3', '%', '-6/12'])('rejects %j', (input) => {
    expect(parsePitch(input).ok).toBe(false);
  });

  it.each([
    [Math.atan(0.5), {}, '6/12'],
    [Math.atan(0.375), {}, '4.5/12'],
    [Math.atan(1), {}, '12/12'],
    [Math.atan(0.5), { run: 10 }, '5/10'],
    [0, {}, '0/12'],
    [Math.PI / 2, {}, '90°'],
  ])('formatPitch %d %j -> %s', (rad, opts, expected) => {
    expect(formatPitch(rad, opts)).toBe(expected);
  });

  it('pitch round-trips', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 24, noNaN: true }), (rise) => {
        const rad = Math.atan(rise / 12);
        const r = parsePitch(formatPitch(rad, { decimals: 6 }));
        expect(r.ok && Math.abs(r.value - rad)).toBeLessThan(1e-6);
      }),
    );
  });

  it('percent slope and slopeToAngle', () => {
    expect(formatPercentSlope(Math.atan(0.02))).toBe('2%');
    expect(formatPercentSlope(Math.atan(0.0333), 2)).toBe('3.33%');
    expect(slopeToAngle(1)).toBeCloseTo(Math.PI / 4, 12);
  });
});
