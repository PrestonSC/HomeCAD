import { describe, expect, it } from 'vitest';
import { err, ok, unwrap } from './result';
import {
  EPS_ANGLE,
  EPS_LENGTH,
  MM_PER_FOOT,
  MM_PER_INCH,
  feet,
  feetInches,
  inches,
  toFeet,
  toInches,
} from './constants';

describe('length helpers', () => {
  it('converts between mm, inches and feet', () => {
    expect(inches(2)).toBe(2 * MM_PER_INCH);
    expect(feet(2)).toBe(2 * MM_PER_FOOT);
    expect(feetInches(8, 1.5)).toBeCloseTo(8 * 304.8 + 38.1, 9);
    expect(toInches(feet(1))).toBeCloseTo(12, 12);
    expect(toFeet(inches(24))).toBeCloseTo(2, 12);
  });
  it('exposes ADR-0003 tolerances', () => {
    expect(EPS_LENGTH).toBe(0.01);
    expect(EPS_ANGLE).toBe(1e-6);
  });
});

describe('Result', () => {
  it('unwraps ok values and throws on errors', () => {
    expect(unwrap(ok(3))).toBe(3);
    expect(() => unwrap(err({ message: 'bad', position: 7 }))).toThrow('bad (at 7)');
  });
});
