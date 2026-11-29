import { describe, expect, it } from 'vitest';
import { parseCoordinate, parseLength } from './length-parse';

const IN = 25.4;
const FT = 304.8;

/** [input, expected millimetres] */
const VALID: ReadonlyArray<readonly [string, number]> = [
  // feet and inches, every spelling
  ['12\'6"', 150 * IN],
  ['12\' 6"', 150 * IN],
  ['12\'-6"', 150 * IN],
  ['12\' 6-1/2"', 150.5 * IN],
  ['12\'-6 1/2"', 150.5 * IN],
  ['12\'-3 5/8"', 147.625 * IN],
  ["12' 6", 150 * IN],
  ["6'", 72 * IN],
  ['6\' 0"', 72 * IN],
  ['6\'0"', 72 * IN],
  ['0\' 1/2"', 0.5 * IN],
  ['0\'-0"', 0],
  ['-0\' 1/2"', -0.5 * IN],
  ['-6\' 3"', -75 * IN],
  ["6.5'", 78 * IN],
  ['6.5\' 3"', 81 * IN],
  ['12 ft', 144 * IN],
  ['12ft 6in', 150 * IN],
  ['12 feet', 144 * IN],
  ['1 foot', 12 * IN],
  ['12FT', 144 * IN],
  // inches
  ['150.5"', 150.5 * IN],
  ['0.5"', 0.5 * IN],
  ['.5"', 0.5 * IN],
  ['3/4"', 0.75 * IN],
  ['3 1/2"', 3.5 * IN],
  ['3-1/2"', 3.5 * IN],
  ['10 inches', 10 * IN],
  ['1 inch', IN],
  ['7 in', 7 * IN],
  ['15/16"', 0.9375 * IN],
  ['1/64"', IN / 64],
  ['92-5/8"', 92.625 * IN],
  // bare numbers default to inches
  ['3/4', 0.75 * IN],
  ['12.5', 12.5 * IN],
  ['6 1/2', 6.5 * IN],
  ['0', 0],
  // metric
  ['3.2m', 3200],
  ['3.2 m', 3200],
  ['450mm', 450],
  ['450 mm', 450],
  ['45cm', 450],
  ['45CM', 450],
  ['0.5m', 500],
  ['2yd', 2 * 914.4],
  ['1 yard', 914.4],
  // arithmetic
  ['8\' - 3/4"', 8 * FT - 0.75 * IN],
  ['8\' + 3/4"', 8 * FT + 0.75 * IN],
  ['8\'-3/4"', 8 * FT + 0.75 * IN], // hyphen with no spaces = composite, per drafting convention
  ["2 * 3'", 6 * FT],
  ["3' * 2", 6 * FT],
  ['(4\' + 6")/2', (4 * FT + 6 * IN) / 2],
  ["8'/2", 4 * FT],
  ["8' / 2", 4 * FT],
  ["8'/2'", 4 * IN], // length/length is a bare number -> default unit (inches)
  ['-(3\' + 1")', -(3 * FT + IN)],
  ["--3'", 3 * FT],
  ["+3'", 3 * FT],
  ["12' + 6", 12 * FT + 6 * IN],
  ["12' - 6", 12 * FT - 6 * IN],
  ['10 - 1/2', 9.5 * IN],
  ['10-1/2', 10.5 * IN],
  ['2 * 3', 6 * IN],
  ['10 / 4', 2.5 * IN],
  ["1' + 1' + 1'", 3 * FT],
  ["((1'))", FT],
  ['3.2m + 450mm', 3650],
  ["1m + 1'", 1000 + FT],
  ['  12\' 6"  ', 150 * IN],
  ['\t3/4"', 0.75 * IN],
];

describe('parseLength: valid input', () => {
  it.each(VALID)('%s', (input, mm) => {
    const r = parseLength(input);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    if (r.ok) expect(r.value).toBeCloseTo(mm, 6);
  });
});

describe('parseLength: options', () => {
  it('uses the default unit for bare numbers', () => {
    const mm = parseLength('450', { defaultUnit: 'mm' });
    expect(mm).toEqual({ ok: true, value: 450 });
    const ft = parseLength('3', { defaultUnit: 'ft' });
    expect(ft).toEqual({ ok: true, value: 3 * FT });
    const m = parseLength('1.5', { defaultUnit: 'm' });
    expect(m).toEqual({ ok: true, value: 1500 });
  });
  it('applies the default unit when a bare number meets a length', () => {
    const r = parseLength('1m + 50', { defaultUnit: 'cm' });
    expect(r).toEqual({ ok: true, value: 1500 });
  });
});

const INVALID: ReadonlyArray<readonly [string, string, number]> = [
  ['', 'Empty input', 0],
  ['   ', 'Empty input', 3],
  ['abc', 'Expected a number', 0],
  ['min', 'Expected a number', 0],
  ["3' +", 'Expected a number', 4],
  ['1/0', 'Zero denominator', 2],
  ['3 1/0"', 'Zero denominator', 4],
  ["2' 3'", "Unexpected '3'", 3],
  ['3 4', "Unexpected '4'", 2],
  ['(3\' + 1"', "Missing closing ')'", 0],
  ["3')", "Unexpected ')'", 2],
  ["3' * 4'", 'Cannot multiply two lengths', 3],
  ["3' / 0", 'Division by zero', 3],
  ["3 / 2'", 'Cannot divide a number by a length', 2],
  ['12 parsecs', "Unexpected 'p'", 3],
  ['1.', "Unexpected '.'", 1],
  ['--', 'Expected a number', 2],
  ['@3', 'Expected a number', 0],
  ['1m 20cm', "Unexpected '2'", 3], // metric has no composite form; write 1.2m or 120cm
];

describe('parseLength: errors', () => {
  it.each(INVALID)('%j -> %s', (input, message, position) => {
    const r = parseLength(input);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.message).toBe(message);
      expect(r.error.position).toBe(position);
    }
  });
});

describe('parseCoordinate', () => {
  it('parses relative 2D', () => {
    expect(parseCoordinate("@3',4'")).toEqual({
      ok: true,
      value: { relative: true, values: [3 * FT, 4 * FT] },
    });
  });
  it('parses absolute 2D with mixed units', () => {
    expect(parseCoordinate('1m, 20cm')).toEqual({
      ok: true,
      value: { relative: false, values: [1000, 200] },
    });
  });
  it('parses 3D', () => {
    const r = parseCoordinate("0,0,8'");
    expect(r).toEqual({ ok: true, value: { relative: false, values: [0, 0, 8 * FT] } });
  });
  it('allows whitespace', () => {
    expect(parseCoordinate('  @3\' , 6" ')).toEqual({
      ok: true,
      value: { relative: true, values: [3 * FT, 6 * IN] },
    });
  });
  it('rejects wrong arity', () => {
    for (const bad of ["3'", '1,2,3,4', '']) {
      const r = parseCoordinate(bad);
      expect(r.ok, bad).toBe(false);
    }
  });
  it('reports error positions relative to the whole input', () => {
    const r = parseCoordinate("@3',x");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.position).toBe(4);
  });
});
