import { selectionKey, type SelectionItem } from '@homecad/core';
import { resolverForProject } from '@homecad/catalog';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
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
  const { doc, activeGroupId } = useAppState();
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

  const [editing, setEditing] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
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

  const DRAG_TYPE = 'application/x-homecad-items';
  const dragStart = (e: DragEvent<HTMLDivElement>, item: SelectionItem): void => {
    // dragging a selected row takes the whole selection with it; any other row goes alone
    const sel = selection.items.some((i) => selectionKey(i) === selectionKey(item))
      ? selection.items
      : [item];
    const movable = sel.filter((i) => i.kind === 'assembly' || i.kind === 'part');
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(movable));
    e.dataTransfer.effectAllowed = 'move';
  };
  const dropOn = (e: DragEvent<HTMLDivElement>, groupId: string | null): void => {
    e.preventDefault();
    setDropKey(null);
    try {
      const items = JSON.parse(e.dataTransfer.getData(DRAG_TYPE) || '[]') as SelectionItem[];
      if (items.length > 0) app.moveToGroup(items, groupId);
    } catch {
      /* not ours */
    }
  };
  const acceptsDrop = (e: DragEvent<HTMLDivElement>): boolean =>
    e.dataTransfer.types.includes(DRAG_TYPE);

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
          data-testid="tree-new-group"
          title="Make an empty group; new things you draw or place go into it until you pick another"
          onClick={() => {
            const id = app.newGroup();
            if (id) setEditing(`group:${id}`);
          }}
        >
          New group
        </button>
        <label
          className="tree-active-group"
          title="New things you draw or place are put in this group"
        >
          Put new things in{' '}
          <select
            data-testid="active-group"
            value={activeGroupId ?? ''}
            onChange={(e) => app.setActiveGroup(e.target.value || null)}
          >
            <option value="">(no group)</option>
            {Object.values(doc.groups)
              .filter((g) => g.meta?.['component'] === undefined && !g.componentId)
              .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name || 'Group'}
                </option>
              ))}
          </select>
        </label>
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
          const gid = node.item?.kind === 'group' ? node.item.id : null;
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
              data-drop={dropKey === node.key ? 'true' : undefined}
              data-active-group={gid !== null && gid === activeGroupId ? 'true' : undefined}
              draggable={node.item?.kind === 'assembly' || node.item?.kind === 'part'}
              onDragStart={(e) => node.item && dragStart(e, node.item)}
              onDragOver={(e) => {
                // a group takes what is dropped on it; so does the Groups heading (to take things out of their group)
                if ((node.kind === 'group' || node.key === 'groups') && acceptsDrop(e)) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropKey !== node.key) setDropKey(node.key);
                }
              }}
              onDragLeave={() => dropKey === node.key && setDropKey(null)}
              onDrop={(e) => {
                if (gid !== null) dropOn(e, gid);
                else if (node.key === 'groups') dropOn(e, null);
              }}
              onDoubleClick={() => node.kind === 'group' && setEditing(node.key)}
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
              {editing === node.key && gid !== null ? (
                <input
                  className="tree-rename"
                  data-testid="tree-rename"
                  aria-label="Group name"
                  defaultValue={node.label}
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      app.renameGroup(gid!, e.currentTarget.value);
                      setEditing(null);
                    } else if (e.key === 'Escape') setEditing(null);
                  }}
                  onBlur={(e) => {
                    if (editing === node.key) app.renameGroup(gid!, e.currentTarget.value);
                    setEditing(null);
                  }}
                />
              ) : (
                <span className="tree-label">{node.label}</span>
              )}
              {gid !== null ? (
                <button
                  type="button"
                  className="tree-badge tree-active-btn"
                  data-testid={`tree-activate-${gid}`}
                  aria-pressed={gid === activeGroupId}
                  title={
                    gid === activeGroupId
                      ? 'New things go into this group (click to stop)'
                      : 'Put new things into this group'
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    app.setActiveGroup(gid === activeGroupId ? null : gid);
                  }}
                >
                  {gid === activeGroupId ? '● new things go here' : '○'}
                </button>
              ) : null}
              {node.hidden ? <span className="tree-badge">hidden</span> : null}
            </div>
          );
        })}
      </div>
    </>
  );
}
