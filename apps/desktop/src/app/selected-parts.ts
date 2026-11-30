import type { ResolvedPart } from '@homecad/geometry';

/** Which group each assembly that is in one belongs to. */
export function assemblyGroupsOf(doc: {
  assemblies: Record<string, { groupId?: string | null | undefined }>;
}): Map<string, string> {
  const m = new Map<string, string>();
  for (const [id, a] of Object.entries(doc.assemblies)) if (a.groupId) m.set(id, a.groupId);
  return m;
}

/** The ids of the parts that are selected, directly or through an assembly or group. */
export function selectedIds(
  items: readonly { kind: string; id?: string; assemblyId?: string; roleKey?: string }[],
  parts: readonly ResolvedPart[],
  /** Which group each assembly is in, so selecting a group of assemblies takes their parts too. */
  assemblyGroups: ReadonlyMap<string, string> = new Map(),
): Set<string> {
  const ids = new Set<string>();
  const assemblies = new Set<string>();
  const groups = new Set<string>();
  for (const i of items) {
    if (i.kind === 'part' && i.id) ids.add(i.id);
    else if (i.kind === 'assembly' && i.id) assemblies.add(i.id);
    else if (i.kind === 'group' && i.id) groups.add(i.id);
    else if (i.kind === 'generatedPart' && i.assemblyId) ids.add(`${i.assemblyId}#${i.roleKey}`);
  }
  for (const p of parts)
    if (
      (p.assemblyId && assemblies.has(p.assemblyId)) ||
      (p.groupId && groups.has(p.groupId)) ||
      (p.assemblyId && groups.has(assemblyGroups.get(p.assemblyId) ?? ''))
    )
      ids.add(p.id);
  return ids;
}
