import type { ResolvedPart } from '@homecad/geometry';

/** The ids of the parts that are selected, directly or through an assembly or group. */
export function selectedIds(
  items: readonly { kind: string; id?: string; assemblyId?: string; roleKey?: string }[],
  parts: readonly ResolvedPart[],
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
    if ((p.assemblyId && assemblies.has(p.assemblyId)) || (p.groupId && groups.has(p.groupId)))
      ids.add(p.id);
  return ids;
}
