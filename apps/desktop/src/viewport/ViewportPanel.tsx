import { useEffect, useRef } from 'react';
import { Viewport3D } from './viewport';
import type { ResolvedPart } from '@homecad/geometry';
import type { StandardView, ViewState } from './view-state';

/** Lets actions (menu, keys) drive whichever viewport is currently mounted, and keeps the camera when the tab is switched away and back. */
export class ViewportBridge {
  private current: Viewport3D | null = null;
  private saved: ViewState | undefined;
  private parts: readonly ResolvedPart[] = [];
  attach(v: Viewport3D): void {
    this.current = v;
    v.setParts(this.parts);
  }
  /** Remembered, so a viewport mounted later (after a tab switch) starts with the current parts. */
  setParts(parts: readonly ResolvedPart[]): void {
    this.parts = parts;
    this.current?.setParts(parts);
  }
  detach(): void {
    this.saved = this.current?.dispose() ?? this.saved;
    this.current = null;
  }
  get lastState(): ViewState | undefined {
    return this.current?.state ?? this.saved;
  }
  goTo = (view: StandardView): void => this.current?.goTo(view);
  frame = (): void => this.current?.fit();
  toggleProjection = (): void => this.current?.toggleProjection();
}

const prefersDark = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

export function ViewportPanel({ bridge }: { readonly bridge: ViewportBridge }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const initial = bridge.lastState;
    const v = new Viewport3D({
      container: el,
      dark: prefersDark(),
      ...(initial ? { initial } : {}),
    });
    if (!initial) v.home(false);
    bridge.attach(v);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onTheme = (): void => v.setDark(mq.matches);
    mq.addEventListener('change', onTheme);
    return () => {
      mq.removeEventListener('change', onTheme);
      bridge.detach();
    };
  }, [bridge]);
  return (
    <div
      ref={host}
      className="viewport"
      data-testid="viewport-3d"
      role="application"
      aria-label="3D viewport. Drag with the middle button to orbit, Shift and middle to pan, wheel to zoom."
    />
  );
}
