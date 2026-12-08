/**
 * Where the panels are and how big they are (docs/design/ui-ux.md §1). Pure functions over a plain state object, so the
 * rules (limits, defaults, tolerant loading, fitting to the window) are unit-tested without a browser.
 */

export type PanelId = 'left' | 'right' | 'bottom';

export const LEFT_TABS = ['project', 'catalog', 'layers', 'site', 'views'] as const;
export const RIGHT_TABS = ['properties'] as const;
export const BOTTOM_TABS = ['materials', 'cutlist', 'problems', 'history'] as const;
export const CENTER_TABS = ['3d', 'plan', 'sketch', 'render'] as const;

export type LeftTab = (typeof LEFT_TABS)[number];
export type RightTab = (typeof RIGHT_TABS)[number];
export type BottomTab = (typeof BOTTOM_TABS)[number];
export type CenterTab = (typeof CENTER_TABS)[number];

export interface PanelState<T extends string> {
  /** Width (side panels) or height (bottom drawer) in CSS pixels, kept even while collapsed so reopening restores it. */
  readonly size: number;
  readonly collapsed: boolean;
  readonly tab: T;
}

export interface LayoutState {
  readonly left: PanelState<LeftTab>;
  readonly right: PanelState<RightTab>;
  readonly bottom: PanelState<BottomTab>;
  readonly centerTab: CenterTab;
}

export const LIMITS: Readonly<
  Record<PanelId, { readonly min: number; readonly max: number; readonly default: number }>
> = {
  left: { min: 200, max: 520, default: 300 },
  right: { min: 220, max: 560, default: 300 },
  bottom: { min: 120, max: 640, default: 240 },
};

/** The viewport never gets squeezed below this, however the panels are sized. */
export const MIN_CENTER = { width: 360, height: 260 } as const;

export const DEFAULT_LAYOUT: LayoutState = {
  left: { size: LIMITS.left.default, collapsed: false, tab: 'project' },
  right: { size: LIMITS.right.default, collapsed: false, tab: 'properties' },
  bottom: { size: LIMITS.bottom.default, collapsed: true, tab: 'materials' },
  centerTab: '3d',
};

export const clamp = (n: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, n));

const limited = (panel: PanelId, size: number): number =>
  clamp(
    Number.isFinite(size) ? Math.round(size) : LIMITS[panel].default,
    LIMITS[panel].min,
    LIMITS[panel].max,
  );

// ───────────────────────────── changes ─────────────────────────────

export function resizePanel(state: LayoutState, panel: PanelId, size: number): LayoutState {
  const next = limited(panel, size);
  if (state[panel].size === next && !state[panel].collapsed) return state;
  // dragging a collapsed panel open is a resize too
  return { ...state, [panel]: { ...state[panel], size: next, collapsed: false } } as LayoutState;
}

export function togglePanel(state: LayoutState, panel: PanelId, collapsed?: boolean): LayoutState {
  const target = collapsed ?? !state[panel].collapsed;
  return state[panel].collapsed === target
    ? state
    : ({ ...state, [panel]: { ...state[panel], collapsed: target } } as LayoutState);
}

export function setPanelTab(state: LayoutState, panel: 'left', tab: LeftTab): LayoutState;
export function setPanelTab(state: LayoutState, panel: 'right', tab: RightTab): LayoutState;
export function setPanelTab(state: LayoutState, panel: 'bottom', tab: BottomTab): LayoutState;
export function setPanelTab(state: LayoutState, panel: PanelId, tab: string): LayoutState {
  const current = state[panel];
  // choosing a tab in a collapsed panel opens it
  if (current.tab === tab && !current.collapsed) return state;
  return { ...state, [panel]: { ...current, tab, collapsed: false } } as LayoutState;
}

export const setCenterTab = (state: LayoutState, tab: CenterTab): LayoutState =>
  state.centerTab === tab ? state : { ...state, centerTab: tab };

export const resetLayout = (): LayoutState => DEFAULT_LAYOUT;

// ───────────────────────────── fitting to the window ─────────────────────────────

