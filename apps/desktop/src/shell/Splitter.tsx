import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import {
  sizeFromDrag,
  splitterKey,
  type GrowDirection,
  type SplitterOrientation,
} from './splitter-math';

interface Props {
  readonly orientation: SplitterOrientation;
  readonly label: string;
  /** Current size of the panel this handle resizes (the stored size, even while collapsed). */
  readonly size: number;
  readonly min: number;
  readonly max: number;
  readonly grow: GrowDirection;
  readonly collapsed: boolean;
  readonly onResize: (size: number) => void;
  readonly onToggle: () => void;
  readonly onReset: () => void;
  readonly testId: string;
}

/** A drag handle between panels: pointer, keyboard (arrows, Home/End, Enter to collapse) and double-click to reset. */
export function Splitter({
  orientation,
  label,
  size,
  min,
  max,
  grow,
  collapsed,
  onResize,
  onToggle,
  onReset,
  testId,
}: Props) {
  const drag = useRef<{ start: number; size: number } | null>(null);
  const axis = (e: { clientX: number; clientY: number }): number =>
    orientation === 'vertical' ? e.clientX : e.clientY;

  const down = (e: PointerEvent<HTMLDivElement>): void => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { start: axis(e), size: collapsed ? 0 : size };
    e.preventDefault();
  };
  const move = (e: PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (d) onResize(sizeFromDrag(d.size, axis(e) - d.start, grow, min, max));
  };
  const up = (e: PointerEvent<HTMLDivElement>): void => {
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>): void => {
    const r = splitterKey(e.key, e.shiftKey, size, orientation, grow, min, max);
    if (r.kind === 'none') return;
    e.preventDefault();
    if (r.kind === 'size') onResize(r.size);
    else onToggle();
  };

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={collapsed ? 0 : size}
      aria-valuemin={0}
      aria-valuemax={max}
      tabIndex={0}
      className={`splitter splitter-${orientation}`}
      data-testid={testId}
      data-collapsed={collapsed}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
      onDoubleClick={onReset}
    />
  );
}
