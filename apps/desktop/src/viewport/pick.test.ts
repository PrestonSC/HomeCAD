import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decodePick, encodePick, MAX_BATCHES, MAX_INSTANCES, nearestHit } from './pick';

describe('pick ids', () => {
  it('round-trips every batch and instance', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: MAX_BATCHES - 1 }),
        fc.integer({ min: 0, max: MAX_INSTANCES - 1 }),
        (batch, instance) => {
          const [r, g, b, a] = encodePick(batch, instance);
          expect(decodePick(r, g, b, a)).toEqual({ batch, instance });
        },
      ),
    );
  });
  it('has room for a big model: thousands of different shapes, each with many copies', () => {
    expect(MAX_BATCHES).toBeGreaterThan(10_000);
    expect(MAX_INSTANCES).toBeGreaterThanOrEqual(200_000);
  });
  it('the background decodes to nothing and no id encodes to it', () => {
    expect(decodePick(0, 0, 0, 0)).toBeNull();
    expect(encodePick(0, 0)).not.toEqual([0, 0, 0, 0]);
  });
  it('bytes are bytes', () => {
    for (const v of encodePick(MAX_BATCHES - 1, MAX_INSTANCES - 1)) {
      expect(Number.isInteger(v) && v >= 0 && v <= 255).toBe(true);
    }
  });
  it('50,000 instances in one batch are all distinct', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50_000; i++) seen.add(encodePick(3, i).join(','));
    expect(seen.size).toBe(50_000);
  });
  it('rejects out-of-range ids instead of wrapping', () => {
    expect(() => encodePick(MAX_BATCHES, 0)).toThrow(RangeError);
    expect(() => encodePick(0, MAX_INSTANCES)).toThrow(RangeError);
    expect(() => encodePick(-1, 0)).toThrow(RangeError);
    expect(() => encodePick(0, 1.5)).toThrow(RangeError);
  });
});

describe('nearestHit', () => {
  const block = (size: number, hits: Array<[number, number, number, number]>): Uint8Array => {
    const px = new Uint8Array(size * size * 4);
    for (const [x, y, batch, instance] of hits)
      px.set(encodePick(batch, instance), (y * size + x) * 4);
    return px;
  };
  it('finds nothing in an empty block', () =>
    expect(nearestHit(new Uint8Array(25 * 4), 5)).toBeNull());
  it('prefers the pixel at the centre', () => {
    const px = block(5, [
      [2, 2, 0, 7],
      [0, 0, 1, 9],
    ]);
    expect(nearestHit(px, 5)).toEqual({ batch: 0, instance: 7 });
  });
  it('falls back to the nearest neighbour', () => {
    const px = block(5, [
      [4, 4, 1, 1],
      [3, 2, 0, 5],
    ]);
    expect(nearestHit(px, 5)).toEqual({ batch: 0, instance: 5 });
  });
  it('works for a single pixel', () => {
    expect(nearestHit(block(1, [[0, 0, 2, 3]]), 1)).toEqual({ batch: 2, instance: 3 });
  });
});
