import type { Id } from '../ids';
import type { ProjectDocument, RoleKey } from '../schema';

export type SelectableKind = 'structure' | 'level' | 'assembly' | 'part' | 'annotation' | 'group';

/**
 * What can be selected: a stored entity, or one part an assembly generates (addressed by its role key, ADR-0004).
 * Clicking selects the assembly; drilling in (Tab) selects a generated part.
 */
export type SelectionItem =
  | { readonly kind: SelectableKind; readonly id: Id }
  | { readonly kind: 'generatedPart'; readonly assemblyId: Id; readonly roleKey: RoleKey };

export interface Selection {
  /** In the order they were selected, no duplicates. */
  readonly items: readonly SelectionItem[];
}

export const EMPTY_SELECTION: Selection = { items: [] };

export type SelectMode = 'replace' | 'add' | 'toggle' | 'remove';

/** Stable string key, unique per item. */
export function selectionKey(item: SelectionItem): string {
  return item.kind === 'generatedPart'
    ? `generatedPart:${item.assemblyId}#${item.roleKey}`
    : `${item.kind}:${item.id}`;
}

/** The id a generated part has at runtime (`${assemblyId}#${roleKey}`). */
export const generatedPartId = (assemblyId: Id, roleKey: RoleKey): string =>
  `${assemblyId}#${roleKey}`;

export function parseGeneratedPartId(id: string): { assemblyId: Id; roleKey: RoleKey } | null {
  const i = id.indexOf('#');
  return i > 0 && i < id.length - 1
    ? { assemblyId: id.slice(0, i), roleKey: id.slice(i + 1) }
    : null;
}

export const selectionOf = (items: readonly SelectionItem[]): Selection =>
  applySelection(EMPTY_SELECTION, items, 'replace');

export const isSelected = (sel: Selection, item: SelectionItem): boolean =>
  sel.items.some((i) => selectionKey(i) === selectionKey(item));

/** Combines `items` with the current selection: replace, add, toggle (shift-click) or remove. */
export function applySelection(
  sel: Selection,
  items: readonly SelectionItem[],
  mode: SelectMode,
): Selection {
  const map = new Map(sel.items.map((i) => [selectionKey(i), i]));
  if (mode === 'replace') map.clear();
  for (const item of items) {
    const key = selectionKey(item);
    if (mode === 'remove' || (mode === 'toggle' && map.has(key))) map.delete(key);
    else if (!map.has(key)) map.set(key, item);
  }
  const next = [...map.values()];
  // Compare by key, not identity: callers build fresh `{ kind, id }` literals for the same item.
  const same =
    next.length === sel.items.length &&
    next.every((x, i) => selectionKey(x) === selectionKey(sel.items[i]!));
  return same ? sel : { items: next };
}

/** Ids of the selected stored entities (optionally of one kind). Generated parts are excluded. */
export function selectedIds(sel: Selection, kind?: SelectableKind): Id[] {
  const out: Id[] = [];
  for (const i of sel.items)
    if (i.kind !== 'generatedPart' && (!kind || i.kind === kind)) out.push(i.id);
  return out;
}

export const selectedGeneratedParts = (
  sel: Selection,
): Array<{ assemblyId: Id; roleKey: RoleKey }> =>
  sel.items.flatMap((i) =>
    i.kind === 'generatedPart' ? [{ assemblyId: i.assemblyId, roleKey: i.roleKey }] : [],
  );

/** The only selected item, if exactly one. */
export const single = (sel: Selection): SelectionItem | undefined =>
  sel.items.length === 1 ? sel.items[0] : undefined;

/** Whether the item still exists. A generated part counts as existing while its assembly does (the role keys are derived). */
export function itemExists(doc: ProjectDocument, item: SelectionItem): boolean {
  switch (item.kind) {
    case 'generatedPart':
      return doc.assemblies[item.assemblyId] !== undefined;
    case 'structure':
      return doc.structures[item.id] !== undefined;
    case 'level':
      return doc.levels[item.id] !== undefined;
    case 'assembly':
      return doc.assemblies[item.id] !== undefined;
    case 'part':
      return doc.parts[item.id] !== undefined;
    case 'annotation':
      return doc.annotations[item.id] !== undefined;
    case 'group':
      return doc.groups[item.id] !== undefined;
  }
}

/** Drops items that no longer exist (after a delete or an undo). Returns the same object when nothing changed. */
export function pruneSelection(sel: Selection, doc: ProjectDocument): Selection {
  const kept = sel.items.filter((i) => itemExists(doc, i));
  return kept.length === sel.items.length ? sel : { items: kept };
}

/** Tab-out: a generated or owned part becomes its assembly. Anything else is returned unchanged. */
export function drillOut(sel: Selection, doc: ProjectDocument): Selection {
  const parents = new Map<string, SelectionItem>();
  for (const item of sel.items) {
    let target: SelectionItem = item;
    if (item.kind === 'generatedPart') target = { kind: 'assembly', id: item.assemblyId };
    else if (item.kind === 'part') {
      const owner = doc.parts[item.id]?.ownerAssemblyId;
      if (owner) target = { kind: 'assembly', id: owner };
    }
    parents.set(selectionKey(target), target);
  }
  return applySelection(EMPTY_SELECTION, [...parents.values()], 'replace');
}

/** Tab-in: replaces the selection with the given children (the caller knows which parts an assembly generates). */
export const drillIn = (children: readonly SelectionItem[]): Selection => selectionOf(children);
