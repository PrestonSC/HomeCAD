import { describe, expect, it } from 'vitest';
import { GRID_LEVELS, GRID_FRAGMENT, GRID_VERTEX, gridSpacing, pixelsPerMm } from './grid';

describe('gridSpacing', () => {
  it('picks the finest level that is still readable', () => {
    // 0.1 px per mm: 100 mm = 10 px (too tight), 1 m = 100 px (fine)
    expect(gridSpacing(0.1, 'metric', 14)).toEqual({ minor: 1_000, major: 10_000 });
    expect(gridSpacing(1, 'metric')).toEqual({ minor: 100, major: 1_000 }); // 10 mm = 10 px < 14; 100 mm = 100 px
  });
  it('zooming in gives finer lines, zooming out gives coarser ones', () => {
    const levels = [0.01, 0.1, 1, 10].map((p) => gridSpacing(p, 'metric').minor);
    expect(levels).toEqual([...levels].sort((a, b) => b - a)); // more px per mm => smaller spacing
    expect(new Set(levels).size).toBeGreaterThan(2);
  });
  it('imperial uses inches, feet and 10-foot steps', () => {
    expect(gridSpacing(2, 'imperial', 14)).toEqual({ minor: 25.4, major: 304.8 }); // 1 in = 50.8 px
    expect(gridSpacing(0.1, 'imperial', 14)).toEqual({ minor: 304.8, major: 3_048 }); // 1 ft = 30.5 px
    expect(gridSpacing(0.02, 'imperial', 14)).toEqual({ minor: 3_048, major: 30_480 });
  });
  it('the minor spacing is never closer than the minimum, whenever a level can satisfy it', () => {
    for (const system of ['metric', 'imperial'] as const) {
      for (const ppm of [0.0005, 0.003, 0.02, 0.15, 1, 8]) {
        const { minor } = gridSpacing(ppm, system, 14);
        const biggest = GRID_LEVELS[system][GRID_LEVELS[system].length - 1]!;
        if (minor !== biggest) expect(minor * ppm).toBeGreaterThanOrEqual(14);
      }
    }
  });
  it('the major lines are always a coarser level than the minor ones', () => {
    for (const system of ['metric', 'imperial'] as const)
      for (const ppm of [0.00001, 0.01, 1, 100])
        expect(gridSpacing(ppm, system).major).toBeGreaterThan(gridSpacing(ppm, system).minor);
  });
  it('very zoomed out stays on the coarsest levels instead of failing', () => {
    expect(gridSpacing(1e-9, 'metric').minor).toBe(1_000_000);
    expect(Number.isFinite(gridSpacing(1e-9, 'imperial').major)).toBe(true);
  });
  it('levels are strictly increasing round numbers', () => {
    for (const levels of Object.values(GRID_LEVELS))
      expect([...levels].sort((a, b) => a - b)).toEqual([...levels]);
    expect(GRID_LEVELS.imperial[0]).toBeCloseTo(25.4, 9);
    expect(GRID_LEVELS.imperial[1]).toBeCloseTo(304.8, 9);
  });
  it('pixelsPerMm from the visible height', () => {
    expect(pixelsPerMm(800, 5000)).toBeCloseTo(0.08, 9);
    expect(Number.isFinite(pixelsPerMm(800, 0))).toBe(true);
  });
  it('the shader sources are non-empty and agree on their uniforms', () => {
    for (const u of ['uCenter', 'uMinor', 'uMajor', 'uFade', 'uColor', 'uAxisX', 'uAxisY'])
      expect(GRID_FRAGMENT).toContain(u);
    expect(GRID_VERTEX).toContain('vPos');
    expect(GRID_FRAGMENT).toContain('fwidth'); // anti-aliasing comes from screen-space derivatives
  });
});
