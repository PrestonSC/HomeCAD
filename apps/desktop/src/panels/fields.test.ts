import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  baseFields,
  describeDims,
  readAngle,
  readLength,
  showLength,
  widgetFor,
  withPosition,
  withYawDegrees,
  yawDegrees,
} from './fields';

const imperial = { unitSystem: 'imperial', imperialPrecision: 16 } as const;
const metric = { unitSystem: 'metric', imperialPrecision: 16 } as const;
const T = { position: { x: 1, y: 2, z: 3 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };

describe('widgetFor', () => {
  it.each([
    [z.string(), 'text'],
    [z.string().optional(), 'text'],
    [z.number().nullable(), 'text'],
    [z.boolean().optional(), 'checkbox'],
    [z.enum(['a', 'b']), 'select'],
    [z.array(z.string()), 'readonly'],
    [z.object({}), 'readonly'],
  ])('%#', (schema, widget) => expect(widgetFor(schema as z.ZodType)).toBe(widget));
});

describe('baseFields', () => {
  it('comes from the part schema, with labels and the notes exception', () => {
    expect(baseFields()).toEqual([
      { key: 'name', label: 'Name', widget: 'text' },
      { key: 'notes', label: 'Notes', widget: 'multiline' },
      { key: 'hidden', label: 'Hidden', widget: 'checkbox' },
      { key: 'locked', label: 'Locked', widget: 'checkbox' },
    ]);
  });
});

describe('lengths', () => {
  it('shows and reads in the project’s units', () => {
    expect(showLength(2438.4, imperial)).toBe(`8'`);
    expect(showLength(2438.4, metric)).toBe('2438 mm');
    expect(readLength(`8' 6"`, imperial)).toMatchObject({ ok: true });
    expect(readLength('450', metric)).toEqual({ ok: true, mm: 450 });
    const quarter = readLength('3/4', imperial);
    expect(quarter.ok && quarter.mm).toBeCloseTo(19.05, 6);
  });
  it('explains bad input instead of throwing', () => {
    const r = readLength('banana', imperial);
    expect(r.ok).toBe(false);
  });
  it('round-trips what it shows', () => {
    for (const mm of [0, 38.1, 2438.4, 12000]) {
      const r = readLength(showLength(mm, imperial), imperial);
      expect(r.ok && Math.abs(r.mm - mm) < 0.8).toBe(true);
    }
  });
});

describe('transform edits', () => {
  it('changes one axis and keeps the rest', () => {
    expect(withPosition(T, 'y', 9).position).toEqual({ x: 1, y: 9, z: 3 });
    expect(withPosition(T, 'y', 9).rotation).toBe(T.rotation);
  });
  it('turns about the vertical axis', () => {
    const t = withYawDegrees(T, 90);
    expect(yawDegrees(t)).toBeCloseTo(90, 3);
    expect(t.position).toBe(T.position);
    expect(yawDegrees(withYawDegrees(T, -45))).toBeCloseTo(-45, 3);
  });
  it('reads degrees with or without the sign', () => {
    expect(readAngle('45')).toEqual({ ok: true, deg: 45 });
    expect(readAngle('-12.5°')).toEqual({ ok: true, deg: -12.5 });
    expect(readAngle('')).toMatchObject({ ok: false });
    expect(readAngle('abc')).toMatchObject({ ok: false });
  });
});

describe('describeDims', () => {
  it('describes each kind', () => {
    expect(describeDims({ kind: 'linear', length: 2438.4 }, imperial)).toBe(`Length 8'`);
    expect(describeDims({ kind: 'unit' }, imperial)).toBe('Whole unit');
    expect(describeDims({ kind: 'coverage', area: 1 }, imperial)).toBe('Surface coverage');
  });
});
