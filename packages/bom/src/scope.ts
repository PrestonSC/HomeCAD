import type { MaterialScope, ProjectDocument } from '@homecad/core';
import type { ResolvedPart } from '@homecad/geometry';

export interface ScopedParts {
  /** What has to be bought. */
  readonly purchase: ResolvedPart[];
  /** Existing things the scope's phase removes: not bought, but hauled away (informational). */
  readonly demolition: ResolvedPart[];
}

/** The default scope: everything in the project, new work only. */
export const ALL_NEW_WORK: MaterialScope = {
  id: 'all',
  name: 'Whole project',
  include: { kind: 'all' },
  phaseFilter: 'newOnly',
  groupBy: 'category',
  optimizer: { kerf: 3.175, minOffcut: 0, allowMixedLengths: true },
};

const NO_IDS: readonly string[] = [];

/**
 * Which parts a material list is about (material-lists-and-cutlists.md §2). Two questions are answered separately:
 * is the part *in the scope* (the whole project, one level, chosen assemblies…) and does it need *buying* (new work, in the
 * design option chosen, and not removed again). With `phaseFilter: 'newOnly'` things that already exist are not purchased, and
 * existing things that the project demolishes are listed for removal instead.
 */
export function selectParts(
  doc: ProjectDocument,
  parts: readonly ResolvedPart[],
  scope: MaterialScope,
): ScopedParts {
  const inScope = scopePredicate(doc, scope);
  const phaseKind = new Map(doc.phases.map((p) => [p.id, p.kind] as const));
  const selection = { ...doc.settings.activeOptionSelection, ...scope.optionSelection };
  const purchase: ResolvedPart[] = [];
  const demolition: ResolvedPart[] = [];

  // the hidden master copies of a component are a pattern, not material to buy
  const patterns = new Set(
    Object.values(doc.groups)
      .filter((g) => g.meta?.['component'] === 'definition')
      .map((g) => g.id),
  );
  for (const p of parts) {
    if (!inScope(p)) continue;
    if (p.groupId && patterns.has(p.groupId)) continue;
    // a part in a design option nobody chose is not part of this plan
    if (p.optionId && scope.include.kind !== 'option') {
      const opt = doc.options[p.optionId];
      const chosen = opt
        ? (selection[opt.setId] ?? doc.optionSets[opt.setId]?.primaryOptionId)
        : undefined;
      if (!opt || chosen !== p.optionId) continue;
    }
    const existing = phaseKind.get(p.phaseCreatedId) === 'existing';
    const removed = p.phaseDemolishedId !== null;
    if (existing) {
      if (removed) demolition.push(p);
      else if (scope.phaseFilter === 'all') purchase.push(p);
    } else if (!removed) purchase.push(p);
    // new work that is also removed never stands: nothing to buy, nothing to haul
  }
  return { purchase, demolition };
}

function scopePredicate(doc: ProjectDocument, scope: MaterialScope): (p: ResolvedPart) => boolean {
  const inc = scope.include;
  switch (inc.kind) {
    case 'all':
      return () => true;
    case 'phase':
      return (p) => p.phaseCreatedId === inc.phaseId;
    case 'option':
      return (p) => p.optionId === inc.optionId;
    case 'selection': {
      const ids = new Set(inc.partIds ?? NO_IDS);
      return (p) => ids.has(p.id);
    }
    case 'assemblies': {
      const ids = new Set(inc.ids ?? NO_IDS);
      return (p) => p.assemblyId !== undefined && ids.has(p.assemblyId);
    }
    case 'level':
      return (p) => levelOf(doc, p) === inc.levelId;
    case 'structure': {
      const levels = new Set(doc.structures[inc.structureId ?? '']?.levelIds ?? NO_IDS);
      return (p) => {
        const l = levelOf(doc, p);
        return l !== undefined && levels.has(l);
      };
    }
  }
}

/** The level a part is on: placed on it directly, or belonging to an assembly built on it (through any hosting chain). */
function levelOf(doc: ProjectDocument, p: ResolvedPart): string | undefined {
  if (p.levelId) return p.levelId;
  let id = p.assemblyId;
  for (let hops = 0; id !== undefined && hops < 32; hops++) {
    const host = doc.assemblies[id]?.host;
    if (!host) return undefined;
    if (host.kind === 'level') return host.levelId;
    id = host.kind === 'assembly' ? host.assemblyId : undefined;
  }
  return undefined;
}
