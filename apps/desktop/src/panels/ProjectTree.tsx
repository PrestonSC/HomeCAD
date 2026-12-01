import { selectionKey, type SelectionItem } from '@homecad/core';
import { resolverForProject } from '@homecad/catalog';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type KeyboardEvent,
} from 'react';
import { useApp, useAppState, useSelectionState } from '../app/app-context';
import { contextMenu } from '../app/context-menu';
import {
  ancestorsOf,
  buildTree,
  clickSelection,
  flatten,
  type Row,
  type TreeNode,
} from './tree-model';

/** A colour for a group, the same wherever it is shown. */
export function groupColor(id: string): string {
  const palette = [
    '#2563eb',
    '#16a34a',
    '#d97706',
    '#9333ea',
    '#0891b2',
    '#db2777',
    '#65a30d',
    '#dc2626',
  ];
  // FNV-1a over the whole id (ids end in random characters, so a plain sum bunches groups into the same colour)
  let h = 0x811c9dc5;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return palette[(h >>> 8) % palette.length]!;
}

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
  // a right-click menu on a group can ask for it to be renamed here
  useEffect(() => {
    contextMenu.renameRequested = (id) => {
      setExpanded((e) => new Set([...e, 'groups']));
      setEditing(`group:${id}`);
    };
    return () => {
      contextMenu.renameRequested = null;
    };
  }, []);
  const [ghost, setGhost] = useState<{ x: number; y: number; label: string } | null>(null);
  const suppressClick = useRef(false);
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

  // Dragging a row onto a group (done with the pointer itself: the webview's own drag and drop is not reliable in a desktop app).
  // Dragging a selected row takes the whole selection with it; any other row goes alone. Dropping on a group, or on any row inside it,
  // moves it there; dropping on the Groups heading takes it out of its group.
  const pressDrag = (e: ReactPointerEvent<HTMLDivElement>, item: SelectionItem): void => {
    if (e.button !== 0) return;
    const sel = selection.items.some((i) => selectionKey(i) === selectionKey(item))
      ? selection.items
      : [item];
    const items = sel.filter((i) => i.kind === 'assembly' || i.kind === 'part');
    const st = {
      items,
      sx: e.clientX,
      sy: e.clientY,
      active: false,
      target: null as string | null,
    };
    const targetAt = (x: number, y: number): string | null => {
      const el = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest(
        '[data-drop-group]',
      );
      return el ? el.getAttribute('data-drop-group') : null;
    };
    const move = (ev: PointerEvent): void => {
      if (!st.active && Math.hypot(ev.clientX - st.sx, ev.clientY - st.sy) < 6) return;
      if (!st.active) document.body.style.userSelect = 'none';
      st.active = true;
      st.target = targetAt(ev.clientX, ev.clientY);
      setDropKey(st.target);
      setGhost({
        x: ev.clientX,
        y: ev.clientY,
        label: items.length === 1 ? 'Move 1 item' : `Move ${items.length} items`,
      });
    };
    const end = (ev: PointerEvent): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      document.body.style.userSelect = '';
      setGhost(null);
      setDropKey(null);
      if (!st.active) return;
      // the click that follows a drag is not a selection
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      const t = ev.type === 'pointercancel' ? null : targetAt(ev.clientX, ev.clientY);
      if (t !== null) app.moveToGroup(items, t === '' ? null : t);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  if (rows.length === 0) return <p className="muted">Nothing here yet.</p>;
  const picked = selection.items.filter((i) => i.kind === 'assembly' || i.kind === 'part').length;
  const groupsPicked = selection.items.filter((i) => i.kind === 'group').length;
  return (
    <>
      <div className="group-bar" role="group" aria-label="Groups" data-testid="group-bar">
        <div className="group-buttons">
          <button
            type="button"
            data-testid="tree-group"
            className={picked >= 2 ? 'primary' : ''}
            disabled={picked < 2}
            title="Group the selected things (Ctrl+G). Select several: Ctrl-click a row for a range, Shift-click to add one."
            onClick={() => app.groupSelection()}
          >
            Group selected
          </button>
          <button
            type="button"
            data-testid="tree-new-group"
            title="Make an empty group; new things you draw or place go into it"
            onClick={() => {
              const id = app.newGroup();
              if (id) {
                // open the Groups section so the new row is there to name
                setExpanded((e) => new Set([...e, 'groups']));
                setEditing(`group:${id}`);
              }
            }}
          >
            + New group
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
          className="group-active"
          data-testid="group-active"
          data-on={activeGroupId ? 'true' : 'false'}
          style={
            activeGroupId
              ? ({ '--group-color': groupColor(activeGroupId) } as React.CSSProperties)
              : undefined
          }
        >
          <span className="group-active-dot" aria-hidden="true" />
          <div className="group-active-text">
            {activeGroupId ? (
              <>
                New things go into <strong>{doc.groups[activeGroupId]?.name || 'the group'}</strong>
              </>
            ) : (
              <span className="muted">New things are not going into a group</span>
            )}
          </div>
          <select
            aria-label="Put new things in this group"
            data-testid="active-group"
            value={activeGroupId ?? ''}
            onChange={(e) => app.setActiveGroup(e.target.value || null)}
          >
            <option value="">No group</option>
            {Object.values(doc.groups)
              .filter((g) => g.meta?.['component'] === undefined && !g.componentId)
              .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name || 'Group'}
                </option>
              ))}
          </select>
        </div>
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
          const rowGroup =
            gid ??
            (node.key.startsWith('group:') ? node.key.slice(6, node.key.indexOf('>')) : null);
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
              data-drop={
                dropKey !== null &&
                ((gid !== null && gid === dropKey) || (node.key === 'groups' && dropKey === ''))
                  ? 'true'
                  : undefined
              }
              data-in-group={
                node.key.startsWith('group:') && node.kind !== 'group' ? 'true' : undefined
              }
              style={{
                paddingLeft: 6 + depth * 14,
                ...(rowGroup
                  ? ({ '--group-color': groupColor(rowGroup) } as React.CSSProperties)
                  : {}),
              }}
              data-active-group={gid !== null && gid === activeGroupId ? 'true' : undefined}
              data-drop-group={
                gid !== null ? gid : node.key === 'groups' ? '' : (rowGroup ?? undefined)
              }
              onPointerDown={(e) => {
                if (node.item?.kind === 'assembly' || node.item?.kind === 'part')
                  pressDrag(e, node.item);
              }}
              onContextMenu={(e) => {
                const item = node.item;
                if (!item) return;
                e.preventDefault();
                // the menu is for the selection; a row outside it becomes the selection first
                const inside = selection.items.some((i) => selectionKey(i) === selectionKey(item));
                const items = inside ? selection.items : [item];
                if (!inside) app.selection.select([item], 'replace');
                setFocusKey(node.key);
                contextMenu.open({ x: e.clientX, y: e.clientY, items, source: 'tree' });
              }}
              onDoubleClick={() => node.kind === 'group' && setEditing(node.key)}
              onFocus={() => setFocusKey(node.key)}
              onClick={(e) => {
                if (suppressClick.current) return;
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
              {gid !== null ? <span className="tree-group-dot" aria-hidden="true" /> : null}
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
                  {gid === activeGroupId ? '●' : '○'}
                </button>
              ) : null}
              {node.hidden ? <span className="tree-badge">hidden</span> : null}
            </div>
          );
        })}
      </div>
      {ghost ? (
        <div
          className="drag-ghost"
          data-testid="drag-ghost"
          style={{ left: ghost.x + 12, top: ghost.y + 8 }}
        >
          {ghost.label}
        </div>
      ) : null}
    </>
  );
}
