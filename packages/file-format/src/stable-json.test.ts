import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stableStringify } from './stable-json';

describe('stableStringify', () => {
  it('sorts keys, indents by 2, and ends with a newline', () => {
    expect(stableStringify({ b: 1, a: { d: [1, 2], c: 'x' } })).toBe(
      '{\n  "a": {\n    "c": "x",\n    "d": [\n      1,\n      2\n    ]\n  },\n  "b": 1\n}\n',
    );
  });
  it('renders scalars, empties and null', () => {
    expect(stableStringify({})).toBe('{}\n');
    expect(stableStringify([])).toBe('[]\n');
    expect(stableStringify(null)).toBe('null\n');
    expect(stableStringify({ a: [], b: {}, c: null, d: true, e: false, f: 'é"\n' })).toContain(
      '"f": "é\\"\\n"',
    );
  });
  it('omits undefined properties but keeps array slots as null', () => {
    expect(JSON.parse(stableStringify({ a: undefined, b: 1, c: [undefined, 2] }))).toEqual({
      b: 1,
      c: [null, 2],
    });
  });
  it('normalizes -0 and keeps full float precision', () => {
    expect(stableStringify(-0)).toBe('0\n');
    expect(JSON.parse(stableStringify(0.1 + 0.2))).toBe(0.1 + 0.2);
    expect(JSON.parse(stableStringify(1e-9))).toBe(1e-9);
  });
  it.each([Number.NaN, Number.POSITIVE_INFINITY])('rejects %s', (v) => {
    expect(() => stableStringify({ v })).toThrow(/non-finite/);
  });
  it('rejects values JSON cannot represent', () => {
    expect(() => stableStringify({ f: () => 1 })).toThrow();
    expect(() => stableStringify(10n)).toThrow();
  });
  it('is independent of key insertion order and round-trips', () => {
    const json = fc.jsonValue();
    fc.assert(
      fc.property(json, (v) => {
        const text = stableStringify(v);
        expect(JSON.parse(text)).toEqual(JSON.parse(JSON.stringify(v)));
        const shuffled = reverseKeys(v);
        expect(stableStringify(shuffled)).toBe(text);
      }),
    );
  });
});

function reverseKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(reverseKeys);
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.entries(v)
        .reverse()
        .map(([k, x]) => [k, reverseKeys(x)]),
    );
  return v;
}
