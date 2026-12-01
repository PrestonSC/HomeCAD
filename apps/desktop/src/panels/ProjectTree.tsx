import { selectionKey, type SelectionItem } from '@homecad/core';
import { resolverForProject } from '@homecad/catalog';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useApp, useAppState, useSelectionState } from '../app/app-context';
import {
  ancestorsOf,
  buildTree,
  clickSelection,
  flatten,
  type Row,
  type TreeNode,
} from './tree-model';

const itemKeyOf = (n: TreeNode): string | null => (n.item ? selectionKey(n.item) : null);

/** The project tree (WAI-ARIA tree pattern): arrows move, Right/Left expand and collapse, Enter or Space selects. */
export function ProjectTree() {
  const app = useApp();
  const { doc } = useAppState();
  const { selection } = useSelectionState();
  const resolver = useMemo(() => resolverForProject(doc), [doc]);
  const tree = useMemo(() => buildTree(doc, (id) => resolver.get(id)?.name), [doc, resolver]);

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set(['site']));
  const [focusKey, setFocusKey] = useState<string>('site');
  const rows = useMemo(() => flatten(tree, expanded), [tree, expanded]);
  const selectedKeys = useMemo(() => new Set(selection.items.map(selectionKey)), [selection]);
  const refs = useRef(new Map<string, HTMLDivElement>());

  // Reveal what was selected elsewhere (the viewport) by opening its ancestors.
  const lastReveal = useRef('');
  useEffect(() => {
    const first = selection.items[0];
    const key = first ? selectionKey(first) : '';
    if (key === lastReveal.current) return;
    lastReveal.current = key;
    if (!key) return;
    const open = ancestorsOf(tree, itemKeyOf, key);
    if (open.length > 0) setExpanded((e) => new Set([...e, ...open]));
  }, [selection, tree]);

  const toggle = useCallback((key: string, open?: boolean) => {
    setExpanded((e) => {
      const next = new Set(e);
      if (open ?? !next.has(key)) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const anchor = useRef<string | null>(null);
  const choose = (row: Row, e: { ctrlKey: boolean; shiftKey: boolean; metaKey: boolean }): void => {
    const c = clickSelection(rows, anchor.current, row, {
      ctrl: e.ctrlKey,
      shift: e.shiftKey,
      meta: e.metaKey,
    });
    if (!c) return;
    anchor.current = c.anchor;
    app.selection.select(c.items, c.mode);
  };

  const focusRow = (key: string): void => {
    setFocusKey(key);
    refs.current.get(key)?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    const i = Math.max(
      0,
      rows.findIndex((r) => r.node.key === focusKey),
    );
    const row: Row | undefined = rows[i];
    if (!row) return;
    const move = (to: number): void => {
      const target = rows[Math.min(rows.length - 1, Math.max(0, to))];
      if (target) focusRow(target.node.key);
    };
    switch (e.key) {
      case 'ArrowDown':
        move(i + 1);
        break;
      case 'ArrowUp':
        move(i - 1);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(rows.length - 1);
        break;
      case 'ArrowRight':
        if (row.node.children.length > 0 && !row.expanded) toggle(row.node.key, true);
        else move(i + 1);
        break;
      case 'ArrowLeft':
        if (row.expanded) toggle(row.node.key, false);
        else {
          // go to the parent: the nearest previous row that is shallower
          for (let j = i - 1; j >= 0; j--)
            if (rows[j]!.depth < row.depth) {
              move(j);
              break;
            }
        }
        break;
      case 'Enter':
      case ' ':
        choose(row, e);
        if (!row.node.item) toggle(row.node.key);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  if (rows.length === 0) return <p className="muted">Nothing here yet.</p>;
  const picked = selection.items.filter((i) => i.kind === 'assembly' || i.kind === 'part').length;
  const groupsPicked = selection.items.filter((i) => i.kind === 'group').length;
  return (
    <>
      <div className="tree-actions" role="group" aria-label="Group">
        <button
          type="button"
          data-testid="tree-group"
          disabled={picked < 2}
          title="Group the selected things (Ctrl+G). Shift-click rows to select several."
          onClick={() => app.groupSelection()}
        >
          Group
        </button>
        <button
          type="button"
          data-testid="tree-ungroup"
          disabled={groupsPicked === 0}
          title="Break the selected group up (Ctrl+Shift+G)"
          onClick={() => app.ungroupSelection()}
        >
          Ungroup
        </button>
      </div>
      <div
        role="tree"
        aria-label="Project tree"
        aria-multiselectable="true"
        className="tree"
        data-testid="project-tree"
        onKeyDown={onKeyDown}
      >
        {rows.map(({ node, depth, expanded: open }) => {
          const selected = node.item !== null && selectedKeys.has(selectionKey(node.item));
          return (
            <div
              key={node.key}
              ref={(el) => {
                if (el) refs.current.set(node.key, el);
                else refs.current.delete(node.key);
              }}
              role="treeitem"
              aria-level={depth + 1}
              aria-selected={node.item ? selected : undefined}
              aria-expanded={node.children.length > 0 ? open : undefined}
              tabIndex={node.key === focusKey ? 0 : -1}
              className="tree-row"
              data-kind={node.kind}
              data-selected={selected}
              data-hidden={node.hidden ? 'true' : undefined}
              data-testid={`tree-${node.key}`}
              style={{ paddingLeft: 6 + depth * 14 }}
              onFocus={() => setFocusKey(node.key)}
              onClick={(e) => {
                setFocusKey(node.key);
                if (node.item) choose({ node, depth, expanded: open }, e);
                else if (node.kind !== 'more') toggle(node.key);
              }}
            >
              <span
                className="tree-twisty"
                aria-hidden="true"
                onClick={(e) => {
                  e.stopPropagation();
                  if (node.children.length > 0) toggle(node.key);
                }}
              >
                {node.children.length > 0 ? (open ? '▾' : '▸') : ''}
              </span>
              <span className="tree-label">{node.label}</span>
              {node.hidden ? <span className="tree-badge">hidden</span> : null}
            </div>
          );
        })}
      </div>
    </>
  );
}
