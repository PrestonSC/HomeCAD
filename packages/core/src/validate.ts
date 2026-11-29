import type { Diagnostic } from './diagnostics';
import type { CatalogItem, ProjectDocument } from './schema';

/** Which catalog kinds a part's dimensions can describe. */
const KIND_FOR_DIMS: Readonly<Record<string, readonly CatalogItem['kind'][]>> = {
  linear: ['linear'],
  sheet: ['sheet'],
  unit: ['unit'],
  cutUnit: ['unit'],
  bulk: ['bulk'],
  coverage: ['coverage'],
};

/**
 * Checks the document for things that are wrong but still loadable: references that point nowhere, parts whose dimensions do
 * not fit their catalog item, hosting loops. The results feed the Problems panel; none of them stop the app.
 */
export function validateDocument(
  doc: ProjectDocument,
  lookup: (catalogItemId: string) => CatalogItem | undefined,
): Diagnostic[] {
  const out: Diagnostic[] = [];

  for (const p of Object.values(doc.parts)) {
    const label = p.name || p.catalogItemId;
    const item = lookup(p.catalogItemId);
    if (!item) {
      out.push({
        severity: 'warning',
        code: 'PART_UNKNOWN_ITEM',
        message: `${label}: the catalog item "${p.catalogItemId}" is not in any catalog this project uses`,
        entityId: p.id,
      });
    } else if (!KIND_FOR_DIMS[p.dims.kind]?.includes(item.kind)) {
      out.push({
        severity: 'error',
        code: 'PART_KIND_MISMATCH',
        message: `${label}: ${p.dims.kind} dimensions do not fit a ${item.kind} item`,
        entityId: p.id,
      });
    }
    if (p.ownerAssemblyId && !doc.assemblies[p.ownerAssemblyId]) {
      out.push({
        severity: 'error',
        code: 'PART_OWNER_MISSING',
        message: `${label}: it belongs to an assembly that does not exist`,
        entityId: p.id,
        relatedIds: [p.ownerAssemblyId],
      });
    }
    if (p.hostRef?.kind === 'level' && !doc.levels[p.hostRef.levelId]) {
      out.push({
        severity: 'error',
        code: 'HOST_MISSING',
        message: `${label}: its level does not exist`,
        entityId: p.id,
        relatedIds: [p.hostRef.levelId],
      });
    }
  }

  for (const a of Object.values(doc.assemblies)) {
    const label = a.name || a.type;
    const h = a.host;
    if (h.kind === 'level' && !doc.levels[h.levelId])
      out.push({
        severity: 'error',
        code: 'HOST_MISSING',
        message: `${label}: its level does not exist`,
        entityId: a.id,
        relatedIds: [h.levelId],
      });
    if (h.kind === 'assembly' && !doc.assemblies[h.assemblyId])
      out.push({
        severity: 'error',
        code: 'HOST_MISSING',
        message: `${label}: the assembly hosting it does not exist`,
        entityId: a.id,
        relatedIds: [h.assemblyId],
      });
  }

  // hosting loops: walk each assembly's chain of hosts
  const reported = new Set<string>();
  for (const a of Object.values(doc.assemblies)) {
    const seen: string[] = [];
    let cur: string | undefined = a.id;
    while (cur !== undefined && !seen.includes(cur)) {
      seen.push(cur);
      const host: ProjectDocument['assemblies'][string]['host'] | undefined =
        doc.assemblies[cur]?.host;
      cur = host?.kind === 'assembly' ? host.assemblyId : undefined;
    }
    if (cur !== undefined) {
      const loop = seen.slice(seen.indexOf(cur));
      const key = [...loop].sort().join(',');
      if (!reported.has(key)) {
        reported.add(key);
        out.push({
          severity: 'error',
          code: 'HOST_CYCLE',
          message: `Assemblies host each other in a loop (${loop.length})`,
          entityId: loop[0]!,
          relatedIds: loop,
        });
      }
    }
  }

  for (const lv of Object.values(doc.levels))
    if (!doc.structures[lv.structureId])
      out.push({
        severity: 'error',
        code: 'LEVEL_ORPHAN',
        message: `${lv.name || 'Level'}: its structure does not exist`,
        entityId: lv.id,
      });

  return out.sort(
    (x, y) =>
      rank(x.severity) - rank(y.severity) ||
      x.code.localeCompare(y.code) ||
      (x.entityId ?? '').localeCompare(y.entityId ?? ''),
  );
}

const rank = (s: Diagnostic['severity']): number => (s === 'error' ? 0 : s === 'warning' ? 1 : 2);
