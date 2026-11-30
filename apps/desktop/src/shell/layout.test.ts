import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LAYOUT,
  LIMITS,
  MIN_CENTER,
  clamp,
  debounce,
  fitLayout,
  parseLayout,
  resetLayout,
  resizePanel,
  serializeLayout,
  setCenterTab,
  setPanelTab,
  togglePanel,
  type LayoutState,
} from './layout';

const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));

describe('resizePanel', () => {
  it('sets the size within limits', () => {
    expect(resizePanel(DEFAULT_LAYOUT, 'left', 300).left.size).toBe(300);
    expect(resizePanel(DEFAULT_LAYOUT, 'left', 10).left.size).toBe(LIMITS.left.min);
    expect(resizePanel(DEFAULT_LAYOUT, 'left', 9999).left.size).toBe(LIMITS.left.max);
    expect(resizePanel(DEFAULT_LAYOUT, 'bottom', 400).bottom.size).toBe(400);
  });
  it('rounds to whole pixels and survives junk', () => {
    expect(resizePanel(DEFAULT_LAYOUT, 'right', 250.6).right.size).toBe(251);
    expect(resizePanel(DEFAULT_LAYOUT, 'right', Number.NaN).right.size).toBe(LIMITS.right.default);
    expect(resizePanel(DEFAULT_LAYOUT, 'right', Number.POSITIVE_INFINITY).right.size).toBe(
      LIMITS.right.default,
    );
  });
  it('dragging a collapsed panel opens it', () => {
    const closed = togglePanel(DEFAULT_LAYOUT, 'left', true);
    expect(resizePanel(closed, 'left', 300).left).toMatchObject({ size: 300, collapsed: false });
  });
  it('returns the same object when nothing changes', () => {
    expect(resizePanel(DEFAULT_LAYOUT, 'left', DEFAULT_LAYOUT.left.size)).toBe(DEFAULT_LAYOUT);
  });
});

describe('togglePanel and tabs', () => {
  it('toggles, or sets explicitly', () => {
    const closed = togglePanel(DEFAULT_LAYOUT, 'left');
    expect(closed.left.collapsed).toBe(true);
    expect(closed.left.size).toBe(DEFAULT_LAYOUT.left.size); // size is remembered
    expect(togglePanel(closed, 'left').left.collapsed).toBe(false);
    expect(togglePanel(closed, 'left', true)).toBe(closed);
  });
  it('the bottom drawer starts collapsed', () => {
    expect(DEFAULT_LAYOUT.bottom.collapsed).toBe(true);
  });
  it('choosing a tab opens a collapsed panel', () => {
    const next = setPanelTab(DEFAULT_LAYOUT, 'bottom', 'problems');
    expect(next.bottom).toMatchObject({ tab: 'problems', collapsed: false });
  });
  it('re-choosing the open tab changes nothing', () => {
    expect(setPanelTab(DEFAULT_LAYOUT, 'left', 'project')).toBe(DEFAULT_LAYOUT);
    expect(setCenterTab(DEFAULT_LAYOUT, '3d')).toBe(DEFAULT_LAYOUT);
    expect(setCenterTab(DEFAULT_LAYOUT, 'plan').centerTab).toBe('plan');
  });
  it('resets', () => {
    expect(resetLayout()).toBe(DEFAULT_LAYOUT);
  });
});

