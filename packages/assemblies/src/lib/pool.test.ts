import { describe, expect, it } from 'vitest';
import { bboxOf, depthAt, rectangleRing, volumeBelow, widthAt, wettedArea } from './pool';

const FT = 304.8;
const profile = { shallow: 3.5 * FT, deep: 8 * FT, breakAt: 0.4, transitionLength: 12 * FT };

describe('depth profile', () => {
  const L = 32 * FT;
  it('is shallow, slopes, then is deep', () => {
    expect(depthAt(profile, L, 0)).toBeCloseTo(3.5 * FT);
    expect(depthAt(profile, L, 0.4 * L)).toBeCloseTo(3.5 * FT);
    expect(depthAt(profile, L, 0.4 * L + 6 * FT)).toBeCloseTo(5.75 * FT);
    expect(depthAt(profile, L, L)).toBeCloseTo(8 * FT);
  });
});

describe('rings', () => {
  it('a rectangle has its width everywhere', () => {
    const r = rectangleRing(32 * FT, 16 * FT);
    expect(widthAt(r, 5 * FT)).toBeCloseTo(16 * FT);
    expect(bboxOf(r)).toEqual({ x0: 0, y0: 0, x1: 32 * FT, y1: 16 * FT });
  });
  it('rounded corners narrow the ends only', () => {
    const r = rectangleRing(32 * FT, 16 * FT, 3 * FT);
    expect(widthAt(r, 16 * FT)).toBeCloseTo(16 * FT, 0);
    expect(widthAt(r, 5)).toBeLessThan(16 * FT - 2 * 2.5 * FT);
  });
});

describe('volumes', () => {
  it('16 ft × 32 ft, 3.5–8 ft: water is the analytic volume of the profile', () => {
    const L = 32 * FT;
    const W = 16 * FT;
    const ring = rectangleRing(L, W);
    // area under the depth profile along the length, in ft²: 3.5×12.8 + (3.5+8)/2×12 + 8×7.2 = 171.4
    const analytic = (171.4 - 0.5 * 32) * 16 * FT ** 3; // minus the 6" the water stands below the coping
    const numeric = volumeBelow(ring, (x) => depthAt(profile, L, x) - 0.5 * FT);
    expect(Math.abs(numeric - analytic) / analytic).toBeLessThan(0.001);
    // about 18 600 US gallons
    const gallons = analytic / 3_785_411.784;
    expect(gallons).toBeGreaterThan(18_500);
    expect(gallons).toBeLessThan(18_700);
  });
  it('wetted area is the floor on the slope plus the walls to the waterline', () => {
    const L = 8 * FT;
    const W = 4 * FT;
    const flat = { shallow: 4 * FT, deep: 4 * FT, breakAt: 0, transitionLength: 0 };
    const a = wettedArea(rectangleRing(L, W), (x) => depthAt(flat, L, x), 0.5 * FT);
    expect(a / FT ** 2).toBeCloseTo(8 * 4 + 2 * (8 + 4) * 3.5, 1);
  });
});
