import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createIdGenerator, ID_PATTERN, idTimestamp, isId } from './ids';

const seeded = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
};

describe('createIdGenerator', () => {
  it('produces valid, 26-character ids', () => {
    const gen = createIdGenerator({ now: () => 1_764_000_000_000, random: seeded(1) });
    for (let i = 0; i < 100; i++) {
      const id = gen();
      expect(id).toHaveLength(26);
      expect(ID_PATTERN.test(id)).toBe(true);
      expect(isId(id)).toBe(true);
    }
  });
  it('is deterministic for fixed sources', () => {
    const a = createIdGenerator({ now: () => 5000, random: seeded(42) });
    const b = createIdGenerator({ now: () => 5000, random: seeded(42) });
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it('is unique and strictly increasing within one millisecond', () => {
    const gen = createIdGenerator({ now: () => 7000, random: seeded(3) });
    const ids = Array.from({ length: 2000 }, gen);
    expect(new Set(ids).size).toBe(2000);
    expect([...ids].sort()).toEqual(ids);
  });
  it('sorts by creation time across milliseconds', () => {
    let t = 1000;
    const gen = createIdGenerator({ now: () => t, random: seeded(9) });
    const ids: string[] = [];
    for (let i = 0; i < 50; i++) {
      t += 1 + (i % 3);
      ids.push(gen());
    }
    expect([...ids].sort()).toEqual(ids);
  });
  it('never goes backwards if the clock does', () => {
    let t = 10_000;
    const gen = createIdGenerator({ now: () => t, random: seeded(5) });
    const a = gen();
    t = 9_000;
    const b = gen();
    expect(b > a).toBe(true);
  });
  it('embeds a recoverable timestamp', () => {
    const gen = createIdGenerator({ now: () => 1_764_000_123_456, random: seeded(7) });
    expect(idTimestamp(gen())).toBe(1_764_000_123_456);
  });
  it('carries when the random part is saturated', () => {
    // random() ≈ 1 gives the maximum digit (31) everywhere; the next id in the same ms must still be greater.
    const gen = createIdGenerator({ now: () => 1234, random: () => 0.999999 });
    const a = gen();
    const b = gen();
    expect(b > a).toBe(true);
    expect(isId(b)).toBe(true);
  });
  it('works for any clock and rng values', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 47 }), fc.integer(), (now, seed) => {
        const id = createIdGenerator({ now: () => now, random: seeded(seed) })();
        expect(isId(id)).toBe(true);
        expect(idTimestamp(id)).toBe(now);
      }),
    );
  });
  it('clamps negative clocks to zero', () => {
    const id = createIdGenerator({ now: () => -5, random: seeded(1) })();
    expect(idTimestamp(id)).toBe(0);
  });
});

describe('isId', () => {
  it.each([
    '',
    'abc',
    '01JE5HC0DE0000000000000001'.slice(1),
    '01JE5HC0DE000000000000000I',
    '01je5hc0de0000000000000001',
    5,
    null,
    undefined,
  ])('rejects %j', (v) => {
    expect(isId(v)).toBe(false);
  });
  it('accepts a valid id', () => {
    expect(isId('01JE5HC0DE0000000000000001')).toBe(true);
  });
});
