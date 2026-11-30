import { useEffect, useMemo, useRef, useState } from 'react';
import type { SearchEntry } from '../shell/search-model';

/**
 * The search palette (Ctrl+K): type to find a command, a tool, something in the project or a catalog item; arrows move,
 * Enter does it, Escape closes. The entries are made by the caller, so this is only the list and the keys.
 */
export function SearchDialog({
  entries,
  moreFor,
  onChoose,
  onClose,
}: {
  readonly entries: (query: string) => readonly SearchEntry[];
  /** Extra entries that depend on the query (the catalog is too big to list up front). */
  readonly moreFor?: (query: string) => readonly SearchEntry[];
  readonly onChoose: (entry: SearchEntry) => void;
  readonly onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    input.current?.focus();
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  const results = useMemo(
    () => [...entries(query), ...(moreFor && query.trim() ? moreFor(query) : [])],
    [entries, moreFor, query],
  );
  const at = Math.min(index, Math.max(0, results.length - 1));
  useEffect(() => {
    dialog.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [at, results]);
  const pick = (e: SearchEntry | undefined): void => {
    if (e && !e.disabled) onChoose(e);
  };
  let lastGroup = '';
  return (
    <dialog
      ref={dialog}
      className="dialog search-dialog"
      aria-label="Search"
      data-testid="search-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
    >
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-expanded="true"
        aria-controls="search-results"
        aria-activedescendant={results[at] ? `search-${results[at]!.key}` : undefined}
        aria-label="Search commands, tools, your project and the catalog"
        placeholder="Search commands, tools, your project, the catalog…"
        data-testid="search-input"
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setIndex(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setIndex(Math.min(results.length - 1, at + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setIndex(Math.max(0, at - 1));
          } else if (e.key === 'Escape') {
            e.preventDefault(); // a search box would clear itself first
            onClose();
          } else if (e.key === 'Enter') {
            e.preventDefault();
            pick(results[at]);
          }
        }}
      />
      <div id="search-results" role="listbox" className="search-results">
        {results.length === 0 ? <p className="muted">Nothing matches “{query}”.</p> : null}
        {results.map((r, i) => {
          const heading = r.group !== lastGroup;
          lastGroup = r.group;
          return (
            <div key={r.key}>
              {heading ? <h4 className="search-group">{r.group}</h4> : null}
              <div
                id={`search-${r.key}`}
                role="option"
                aria-selected={i === at}
                aria-disabled={r.disabled || undefined}
                className="search-row"
                data-testid="search-result"
                onMouseMove={() => setIndex(i)}
                onClick={() => pick(r)}
              >
                <span>{r.title}</span>
                <span className="muted">{r.detail}</span>
              </div>
            </div>
          );
        })}
      </div>
    </dialog>
  );
}