export interface Size {
  readonly width: number;
  readonly height: number;
}
export interface FittedLayout {
  /** What to draw: the stored sizes, shrunk if the window is too small to keep the viewport usable. */
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * The sizes to actually draw in `available` space (the area below the menu and above the status bar). Collapsed panels take 0
 * (side) or just the tab bar (bottom). If the panels would leave the viewport smaller than `MIN_CENTER`, they shrink
 * proportionally, but never below their minimum, and never below what is left over. Stored sizes are not changed, so making the
 * window larger again restores the layout.
 */
export function fitLayout(
  state: LayoutState,
  available: Size,
  collapsedBottomHeight = 0,
): FittedLayout {
  const want = {
    left: state.left.collapsed ? 0 : state.left.size,
    right: state.right.collapsed ? 0 : state.right.size,
    bottom: state.bottom.collapsed ? collapsedBottomHeight : state.bottom.size,
  };
  const shrink = (
    a: number,
    b: number,
    space: number,
    minA: number,
    minB: number,
  ): [number, number] => {
    const over = a + b - space;
    if (over <= 0) return [a, b];
    const roomA = Math.max(0, a - minA);
    const roomB = Math.max(0, b - minB);
    const room = roomA + roomB;
    if (room === 0) return [a, b];
    const take = Math.min(over, room);
    return [a - take * (roomA / room), b - take * (roomB / room)];
  };
  const [left, right] = shrink(
    want.left,
    want.right,
    Math.max(0, available.width - MIN_CENTER.width),
    want.left ? LIMITS.left.min : 0,
    want.right ? LIMITS.right.min : 0,
  );
  const bottom = state.bottom.collapsed
    ? want.bottom
    : clamp(
        want.bottom,
        Math.min(LIMITS.bottom.min, Math.max(0, available.height - MIN_CENTER.height)),
        Math.max(0, available.height - MIN_CENTER.height),
      );
  return { left: Math.round(left), right: Math.round(right), bottom: Math.round(bottom) };
}

// ───────────────────────────── persistence ─────────────────────────────

export const LAYOUT_FILE = 'layout.json';
const VERSION = 1;

export function serializeLayout(state: LayoutState): Uint8Array {
  return new TextEncoder().encode(JSON.stringify({ version: VERSION, ...state }, null, 2));
}

const pick = <T extends string>(allowed: readonly T[], value: unknown, fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;

function panelFrom<T extends string>(
  panel: PanelId,
  raw: unknown,
  tabs: readonly T[],
  fallback: PanelState<T>,
): PanelState<T> {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    size: typeof r['size'] === 'number' ? limited(panel, r['size']) : fallback.size,
    collapsed: typeof r['collapsed'] === 'boolean' ? r['collapsed'] : fallback.collapsed,
    tab: pick(tabs, r['tab'], fallback.tab),
  };
}

/** Reads a saved layout. Anything missing, out of range or from a future version falls back to the default for that field. */
export function parseLayout(bytes: Uint8Array | null): LayoutState {
  if (!bytes) return DEFAULT_LAYOUT;
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return DEFAULT_LAYOUT;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_LAYOUT;
  const r = raw as Record<string, unknown>;
  return {
    left: panelFrom('left', r['left'], LEFT_TABS, DEFAULT_LAYOUT.left),
    right: panelFrom('right', r['right'], RIGHT_TABS, DEFAULT_LAYOUT.right),
    bottom: panelFrom('bottom', r['bottom'], BOTTOM_TABS, DEFAULT_LAYOUT.bottom),
    centerTab: pick(CENTER_TABS, r['centerTab'], DEFAULT_LAYOUT.centerTab),
  };
}

/** Runs `fn` once after `ms` of quiet; `flush()` runs a pending call now; `cancel()` drops it. */
export function debounce<A extends unknown[]>(
  fn: (...a: A) => void,
  ms: number,
): ((...a: A) => void) & { flush(): void; cancel(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: A | undefined;
  const run = (): void => {
    timer = undefined;
    const a = pending;
    pending = undefined;
    if (a) fn(...a);
  };
  const d = ((...a: A) => {
    pending = a;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(run, ms);
  }) as ((...a: A) => void) & { flush(): void; cancel(): void };
  d.flush = () => {
    if (timer !== undefined) clearTimeout(timer);
    run();
  };
  d.cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    pending = undefined;
  };
  return d;
}
