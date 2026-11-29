import { describe, expect, it } from 'vitest';
import { assertSafeName, PlatformError, projectFileName } from './types';

describe('assertSafeName', () => {
  it.each([
    'settings.json',
    'recent.json',
    'recovery-01JE5HC0DE0000000000000001.hcad',
    'user_catalog-v2.json',
    'a',
  ])('accepts %s', (n) => {
    expect(() => assertSafeName(n)).not.toThrow();
  });
  it.each([
    '',
    '.hidden',
    '../x',
    'a/b',
    'a\\b',
    'a..b',
    '-x',
    'x'.repeat(200),
    'sp ace',
    'ü.json',
    'a\u0000b',
  ])('rejects %j', (n) => {
    expect(() => assertSafeName(n)).toThrow(PlatformError);
  });
  it('reports a typed error', () => {
    try {
      assertSafeName('../etc/passwd');
    } catch (e) {
      expect(e).toMatchObject({ code: 'INVALID_NAME', name: 'PlatformError' });
    }
  });
});

describe('projectFileName', () => {
  it.each([
    ['Lake house', 'Lake house.hcad'],
    ['Lake house.hcad', 'Lake house.hcad'],
    ['LAKE.HCAD', 'LAKE.HCAD'],
    ['', 'Untitled.hcad'],
    ['   ', 'Untitled.hcad'],
    ['a/b\\c:d*e?f"g<h>i|j', 'a-b-c-d-e-f-g-h-i-j.hcad'],
    ['Trailing dots...', 'Trailing dots.hcad'],
    ['tab\there\u0000nul\u001f', 'tabherenul.hcad'],
    ['Smith & Sons: deck', 'Smith & Sons- deck.hcad'],
  ])('%j -> %s', (input, expected) => {
    expect(projectFileName(input)).toBe(expected);
  });
});
