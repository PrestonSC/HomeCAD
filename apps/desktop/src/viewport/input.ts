export type DragMode = 'orbit' | 'pan' | null;

export interface PointerLike {
  readonly button: number;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

/**
 * What a mouse drag does in the viewport (docs/design/ui-ux.md §4): middle-drag or Alt+left-drag orbits, with Shift it pans.
 * Plain left-drag is not decided here: with no tool active the viewport pans on it (after a few pixels, so a click still selects), and tools get it otherwise; right-drag pans (Shift: orbits), and a right-click that does not move is the context menu.
 */
export function dragMode(e: PointerLike): DragMode {
  if (e.button === 1) return e.shiftKey ? 'pan' : 'orbit';
  // right-drag moves the view (so it works while a tool is on); a right-click that does not move still stops the tool or opens the menu
  if (e.button === 2) return e.shiftKey ? 'orbit' : 'pan';
  if (e.button === 0 && e.altKey) return e.shiftKey ? 'pan' : 'orbit';
  return null;
}

export type NavKey =
  | { readonly kind: 'orbit'; readonly dx: number; readonly dy: number }
  | { readonly kind: 'pan'; readonly dx: number; readonly dy: number }
  | { readonly kind: 'zoom'; readonly factor: number }
  | null;

export const KEY_ORBIT_PX = 12; // 12 px × 0.005 rad ≈ 3.4° per press
export const KEY_PAN_PX = 40;
export const KEY_ZOOM = 1.15;

/** Keyboard navigation for people who cannot or prefer not to use a mouse: arrows orbit, Shift+arrows pan, `+`/`-` zoom. */
export function navKey(key: string, shift: boolean): NavKey {
  const kind = shift ? 'pan' : 'orbit';
  const step = shift ? KEY_PAN_PX : KEY_ORBIT_PX;
  switch (key) {
    case 'ArrowLeft':
      return { kind, dx: -step, dy: 0 };
    case 'ArrowRight':
      return { kind, dx: step, dy: 0 };
    case 'ArrowUp':
      return { kind, dx: 0, dy: -step };
    case 'ArrowDown':
      return { kind, dx: 0, dy: step };
    case '+':
    case '=':
      return { kind: 'zoom', factor: 1 / KEY_ZOOM };
    case '-':
    case '_':
      return { kind: 'zoom', factor: KEY_ZOOM };
    default:
      return null;
  }
}
