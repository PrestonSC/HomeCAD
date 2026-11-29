import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { Menu } from './menu-model';

interface Props {
  readonly menus: readonly Menu[];
  readonly onRun: (actionId: string) => void;
}

/** Entries you can actually choose: actions that are enabled. Separators and disabled items are skipped by the arrow keys. */
const selectable = (menu: Menu): string[] =>
  menu.entries.flatMap((e) => (e.type === 'action' && e.enabled ? [e.id] : []));

/**
 * The in-app menu bar (browser and dev builds; the Tauri app uses the native menu built from the same model).
 * Follows the WAI-ARIA menubar pattern: focus stays on the top-level button and `aria-activedescendant` names the active item.
 */
export function MenuBar({ menus, onRun }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const uid = useId();

  useEffect(() => {
    if (open === null) return;
    const away = (e: PointerEvent): void => {
      if (!root.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const openMenu = (i: number, first = true): void => {
    const items = selectable(menus[i]!);
    setOpen(i);
    setActive(first ? (items[0] ?? null) : (items[items.length - 1] ?? null));
    buttons.current[i]?.focus();
  };
  const close = (refocus: boolean): void => {
    if (open !== null && refocus) buttons.current[open]?.focus();
    setOpen(null);
    setActive(null);
  };
  const run = (id: string): void => {
    close(true);
    onRun(id);
  };

  const key = (e: KeyboardEvent<HTMLButtonElement>, i: number): void => {
    const n = menus.length;
    const items = selectable(menus[i]!);
    const idx = active ? items.indexOf(active) : -1;
    const stop = (): void => {
      e.preventDefault();
      e.stopPropagation();
    };
    switch (e.key) {
      case 'ArrowRight':
        stop();
        if (open !== null) openMenu((i + 1) % n);
        else buttons.current[(i + 1) % n]?.focus();
        break;
      case 'ArrowLeft':
        stop();
        if (open !== null) openMenu((i - 1 + n) % n);
        else buttons.current[(i - 1 + n) % n]?.focus();
        break;
      case 'ArrowDown':
        stop();
        if (open !== i) openMenu(i);
        else setActive(items[(idx + 1) % items.length] ?? null);
        break;
      case 'ArrowUp':
        stop();
        if (open !== i) openMenu(i, false);
        else setActive(items[(idx - 1 + items.length) % items.length] ?? null);
        break;
      case 'Home':
        if (open === i) {
          stop();
          setActive(items[0] ?? null);
        }
        break;
      case 'End':
        if (open === i) {
          stop();
          setActive(items[items.length - 1] ?? null);
        }
        break;
      case 'Enter':
      case ' ':
        stop();
        if (open === i && active) run(active);
        else if (open === i) close(true);
        else openMenu(i);
        break;
      case 'Escape':
        if (open !== null) {
          stop();
          close(true);
        }
        break;
      case 'Tab':
        close(false);
        break;
    }
  };

  return (
    <div
      ref={root}
      role="menubar"
      aria-label="Application menu"
      className="menubar"
      data-testid="menubar"
    >
      {menus.map((menu, i) => (
        <div key={menu.name} className="menu-wrap">
          <button
            ref={(el) => {
              buttons.current[i] = el;
            }}
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === i}
            aria-controls={open === i ? `${uid}-menu-${i}` : undefined}
            aria-activedescendant={open === i && active ? `${uid}-item-${active}` : undefined}
            className="menu-button"
            data-open={open === i}
            onClick={() => (open === i ? close(false) : openMenu(i))}
            onMouseEnter={() => open !== null && open !== i && openMenu(i)}
            onKeyDown={(e) => key(e, i)}
          >
            {menu.name}
          </button>
          {open === i && (
            <ul role="menu" id={`${uid}-menu-${i}`} aria-label={menu.name} className="menu-list">
              {menu.entries.map((entry, j) =>
                entry.type === 'separator' ? (
                  <li key={`sep-${j}`} role="separator" className="menu-separator" />
                ) : (
                  <li
                    key={entry.id}
                    id={`${uid}-item-${entry.id}`}
                    role="menuitem"
                    aria-disabled={!entry.enabled}
                    data-active={active === entry.id}
                    data-testid={`menu-item-${entry.id}`}
                    className="menu-item"
                    onMouseEnter={() => entry.enabled && setActive(entry.id)}
                    onClick={() => entry.enabled && run(entry.id)}
                  >
                    <span>{entry.label}</span>
                    {entry.shortcut && <kbd>{entry.shortcut}</kbd>}
                  </li>
                ),
              )}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
