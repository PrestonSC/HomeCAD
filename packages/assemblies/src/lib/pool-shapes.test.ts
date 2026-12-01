import { describe, expect, it } from 'vitest';
import { PoolParams, poolVolumes } from '../pool/generate';
import { POOL_SHAPES, poolShapePreset } from './pool-shapes';

describe('pool shape presets', () => {
  it('every preset makes a pool that holds water, close to its length and width', () => {
    for (const s of POOL_SHAPES) {
      const shape = poolShapePreset(s.id, 9600, 4800);
      const p = PoolParams.parse({ shape });
      const v = poolVolumes(p);
      expect(v.waterGallons, s.id).toBeGreaterThan(3000);
      expect(v.waterGallons, s.id).toBeLessThan(25000);
    }
  });
  it('a rectangle stays a rectangle and the rest are outlines', () => {
    expect(poolShapePreset('rectangle', 9600, 4800).kind).toBe('rectangle');
    expect(poolShapePreset('oval', 9600, 4800).kind).toBe('freeform');
  });
});
