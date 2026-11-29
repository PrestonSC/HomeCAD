import { useRef, type KeyboardEvent } from 'react';

export interface TabDef<T extends string> {
  readonly id: T;
  readonly label: string;
}

interface Props<T extends string> {
  readonly label: string;
  readonly tabs: readonly TabDef<T>[];
  readonly value: T;
  /** `false` while the tab's panel is hidden (e.g. a collapsed drawer): no tab looks selected. */
  readonly open?: boolean;
  readonly onSelect: (id: T) => void;
  readonly idPrefix: string;
}

/** An accessible tab list (WAI-ARIA tabs pattern): arrow keys move between tabs, Home/End jump to the ends. */
export function TabStrip<T extends string>({
  label,
  tabs,
  value,
  open = true,
  onSelect,
  idPrefix,
}: Props<T>) {
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const key = (e: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    const last = tabs.length - 1;
    const target =
      e.key === 'ArrowRight'
        ? index === last
          ? 0
          : index + 1
        : e.key === 'ArrowLeft'
          ? index === 0
            ? last
            : index - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null;
    if (target === null) return;
    e.preventDefault();
    const t = tabs[target]!;
    refs.current.get(t.id)?.focus();
    onSelect(t.id);
  };
  return (
    <div role="tablist" aria-label={label} className="tabstrip">
      {tabs.map((t, i) => {
        const selected = open && t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              if (el) refs.current.set(t.id, el);
            }}
            role="tab"
            id={`${idPrefix}-tab-${t.id}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel`}
            tabIndex={t.id === value ? 0 : -1}
            className="tab"
            onClick={() => onSelect(t.id)}
            onKeyDown={(e) => key(e, i)}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
