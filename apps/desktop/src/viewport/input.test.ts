import { describe, expect, it } from 'vitest';
import { dragMode, navKey } from './input';

const p = (button: number, alt = false, shift = false) => ({
  button,
  altKey: alt,
  shiftKey: shift,
});

describe('dragMode', () => {
  it.each([
    ['middle drag orbits', p(1), 'orbit'],
    ['Shift + middle drag pans', p(1, false, true), 'pan'],
    ['Alt + left drag orbits (no middle button, e.g. a laptop)', p(0, true), 'orbit'],
    ['Shift + Alt + left drag pans', p(0, true, true), 'pan'],
    ['plain left drag is left for selection and tools', p(0), null],
    ['Shift + left drag is left for selection', p(0, false, true), null],
    ['right drag pans, so the view moves while a tool is on', p(2), 'pan'],
    ['Shift + right drag orbits', p(2, false, true), 'orbit'],
  ])('%s', (_n, ev, expected) => {
    expect(dragMode(ev)).toBe(expected);
  });
});

describe('navKey', () => {
  it('arrows orbit; the direction matches a mouse drag', () => {
    expect(navKey('ArrowRight', false)).toMatchObject({ kind: 'orbit', dx: 12, dy: 0 });
    expect(navKey('ArrowLeft', false)).toMatchObject({ kind: 'orbit', dx: -12 });
    expect(navKey('ArrowDown', false)).toMatchObject({ kind: 'orbit', dy: 12 });
    expect(navKey('ArrowUp', false)).toMatchObject({ kind: 'orbit', dy: -12 });
  });
  it('Shift + arrows pan with a bigger step', () => {
    expect(navKey('ArrowRight', true)).toMatchObject({ kind: 'pan', dx: 40 });
  });
  it('+ and - zoom in and out (with or without Shift, as on most keyboards)', () => {
    expect(navKey('+', true)).toMatchObject({ kind: 'zoom' });
    expect((navKey('=', false) as { factor: number }).factor).toBeLessThan(1);
    expect((navKey('-', false) as { factor: number }).factor).toBeGreaterThan(1);
    expect((navKey('_', true) as { factor: number }).factor).toBeGreaterThan(1);
  });
  it('anything else is not handled, so it can bubble to shortcuts', () => {
    for (const k of ['a', '1', 'Enter', 'F2', 'Escape', 'Tab']) expect(navKey(k, false)).toBeNull();
  });
});
