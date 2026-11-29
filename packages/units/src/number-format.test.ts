import { describe, expect, it } from 'vitest';
import { formatNumber, gcd } from './number-format';

describe('formatNumber', () => {
  it.each([
    [0, 2, '0'],
    [1, 2, '1'],
    [1.5, 2, '1.5'],
    [1.005, 2, '1'], // toFixed semantics
    [1234567.891, 2, '1,234,567.89'],
    [-1234.5, 2, '-1,234.5'],
    [-0.001, 2, '0'], // no negative zero
    [999.999, 2, '1,000'],
    [100, 0, '100'],
    [10, 3, '10'],
  ])('%d (%d dp) -> %s', (n, d, expected) => {
    expect(formatNumber(n, d)).toBe(expected);
  });
  it('can skip grouping', () => {
    expect(formatNumber(1234567, 0, false)).toBe('1234567');
  });
});

describe('gcd', () => {
  it.each([
    [12, 16, 4],
    [7, 16, 1],
    [0, 5, 5],
    [8, 8, 8],
  ])('gcd(%d,%d)=%d', (a, b, g) => expect(gcd(a, b)).toBe(g));
});
