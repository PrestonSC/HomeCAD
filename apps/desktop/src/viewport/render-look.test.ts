import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, LOOK_PRESETS, readLook, sunVector } from './render-look';

describe('render look', () => {
  it('repairs bad stored values and keeps good ones', () => {
    expect(readLook(null)).toEqual(DEFAULT_LOOK);
    const l = readLook({
      skyTop: 'red',
      sunElevation: 500,
      ambient: 'x',
      shadows: false,
      exposure: 1.5,
    });
    expect(l.skyTop).toBe(DEFAULT_LOOK.skyTop);
    expect(l.sunElevation).toBe(90);
    expect(l.ambient).toBe(DEFAULT_LOOK.ambient);
    expect(l.shadows).toBe(false);
    expect(l.exposure).toBe(1.5);
  });
  it('every preset is a valid look', () => {
    for (const p of LOOK_PRESETS)
      expect(readLook({ ...DEFAULT_LOOK, ...p.look })).toEqual({ ...DEFAULT_LOOK, ...p.look });
  });
  it('puts the sun by compass heading: south of the scene is -y, and up is +z', () => {
    const s = sunVector(180, 30);
    expect(s.y).toBeLessThan(0);
    expect(s.z).toBeCloseTo(0.5);
    expect(Math.hypot(s.x, s.y, s.z)).toBeCloseTo(1);
    expect(sunVector(90, 0).x).toBeCloseTo(1);
  });
});
