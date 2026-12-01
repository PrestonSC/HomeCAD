import { describe, expect, it } from 'vitest';
import { flooringDefinition } from './generate';

describe('flooring params', () => {
  it('has sensible defaults (planks, random stagger, a gap, auto installation) and keeps old documents readable', () => {
    const p = flooringDefinition.defaults({
      settings: {} as never,
      catalog: { get: () => undefined },
    });
    expect(p).toMatchObject({
      product: 'flooring.lvp.oak-7x48',
      pattern: 'random',
      installation: 'auto',
      underlayment: 'auto',
    });
    // a document saved with the old coverage product and no new fields still parses
    const old = flooringDefinition.paramsSchema.parse({
      surfaces: ['x'],
      product: 'flooring.lvp.generic',
      underlayment: 'flooring.underlayment.foam-3mm',
    });
    expect(old.pattern).toBe('random');
    expect(old.expansionGap).toBeCloseTo(9.525);
  });
});
