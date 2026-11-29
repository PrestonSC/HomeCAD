import { describe, expect, it } from 'vitest';
import { sizeFromDrag, splitterKey } from './splitter-math';

describe('sizeFromDrag', () => {
  it('a left sidebar grows as you drag right', () => {
    expect(sizeFromDrag(260, 40, 1, 180, 520)).toBe(300);
    expect(sizeFromDrag(260, -40, 1, 180, 520)).toBe(220);
  });
  it('a right sidebar (or the bottom drawer) grows as you drag the other way', () => {
    expect(sizeFromDrag(300, 40, -1, 220, 560)).toBe(260);
    expect(sizeFromDrag(300, -40, -1, 220, 560)).toBe(340);
  });
  it('clamps to the limits however far you drag', () => {
    expect(sizeFromDrag(260, 5000, 1, 180, 520)).toBe(520);
    expect(sizeFromDrag(260, -5000, 1, 180, 520)).toBe(180);
  });
  it('rounds fractional pointer positions', () => {
    expect(sizeFromDrag(260, 10.6, 1, 180, 520)).toBe(271);
  });
});

describe('splitterKey', () => {
  const left = (key: string, shift = false, size = 260) =>
    splitterKey(key, shift, size, 'vertical', 1, 180, 520);
  const right = (key: string, shift = false, size = 300) =>
    splitterKey(key, shift, size, 'vertical', -1, 220, 560);
  const bottom = (key: string, shift = false, size = 240) =>
    splitterKey(key, shift, size, 'horizontal', -1, 120, 640);

  it('arrows move the handle in the direction pressed', () => {
    expect(left('ArrowRight')).toEqual({ kind: 'size', size: 276 }); // handle moves right: left panel grows
    expect(left('ArrowLeft')).toEqual({ kind: 'size', size: 244 });
    expect(right('ArrowRight')).toEqual({ kind: 'size', size: 284 }); // handle moves right: right panel shrinks
    expect(right('ArrowLeft')).toEqual({ kind: 'size', size: 316 });
    expect(bottom('ArrowDown')).toEqual({ kind: 'size', size: 224 }); // handle moves down: drawer shrinks
    expect(bottom('ArrowUp')).toEqual({ kind: 'size', size: 256 });
  });
  it('Shift takes a bigger step', () => {
    expect(left('ArrowRight', true)).toEqual({ kind: 'size', size: 324 });
  });
  it('ignores the arrows of the other axis', () => {
    expect(left('ArrowUp')).toEqual({ kind: 'none' });
    expect(bottom('ArrowLeft')).toEqual({ kind: 'none' });
  });
  it('Home and End jump to the extremes of the handle travel', () => {
    expect(left('Home')).toEqual({ kind: 'size', size: 180 });
    expect(left('End')).toEqual({ kind: 'size', size: 520 });
    expect(right('Home')).toEqual({ kind: 'size', size: 560 }); // Home = handle at the start = right panel widest
    expect(right('End')).toEqual({ kind: 'size', size: 220 });
  });
  it('never leaves the limits', () => {
    expect(left('ArrowRight', true, 500)).toEqual({ kind: 'size', size: 520 });
    expect(left('ArrowLeft', true, 190)).toEqual({ kind: 'size', size: 180 });
  });
  it('Enter and Space collapse or expand', () => {
    expect(left('Enter')).toEqual({ kind: 'toggle' });
    expect(left(' ')).toEqual({ kind: 'toggle' });
  });
  it('other keys are not handled (so they can bubble)', () => {
    expect(left('a')).toEqual({ kind: 'none' });
    expect(left('Tab')).toEqual({ kind: 'none' });
  });
});
