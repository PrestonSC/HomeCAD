import { clamp } from './layout';

/**
 * +1 when dragging the handle toward the end of the screen (right/down) makes the panel bigger (a left sidebar, or any panel
 * above/left of its handle), -1 when it makes it smaller (a right sidebar, or the bottom drawer, which grows upward).
 */
export type GrowDirection = 1 | -1;

export const sizeFromDrag = (
  startSize: number,
  pointerDelta: number,
  grow: GrowDirection,
  min: number,
  max: number,
): number => clamp(Math.round(startSize + pointerDelta * grow), min, max);

export const KEY_STEP = 16;
export const KEY_STEP_BIG = 64;

export type SplitterOrientation = 'vertical' | 'horizontal'; // the handle's own orientation: a vertical bar resizes widths

export type SplitterKeyResult =
  | { readonly kind: 'size'; readonly size: number }
  | { readonly kind: 'toggle' }
  | { readonly kind: 'none' };

/** Keyboard behaviour of a resize handle (WAI-ARIA window splitter pattern). */
export function splitterKey(
  key: string,
  shift: boolean,
  size: number,
  orientation: SplitterOrientation,
  grow: GrowDirection,
  min: number,
  max: number,
): SplitterKeyResult {
  const step = shift ? KEY_STEP_BIG : KEY_STEP;
  const forward = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
  const backward = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
  switch (key) {
    case forward:
      return { kind: 'size', size: clamp(size + step * grow, min, max) };
    case backward:
      return { kind: 'size', size: clamp(size - step * grow, min, max) };
    case 'Home':
      return { kind: 'size', size: grow === 1 ? min : max };
    case 'End':
      return { kind: 'size', size: grow === 1 ? max : min };
    case 'Enter':
    case ' ':
      return { kind: 'toggle' };
    default:
      return { kind: 'none' };
  }
}
