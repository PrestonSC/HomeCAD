import { baseIdOf } from '@homecad/geometry';
import {
  generatedPartId,
  parseGeneratedPartId,
  selectionKey,
  type ProjectDocument,
  type Selection,
  type SelectionItem,
} from '@homecad/core';

type Doc = Pick<ProjectDocument, 'parts' | 'assemblies' | 'groups'>;
export interface PartRef {
  readonly id: string;
  readonly assemblyId?: string | undefined;
  readonly groupId?: string | undefined;
}

/** The assembly a part belongs to: from its generated id (`asm#role`), or its `ownerAssemblyId`. */
export function owningAssembly(rawId: string, doc: Doc): string | undefined {
  const partId = baseIdOf(rawId);
  const g = parseGeneratedPartId(partId);
  if (g) return doc.assemblies[g.assemblyId] ? g.assemblyId : undefined;
  const owner = doc.parts[partId]?.ownerAssemblyId;
  return owner && doc.assemblies[owner] ? owner : undefined;
}

/** What a part is as a selection item: a generated part (by role key) or a stored part. */
export function partItem(rawId: string): SelectionItem {
  const partId = baseIdOf(rawId);
  const g = parseGeneratedPartId(partId);
  return g
    ? { kind: 'generatedPart', assemblyId: g.assemblyId, roleKey: g.roleKey }
    : { kind: 'part', id: partId };
}

/** The group a part is in, if it is an ordinary group or a component instance (a component's hidden master copy is not selectable). */
export function owningGroup(rawId: string, doc: Doc): string | undefined {
  const partId = baseIdOf(rawId);
  const gid = doc.parts[partId]?.groupId;
  const g = gid ? doc.groups[gid] : undefined;
  return gid && g && g.meta?.['component'] !== 'definition' ? gid : undefined;
}

/** Clicking selects the whole assembly a part belongs to; a loose part selects itself (ui-ux.md, geometry-and-rendering.md §3.3). */
export function clickItem(rawId: string, doc: Doc): SelectionItem {
  const partId = baseIdOf(rawId);
  const asm = owningAssembly(partId, doc);
  if (asm) {
    const gid = doc.assemblies[asm]?.groupId;
    if (gid && doc.groups[gid]) return { kind: 'group', id: gid };
    return { kind: 'assembly', id: asm };
  }
  const group = owningGroup(partId, doc);
  return group ? { kind: 'group', id: group } : partItem(partId);
}

/**
 * Tab: from an assembly to one of its parts, preferring the part under the cursor. Returns `null` when there is nothing to
 * drill into, so the caller leaves the selection alone.
 */
export function drillIn(
  sel: Selection,
  pickedPartId: string | null,
  parts: readonly PartRef[],
  doc: Doc,
): SelectionItem | null {
  const assemblies = new Set(sel.items.flatMap((i) => (i.kind === 'assembly' ? [i.id] : [])));
  const groups = new Set(sel.items.flatMap((i) => (i.kind === 'group' ? [i.id] : [])));
  if (assemblies.size === 0 && groups.size === 0) return null;
  if (pickedPartId) {
    if (assemblies.has(owningAssembly(pickedPartId, doc) ?? '')) return partItem(pickedPartId);
    if (groups.has(owningGroup(pickedPartId, doc) ?? '')) return partItem(pickedPartId);
    // a group of assemblies: go in to the assembly under the cursor
    const inside = owningAssembly(pickedPartId, doc);
    const ag = inside ? doc.assemblies[inside]?.groupId : undefined;
    if (inside && ag && groups.has(ag)) return { kind: 'assembly', id: inside };
  }
  const first = parts.find(
    (p) =>
      (p.assemblyId !== undefined && assemblies.has(p.assemblyId)) ||
      (p.groupId !== undefined && groups.has(p.groupId)),
  );
  return first ? partItem(first.id) : null;
}

/** Shift+Tab: from a part back up to its assembly. */
export function drillOut(sel: Selection, doc: Doc): SelectionItem | null {
  const only = sel.items.length === 1 ? sel.items[0]! : undefined;
  if (!only) return null;
  const id =
    only.kind === 'generatedPart'
      ? generatedPartId(only.assemblyId, only.roleKey)
      : only.kind === 'part'
        ? only.id
        : null;
  const asm = id ? owningAssembly(id, doc) : undefined;
  if (asm) return { kind: 'assembly', id: asm };
  const group = id ? owningGroup(id, doc) : undefined;
  return group ? { kind: 'group', id: group } : null;
}

/** Every drawn part that a selection covers: assemblies and groups expand to their parts. */
export function highlightedParts(
  sel: readonly SelectionItem[],
  parts: readonly PartRef[],
  doc: Doc,
): Set<string> {
  const out = new Set<string>();
  const assemblies = new Set<string>();
  const addEntity = (id: string): void => {
    if (doc.assemblies[id]) assemblies.add(id);
    else out.add(id);
  };
  for (const item of sel) {
    switch (item.kind) {
      case 'part':
        out.add(item.id);
        break;
      case 'generatedPart':
        out.add(generatedPartId(item.assemblyId, item.roleKey));
        break;
      case 'assembly':
        assemblies.add(item.id);
        break;
      case 'group':
        for (const m of doc.groups[item.id]?.memberIds ?? []) addEntity(m);
        break;
      default:
        break;
    }
  }
  if (assemblies.size > 0)
    for (const p of parts)
      if (p.assemblyId !== undefined && assemblies.has(p.assemblyId)) out.add(p.id);
  return out;
}

export const sameItem = (a: SelectionItem, b: SelectionItem): boolean =>
  selectionKey(a) === selectionKey(b);
