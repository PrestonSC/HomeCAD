import { describe, expect, it } from 'vitest';
import { GRID_LEVELS, GRID_FRAGMENT, GRID_VERTEX, gridSpacing, phaseOf, pixelsPerMm } from './grid';

describe('phaseOf', () => {
  it('is where the view sits inside one cell, never negative', () => {
    expect(phaseOf(250, 100)).toBeCloseTo(50, 9);
    expect(phaseOf(-30, 100)).toBeCloseTo(70, 9);
    expect(phaseOf(123456.789, 0.00254)).toBeGreaterThanOrEqual(0);
    expect(phaseOf(123456.789, 0.00254)).toBeLessThan(0.00254);
  });
});

describe('gridSpacing', () => {
  it('picks the finest level that is still readable', () => {
    // 0.1 px per mm: 100 mm = 10 px (too tight), 1 m = 100 px (fine)
    expect(gridSpacing(0.1, 'metric', 14)).toEqual({ minor: 1_000, major: 10_000 });
    expect(gridSpacing(1, 'metric')).toEqual({ minor: 10, major: 100 }); // 10 mm = 10 px, readable at the default 9
    expect(gridSpacing(1, 'metric', 14)).toEqual({ minor: 100, major: 1_000 }); // but not at 14
  });
  it('zooming in gives finer lines, zooming out gives coarser ones', () => {
    const levels = [0.01, 0.1, 1, 10].map((p) => gridSpacing(p, 'metric').minor);
    expect(levels).toEqual([...levels].sort((a, b) => b - a)); // more px per mm => smaller spacing
    expect(new Set(levels).size).toBeGreaterThan(2);
  });
  it('imperial steps by tens of inches, and keeps getting finer as you zoom in', () => {
    expect(gridSpacing(0.1, 'imperial', 14).minor).toBeCloseTo(254, 9); // 10 in = 25.4 px
    expect(gridSpacing(0.02, 'imperial', 14).minor).toBeCloseTo(2_540, 9); // 100 in = 50.8 px
    expect(gridSpacing(2, 'imperial', 14).minor).toBeCloseTo(25.4, 9); // 1 in = 50.8 px
    // far in: tenths and hundredths of an inch, so small numbers can be worked with
    expect(gridSpacing(20, 'imperial', 14).minor).toBeCloseTo(2.54, 9);
    expect(gridSpacing(200, 'imperial', 14).minor).toBeCloseTo(0.254, 9);
    expect(gridSpacing(20_000, 'imperial', 14).minor).toBeCloseTo(0.00254, 9); // ten-thousandths of an inch
  });
  it('metric reaches fractions of a millimetre', () => {
    expect(gridSpacing(200, 'metric', 14).minor).toBe(0.1);
    expect(gridSpacing(20_000, 'metric', 14).minor).toBe(0.001);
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
    for (const levels of Object.values(GRID_LEVELS))
      levels.slice(1).forEach((l, i) => expect(l / levels[i]!).toBeCloseTo(10, 9)); // a decade each
  });
  it('pixelsPerMm from the visible height', () => {
    expect(pixelsPerMm(800, 5000)).toBeCloseTo(0.08, 9);
    expect(Number.isFinite(pixelsPerMm(800, 0))).toBe(true);
  });
  it('the shader sources are non-empty and agree on their uniforms', () => {
    for (const u of ['uCenter', 'uMinor', 'uMajor', 'uFade', 'uColor', 'uAxisX', 'uAxisY'])
      expect(GRID_FRAGMENT).toContain(u);
    expect(GRID_VERTEX).toContain('vRel');
    expect(GRID_FRAGMENT).toContain('fwidth'); // anti-aliasing comes from screen-space derivatives
  });
});
