import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatDecimalInches, formatLength, splitImperial } from './length-format';
import { parseLength } from './length-parse';

const IN = 25.4;
const FT = 304.8;

describe('formatLength: feet-inches (default)', () => {
  it.each([
    [0, '0"'],
    [IN, '1"'],
    [0.5 * IN, '1/2"'],
    [3.5 * IN, '3-1/2"'],
    [11.9375 * IN, '11-15/16"'],
    [12 * IN, "1'"],
    [FT, "1'"],
    [150 * IN, '12\' 6"'],
    [150.5 * IN, '12\' 6-1/2"'],
    [144.5 * IN, '12\' 1/2"'],
    [97.125 * IN, '8\' 1-1/8"'],
    [92.625 * IN, '7\' 8-5/8"'],
    [-150 * IN, '-12\' 6"'],
    [-0.5 * IN, '-1/2"'],
    [100 * FT, "100'"],
  ])('%d mm -> %s', (mm, expected) => {
    expect(formatLength(mm)).toBe(expected);
  });

  it('rounds to the nearest 1/16 by default', () => {
    expect(formatLength(0.03 * IN)).toBe('0"'); // under 1/32" rounds to zero
    expect(formatLength(0.04 * IN)).toBe('1/16"');
    expect(formatLength(0.0625 * IN)).toBe('1/16"');
  });

  it('carries when rounding reaches a whole inch or foot', () => {
    expect(formatLength(11.99 * IN)).toBe("1'");
    expect(formatLength(11.97 * IN)).toBe("1'");
    expect(formatLength(11.9 * IN)).toBe('11-7/8"'); // no carry: 11.9" is nearest to 11-7/8"
    expect(formatLength(23.97 * IN)).toBe("2'");
    expect(formatLength(5.98 * IN)).toBe('6"');
  });

  it('never prints a negative zero', () => {
    expect(formatLength(-0.001)).toBe('0"');
    expect(formatLength(-0.01 * IN, { style: 'drafting' })).toBe('0\'-0"');
  });

  it.each([
    [32, 0.03125 * IN, '1/32"'],
    [64, 0.015625 * IN, '1/64"'],
    [64, 0.1875 * IN, '3/16"'],
    [32, 0.3125 * IN, '5/16"'],
    [16, 0.3125 * IN, '5/16"'],
  ])('precision 1/%d: %d mm -> %s', (precision, mm, expected) => {
    expect(formatLength(mm, { precision: precision as 16 | 32 | 64 })).toBe(expected);
  });
});

describe('formatLength: drafting and inches styles', () => {
  it.each([
    [150 * IN, '12\'-6"'],
    [147.625 * IN, '12\'-3 5/8"'],
    [72 * IN, '6\'-0"'],
    [0.5 * IN, '0\'-0 1/2"'],
    [-147.625 * IN, '-12\'-3 5/8"'],
  ])('drafting %d mm -> %s', (mm, expected) => {
    expect(formatLength(mm, { style: 'drafting' })).toBe(expected);
  });
  it.each([
    [147.625 * IN, '147-5/8"'],
    [72 * IN, '72"'],
    [0.5 * IN, '1/2"'],
    [-3.5 * IN, '-3-1/2"'],
  ])('inches %d mm -> %s', (mm, expected) => {
    expect(formatLength(mm, { style: 'inches' })).toBe(expected);
  });
});

describe('formatLength: metric', () => {
  it.each([
    [450, {}, '450 mm'],
    [450.6, {}, '451 mm'],
    [450.6, { metricDecimals: 1 }, '450.6 mm'],
    [-450, {}, '-450 mm'],
    [3200, { metricUnit: 'm' as const }, '3.2 m'],
    [3217, { metricUnit: 'm' as const }, '3.217 m'],
    [455, { metricUnit: 'cm' as const }, '45.5 cm'],
    [1000, { metricUnit: 'm' as const, metricDecimals: 0 }, '1 m'],
  ])('%d %j -> %s', (mm, opts, expected) => {
    expect(formatLength(mm, { system: 'metric', ...opts })).toBe(expected);
  });
});

describe('formatDecimalInches / splitImperial / non-finite', () => {
  it('formats decimal inches', () => {
    expect(formatDecimalInches(12.375 * IN)).toBe('12.375"');
    expect(formatDecimalInches(0.5 * IN, 1)).toBe('0.5"');
    expect(formatDecimalInches(3 * IN, 2)).toBe('3"');
  });
  it('splits into reduced parts', () => {
    expect(splitImperial(150.375 * IN)).toMatchObject({
      feet: 12,
      inches: 6,
      fracNum: 3,
      fracDen: 8,
    });
    expect(splitImperial(IN * 0.25, 64)).toMatchObject({ fracNum: 1, fracDen: 4 });
  });
  it('passes through non-finite values', () => {
    expect(formatLength(Number.NaN)).toBe('NaN');
    expect(formatLength(Number.POSITIVE_INFINITY)).toBe('Infinity');
  });
});

describe('round trip: parse(format(x)) is within half a precision step', () => {
  const styles = ['feet-inches', 'drafting', 'inches'] as const;
  const precisions = [16, 32, 64] as const;
  for (const style of styles) {
    for (const precision of precisions) {
      it(`${style} @1/${precision}`, () => {
        fc.assert(
          fc.property(fc.double({ min: -200_000, max: 200_000, noNaN: true }), (mm) => {
            const text = formatLength(mm, { style, precision });
            const r = parseLength(text);
            expect(r.ok, text).toBe(true);
            if (r.ok)
              expect(Math.abs(r.value - mm)).toBeLessThanOrEqual((0.5 / precision) * IN + 1e-6);
          }),
          { numRuns: 300 },
        );
      });
    }
  }
  it('metric', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e6, max: 1e6, noNaN: true }), (mm) => {
        const r = parseLength(formatLength(mm, { system: 'metric' }));
        expect(r.ok).toBe(true);
        if (r.ok) expect(Math.abs(r.value - mm)).toBeLessThanOrEqual(0.5 + 1e-9);
      }),
    );
  });
  it('is idempotent: formatting a parsed value reproduces the text', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 20_000 }), (sixteenths) => {
        const mm = (sixteenths / 16) * IN;
        const once = formatLength(mm);
        const r = parseLength(once);
        expect(r.ok && formatLength(r.value)).toBe(once);
      }),
    );
  });
});
