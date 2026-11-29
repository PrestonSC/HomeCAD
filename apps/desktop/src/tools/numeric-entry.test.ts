import { describe, expect, it } from 'vitest';
import { parseEntry, startsNumericEntry, type EntryUnits, type Expected } from './numeric-entry';

const imperial = { unitSystem: 'imperial' } as const;
const metric = { unitSystem: 'metric' } as const;
const ok = (text: string, e: Expected, u: EntryUnits = imperial) => {
  const r = parseEntry(text, e, u);
  if (!r.ok) throw new Error(r.message);
  return r.entry;
};

describe('lengths', () => {
  it('AC: 3\' 6" is 1066.8 mm', () => {
    const e = ok(`3' 6"`, 'length');
    expect(e.kind === 'length' && Math.abs(e.mm - 1066.8) < 1e-9).toBe(true);
  });
  it.each([
    ["12'", 3657.6],
    ['150.5"', 3822.7],
    ['3.2m', 3200],
    ['450mm', 450],
    ['8\' - 3/4"', 2438.4 - 19.05],
    ['4', 101.6],
  ])('%s', (text, mm) => {
    const e = ok(text, 'length');
    expect(e.kind === 'length' && Math.abs(e.mm - mm) < 1e-6).toBe(true);
  });
  it('a bare number is millimetres in a metric project', () =>
    expect(ok('450', 'length', metric)).toEqual({ kind: 'length', mm: 450 }));
  it('spacing is read like a length', () =>
    expect(ok('16"', 'spacing')).toEqual({ kind: 'length', mm: 406.4 }));
  it('explains what it could not read', () => {
    const r = parseEntry('banana', 'length', imperial);
    expect(r.ok).toBe(false);
    expect(parseEntry('', 'length', imperial)).toMatchObject({ ok: false });
  });
  it('a point typed for a length is accepted as a point', () =>
    expect(ok("@3',4'", 'length')).toMatchObject({ kind: 'point', relative: true }));
});

describe('points and sizes', () => {
  it('relative and absolute', () => {
    const rel = ok("@3',4'", 'point');
    expect(rel).toMatchObject({ kind: 'point', relative: true });
    expect(rel.kind === 'point' && rel.values.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([
      914.4, 1219.2,
    ]);
    const abs = ok("3',4',8'", 'point');
    expect(abs).toMatchObject({ relative: false });
    expect(abs.kind === 'point' && abs.values.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([
      914.4, 1219.2, 2438.4,
    ]);
  });
  it('a size needs exactly two plain values', () => {
    expect(ok("4',8'", 'size')).toMatchObject({ kind: 'point', values: [1219.2, 2438.4] });
    expect(parseEntry("@4',8'", 'size', imperial)).toMatchObject({ ok: false });
    expect(parseEntry("4'", 'size', imperial)).toMatchObject({ ok: false });
    expect(parseEntry("1',2',3'", 'size', imperial)).toMatchObject({ ok: false });
  });
});

describe('angles and counts', () => {
  it.each([
    ['45', 45],
    ['-12.5°', -12.5],
    [' 90 ', 90],
  ])('angle %s', (t, d) => expect(ok(t, 'angle')).toEqual({ kind: 'angle', degrees: d }));
  it('rejects non-numbers', () =>
    expect(parseEntry('x', 'angle', imperial)).toMatchObject({ ok: false }));
  it.each(['7', '1', '10000'])('count %s', (t) =>
    expect(ok(t, 'count')).toEqual({ kind: 'count', n: Number(t) }),
  );
  it.each(['0', '2.5', '-3', 'abc', '10001'])('rejects count %s', (t) =>
    expect(parseEntry(t, 'count', imperial)).toMatchObject({ ok: false }),
  );
});

describe('startsNumericEntry', () => {
  it.each(['0', '9', "'", '"', '@', '-', '.', ','])('%s starts typing', (k) =>
    expect(startsNumericEntry(k)).toBe(true),
  );
  it.each(['a', 'Escape', 'Enter', ' ', 'm'])('%s does not', (k) =>
    expect(startsNumericEntry(k)).toBe(false),
  );
});
