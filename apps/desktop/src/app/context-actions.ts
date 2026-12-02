import type { ProjectDocument, SelectionItem } from '@homecad/core';
import type { AppController } from './app-controller';

export interface MenuEntry {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  readonly run: () => void;
}
export type MenuRow = MenuEntry | 'separator';

export interface ContextHooks {
  /** Zoom the camera to these. */
  readonly zoomTo: (items: readonly SelectionItem[]) => void;
  /** Start the Move tool on the selection (then drag it, or click a base point and a target). */
  readonly move?: () => void;
  /** Rename a group in place in the tree. */
  readonly rename: (groupId: string) => void;
}

type Thing = { readonly kind: 'assembly' | 'part'; readonly id: string };
type GroupItem = { readonly kind: 'group'; readonly id: string };
const isThing = (i: SelectionItem): i is Thing => i.kind === 'assembly' || i.kind === 'part';
const isGroup = (i: SelectionItem): i is GroupItem => i.kind === 'group';

/**
 * The quick actions for what is selected: delete, hide, group, take out of a group, move to another group, explode or rebuild, zoom to.
 * A group has its own: rename, where new things go, ungroup. Pure: it only reads the document and returns what each entry would do.
 */
export function contextRows(
  app: AppController,
  doc: ProjectDocument,
  items: readonly SelectionItem[],
  hooks: ContextHooks,
): MenuRow[] {
  const rows: MenuRow[] = [];
  const sep = (): void => {
    if (rows.length > 0 && rows.at(-1) !== 'separator') rows.push('separator');
  };
  const things = items.filter(isThing);
  const groups = items.filter(isGroup);
  const n = things.length;
  const hiddenOf = (i: SelectionItem): boolean =>
    i.kind === 'part'
      ? Boolean(doc.parts[i.id]?.hidden)
      : i.kind === 'assembly'
        ? Boolean(doc.assemblies[i.id]?.hidden)
        : false;
  const groupOf = (i: SelectionItem): string | null | undefined =>
    i.kind === 'part'
      ? doc.parts[i.id]?.groupId
      : i.kind === 'assembly'
        ? doc.assemblies[i.id]?.groupId
        : undefined;

  if (groups.length === 1 && n === 0) {
    const g = groups[0]!;
    const isActive = app.getSnapshot().activeGroupId === g.id;
    rows.push({
      id: 'group.rename',
      label: 'Rename…',
      hint: 'F2',
      run: () => hooks.rename(g.id),
    });
    rows.push({
      id: 'group.active',
      label: isActive ? 'Stop putting new things in it' : 'Put new things in this group',
      run: () => app.setActiveGroup(isActive ? null : g.id),
    });
    rows.push({
      id: 'group.select',
      label: 'Select everything in it',
      run: () =>
        app.selection.select(
          (doc.groups[g.id]?.memberIds ?? []).flatMap((m): SelectionItem[] =>
            doc.assemblies[m]
              ? [{ kind: 'assembly', id: m }]
              : doc.parts[m]
                ? [{ kind: 'part', id: m }]
                : [],
          ),
          'replace',
        ),
    });
    sep();
    rows.push({ id: 'zoom', label: 'Zoom to', run: () => hooks.zoomTo(items) });
    sep();
    rows.push({ id: 'ungroup', label: 'Ungroup', run: () => app.ungroupSelection() });
    rows.push({
      id: 'delete',
      label: 'Delete group',
      hint: 'Del',
      danger: true,
      run: () => app.deleteItems(groups),
    });
    return rows;
  }

  if (n > 0) {
    const anyVisible = things.some((i) => !hiddenOf(i));
    rows.push({ id: 'zoom', label: 'Zoom to', run: () => hooks.zoomTo(things) });
    if (hooks.move)
      rows.push({
        id: 'move',
        label: 'Move',
        hint: 'drag it',
        run: hooks.move,
      });
    rows.push({
      id: 'hide',
      label: anyVisible ? (n > 1 ? 'Hide them' : 'Hide') : n > 1 ? 'Show them' : 'Show',
      run: () => app.setItemsHidden(things, anyVisible),
    });
    const wallIds = things.filter(
      (i) => i.kind === 'assembly' && doc.assemblies[i.id]?.type === 'wall',
    );
    if (wallIds.length > 0)
      rows.push({
        id: 'floor-on-walls',
        label:
          wallIds.length > 1
            ? 'Build a floor on top of these walls'
            : 'Build a floor on top of this wall',
        run: () => app.buildFloorOnWalls(wallIds.map((i) => i.id)),
      });
    sep();
    const free = things.filter((i) => !groupOf(i));
    if (free.length >= 2)
      rows.push({
        id: 'group',
        label: 'Group them',
        hint: 'Ctrl+G',
        run: () => app.groupSelection(),
      });
    const inGroup = things.filter((i) => groupOf(i));
    if (inGroup.length > 0)
      rows.push({
        id: 'ungroup-out',
        label: 'Take out of its group',
        run: () => app.moveToGroup(inGroup, null),
      });
    const targets = Object.values(doc.groups)
      .filter((g) => g.meta?.['component'] === undefined && !g.componentId)
      .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
      .slice(0, 12);
    for (const g of targets)
      if (things.some((i) => groupOf(i) !== g.id))
        rows.push({
          id: `move:${g.id}`,
          label: `Move to “${g.name || 'Group'}”`,
          run: () => app.moveToGroup(things, g.id),
        });
    sep();
    const single = n === 1 ? things[0]! : null;
    if (single?.kind === 'assembly')
      rows.push({
        id: 'explode',
        label: 'Explode into parts',
        run: () => app.explodeAssembly(single.id),
      });
    if (single?.kind === 'part') {
      const from = doc.parts[single.id]?.explodedFrom;
      if (from && (doc.meta?.['exploded'] as Record<string, unknown> | undefined)?.[from])
        rows.push({
          id: 'rebuild',
          label: 'Rebuild the assembly it came from',
          run: () => app.rebuildExploded(from),
        });
    }
    sep();
    rows.push({
      id: 'delete',
      label: n > 1 ? `Delete ${n} things` : 'Delete',
      hint: 'Del',
      danger: true,
      run: () => app.deleteItems(things),
    });
  }
  while (rows.at(-1) === 'separator') rows.pop();
  return rows;
}
