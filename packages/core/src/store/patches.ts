import type { Patch } from 'immer';
import type { Id } from '../ids';

/** Top-level `ProjectDocument` collections keyed by entity id. */
export const ENTITY_SECTIONS = [
  'structures',
  'levels',
  'assemblies',
  'parts',
  'groups',
  'annotations',
  'optionSets',
  'options',
  'layers',
  'views',
  'sheets',
  'materialScopes',
] as const;
const ENTITY_SET: ReadonlySet<string> = new Set(ENTITY_SECTIONS);

export interface PatchSummary {
  /** Ids of entities created, changed or removed (sorted, unique). */
  readonly ids: readonly Id[];
  /** Top-level document sections touched (sorted, unique), e.g. `assemblies`, `settings`. */
  readonly sections: readonly string[];
}

/** Maps Immer patches to the entities and sections they touch (drives regeneration, autosave, UI). */
export function summarizePatches(patches: readonly Patch[]): PatchSummary {
  const ids = new Set<string>();
  const sections = new Set<string>();
  for (const patch of patches) {
    const [section, key] = patch.path;
    if (typeof section !== 'string') continue;
    sections.add(section);
    if (ENTITY_SET.has(section) && typeof key === 'string') {
      ids.add(key);
    } else if (ENTITY_SET.has(section) && patch.path.length === 1) {
      // The whole collection was replaced: report every id on either side.
      const value = patch.value as Record<string, unknown> | undefined;
      if (value && typeof value === 'object') for (const k of Object.keys(value)) ids.add(k);
    }
  }
  return { ids: [...ids].sort(), sections: [...sections].sort() };
}