describe('fitLayout', () => {
  const big = { width: 1600, height: 900 };
  it('uses the stored sizes when there is room', () => {
    expect(
      fitLayout(resizePanel(togglePanel(DEFAULT_LAYOUT, 'bottom', false), 'bottom', 300), big),
    ).toEqual({ left: 300, right: 300, bottom: 300 });
  });
  it('collapsed panels take no space (side) or just the tab bar (bottom)', () => {
    const state = togglePanel(togglePanel(DEFAULT_LAYOUT, 'left', true), 'right', true);
    expect(fitLayout(state, big, 28)).toEqual({ left: 0, right: 0, bottom: 28 });
  });
  it('shrinks side panels proportionally to keep the viewport usable, never below their minimum', () => {
    const state = resizePanel(resizePanel(DEFAULT_LAYOUT, 'left', 500), 'right', 500);
    const fit = fitLayout(state, { width: 1100, height: 900 });
    expect(fit.left + fit.right).toBe(1100 - MIN_CENTER.width);
    expect(fit.left).toBeGreaterThanOrEqual(LIMITS.left.min);
    expect(fit.right).toBeGreaterThanOrEqual(LIMITS.right.min);
    // 260 px must go; left has 300 px above its minimum (200) and right 280, so they give 134.5 and 125.5
    expect([fit.left, fit.right]).toEqual([366, 374]);
  });
  it('takes from the panel that has more to give', () => {
    const fit = fitLayout(resizePanel(resizePanel(DEFAULT_LAYOUT, 'left', 520), 'right', 230), {
      width: 1000,
      height: 900,
    });
    expect(fit.left + fit.right).toBe(1000 - MIN_CENTER.width);
    expect(520 - fit.left).toBeGreaterThan(230 - fit.right);
  });
  it('gives up at the minimums rather than collapsing panels (the window is simply too small)', () => {
    const fit = fitLayout(DEFAULT_LAYOUT, { width: 500, height: 900 });
    expect(fit.left).toBe(LIMITS.left.min);
    expect(fit.right).toBe(LIMITS.right.min);
  });
  it('limits the bottom drawer so the viewport keeps its height', () => {
    const open = togglePanel(resizePanel(DEFAULT_LAYOUT, 'bottom', 600), 'bottom', false);
    expect(fitLayout(open, { width: 1600, height: 700 }).bottom).toBe(700 - MIN_CENTER.height);
    expect(fitLayout(open, { width: 1600, height: 300 }).bottom).toBe(40);
    expect(fitLayout(open, { width: 1600, height: 100 }).bottom).toBe(0);
  });
  it('does not modify the stored layout, so a bigger window restores it', () => {
    const state = resizePanel(DEFAULT_LAYOUT, 'left', 500);
    fitLayout(state, { width: 700, height: 600 });
    expect(state.left.size).toBe(500);
  });
});

describe('persistence', () => {
  const custom: LayoutState = {
    left: { size: 333, collapsed: true, tab: 'catalog' },
    right: { size: 410, collapsed: false, tab: 'properties' },
    bottom: { size: 180, collapsed: false, tab: 'history' },
    centerTab: 'plan',
  };
  it('round-trips', () => {
    expect(parseLayout(serializeLayout(custom))).toEqual(custom);
    expect(parseLayout(serializeLayout(DEFAULT_LAYOUT))).toEqual(DEFAULT_LAYOUT);
  });
  it('a missing file is the default', () => {
    expect(parseLayout(null)).toBe(DEFAULT_LAYOUT);
  });
  it.each(['{broken', '[1]', '42', 'null', '"x"'])('survives corrupt data: %s', (text) => {
    expect(parseLayout(new TextEncoder().encode(text))).toEqual(DEFAULT_LAYOUT);
  });
  it('survives invalid UTF-8', () => {
    expect(parseLayout(new Uint8Array([0xff, 0xfe, 0x00]))).toEqual(DEFAULT_LAYOUT);
  });
  it('clamps sizes and repairs bad tabs field by field, keeping what is good', () => {
    const r = parseLayout(
      enc({
        left: { size: 99999, collapsed: true, tab: 'nonsense' },
        right: { size: 'wide' },
        bottom: { size: 1, tab: 'history' },
        centerTab: 'hologram',
      }),
    );
    expect(r.left).toEqual({ size: LIMITS.left.max, collapsed: true, tab: 'project' });
    expect(r.right).toEqual(DEFAULT_LAYOUT.right);
    expect(r.bottom).toEqual({ size: LIMITS.bottom.min, collapsed: true, tab: 'history' });
    expect(r.centerTab).toBe('3d');
  });
  it('ignores unknown fields and a future version number', () => {
    expect(
      parseLayout(enc({ version: 99, left: { size: 300, extra: 1 }, brandNew: true })).left.size,
    ).toBe(300);
  });
  it('clamp helper', () => {
    expect([clamp(5, 0, 10), clamp(-5, 0, 10), clamp(50, 0, 10)]).toEqual([5, 0, 10]);
  });
});

describe('debounce', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('runs once after the quiet period, with the latest arguments', () => {
    const fn = vi.fn();
    const d = debounce(fn, 400);
    d(1);
    vi.advanceTimersByTime(300);
    d(2);
    vi.advanceTimersByTime(300);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(2);
  });
  it('flush runs a pending call immediately, and only once', () => {
    const fn = vi.fn();
    const d = debounce(fn, 400);
    d('x');
    d.flush();
    d.flush();
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it('cancel drops a pending call', () => {
    const fn = vi.fn();
    const d = debounce(fn, 400);
    d('x');
    d.cancel();
    vi.advanceTimersByTime(1000);
    d.flush();
    expect(fn).not.toHaveBeenCalled();
  });
});
