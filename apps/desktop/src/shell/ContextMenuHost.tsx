import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useApp, useAppState } from '../app/app-context';
import { contextMenu } from '../app/context-menu';
import { contextRows, type MenuEntry } from '../app/context-actions';
import { selectionKey, type SelectionItem } from '@homecad/core';

/** The right-click menu: shown where the pointer was, closed by Escape, a click elsewhere, scrolling or choosing something. */
export function ContextMenuHost({
  zoomTo,
  move,
}: {
  readonly zoomTo: (items: readonly SelectionItem[]) => void;
  readonly move?: () => void;
}) {
  const app = useApp();
  const { doc } = useAppState();
  const state = useSyncExternalStore(contextMenu.subscribe, contextMenu.getState);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [focus, setFocus] = useState(0);
  const rows = state?.rows
    ? [...state.rows]
    : state
      ? contextRows(app, doc, state.items, {
          zoomTo,
          ...(move ? { move } : {}),
          rename: (id) => contextMenu.renameRequested?.(id),
        })
      : [];
  const entries = rows.filter((r): r is MenuEntry => r !== 'separator');

  // keep it on screen
  useLayoutEffect(() => {
    if (!state || !ref.current) return setPos(null);
    const r = ref.current.getBoundingClientRect();
    setPos({
      x: Math.max(4, Math.min(state.x, window.innerWidth - r.width - 4)),
      y: Math.max(4, Math.min(state.y, window.innerHeight - r.height - 4)),
    });
    setFocus(0);
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const close = (): void => contextMenu.close();
    const away = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close();
    };
    // picking something else (in the tree or the view) puts the menu away too
    const unselect = app.selection.subscribe((now, before) => {
      // hovering also notifies; only a different selection closes it
      if (
        now.selection.items.map(selectionKey).join('|') !==
        before.selection.items.map(selectionKey).join('|')
      )
        close();
    });
    window.addEventListener('keydown', esc, true);
    window.addEventListener('mousedown', away, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('wheel', close, { passive: true });
    return () => {
      unselect();
      window.removeEventListener('keydown', esc, true);
      window.removeEventListener('mousedown', away, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('wheel', close);
    };
  }, [state, app]);

  if (!state || entries.length === 0) return null;
  const choose = (e: MenuEntry): void => {
    contextMenu.close();
    if (!e.disabled) e.run();
  };
  let idx = -1;
  return createPortal(
    <div
      ref={ref}
      className="context-menu"
      role="menu"
      aria-label="Actions"
      data-testid="context-menu"
      style={{
        left: pos?.x ?? state.x,
        top: pos?.y ?? state.y,
        visibility: pos ? 'visible' : 'hidden',
      }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          contextMenu.close();
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          setFocus((f) => (f + 1) % entries.length);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setFocus((f) => (f - 1 + entries.length) % entries.length);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          choose(entries[focus]!);
        }
      }}
    >
      {rows.map((r, i) => {
        if (r === 'separator') return <hr key={`s${i}`} />;
        idx++;
        const mine = idx;
        return (
          <button
            key={r.id}
            type="button"
            role="menuitem"
            className="context-item"
            data-danger={r.danger ? 'true' : undefined}
            data-focus={mine === focus ? 'true' : undefined}
            data-testid={`context-${r.id}`}
            disabled={r.disabled}
            ref={(el) => {
              if (el && mine === focus && pos) el.focus({ preventScroll: true });
            }}
            onMouseEnter={() => setFocus(mine)}
            onClick={() => choose(r)}
          >
            <span>{r.label}</span>
            {r.hint ? <kbd>{r.hint}</kbd> : null}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
