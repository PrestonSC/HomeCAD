import { describe, expect, it } from 'vitest';
import {
  MM2_PER_ACRE,
  MM2_PER_SQFT,
  MM3_PER_CUFT,
  MM3_PER_CUYD,
  MM3_PER_US_GALLON,
  MM_PER_FOOT,
  MM_PER_INCH,
} from './constants';
import { formatArea, formatVolume, pickAreaUnit, pickVolumeUnit } from './area-volume';

describe('constants are exact', () => {
  it('derives areas and volumes from the foot/inch', () => {
    expect(MM2_PER_SQFT).toBeCloseTo(92903.04, 6);
    expect(MM3_PER_CUFT).toBeCloseTo(28_316_846.592, 3);
    expect(MM3_PER_CUYD).toBeCloseTo(764_554_857.984, 3);
    expect(MM3_PER_US_GALLON).toBeCloseTo(3_785_411.784, 3);
    expect(MM2_PER_ACRE).toBeCloseTo(4_046_856_422.4, 1);
    expect(MM_PER_FOOT).toBeCloseTo(12 * MM_PER_INCH, 9);
  });
});

describe('formatArea', () => {
  it.each([
    [144 * MM2_PER_SQFT, {}, '144 sq ft'],
    [0.5 * MM2_PER_SQFT, {}, '72 sq in'],
    [1234.5678 * MM2_PER_SQFT, {}, '1,234.57 sq ft'],
    [1234.5678 * MM2_PER_SQFT, { decimals: 0 }, '1,235 sq ft'],
    [MM2_PER_ACRE, {}, '1 acres'],
    [2.5 * MM2_PER_ACRE, {}, '2.5 acres'],
    [100 * MM2_PER_SQFT, { unit: 'sqyd' as const }, '11.11 sq yd'],
    [100 * MM2_PER_SQFT, { unit: 'sqm' as const }, '9.29 m²'],
    [5_000_000, { system: 'metric' as const }, '5 m²'],
    [25_000_000_000, { system: 'metric' as const }, '2.5 ha'],
    [0, {}, '0 sq in'],
    [-10 * MM2_PER_SQFT, {}, '-10 sq ft'],
  ])('%d %j -> %s', (mm2, opts, expected) => {
    expect(formatArea(mm2, opts)).toBe(expected);
  });
  it('picks units by magnitude', () => {
    expect(pickAreaUnit(1, 'imperial')).toBe('sqin');
    expect(pickAreaUnit(MM2_PER_SQFT, 'imperial')).toBe('sqft');
    expect(pickAreaUnit(MM2_PER_ACRE, 'imperial')).toBe('acre');
    expect(pickAreaUnit(1, 'metric')).toBe('sqm');
  });
});

describe('formatVolume', () => {
  it.each([
    [1.85 * MM3_PER_CUYD, {}, '1.85 cu yd'],
    [10 * MM3_PER_CUFT, {}, '10 cu ft'],
    [0.5 * MM3_PER_CUFT, {}, '864 cu in'],
    [22_000 * MM3_PER_US_GALLON, { unit: 'gal' as const }, '22,000 gal'],
    [1 * MM3_PER_CUYD, { unit: 'cuft' as const }, '27 cu ft'],
    [2_000_000, { system: 'metric' as const }, '2 L'],
    [3_000_000_000, { system: 'metric' as const }, '3 m³'],
    [MM3_PER_CUFT, { unit: 'l' as const }, '28.32 L'],
    [MM3_PER_CUFT, { unit: 'm3' as const, decimals: 4 }, '0.0283 m³'],
  ])('%d %j -> %s', (mm3, opts, expected) => {
    expect(formatVolume(mm3, opts)).toBe(expected);
  });
  it('picks units by magnitude', () => {
    expect(pickVolumeUnit(1, 'imperial')).toBe('cuin');
    expect(pickVolumeUnit(MM3_PER_CUFT, 'imperial')).toBe('cuft');
    expect(pickVolumeUnit(MM3_PER_CUYD, 'imperial')).toBe('cuyd');
    expect(pickVolumeUnit(1, 'metric')).toBe('l');
    expect(pickVolumeUnit(5e9, 'metric')).toBe('m3');
  });
});
