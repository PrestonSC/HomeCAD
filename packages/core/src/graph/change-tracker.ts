import type { Patch } from 'immer';
import type { Diagnostic } from '../diagnostics';
import type { Id } from '../ids';
import type { ProjectDocument } from '../schema';
import { summarizePatches } from '../store/patches';
import { DependencyGraph, SITE_NODE, type GraphOptions } from './dependency-graph';

export interface DirtySet {
  /** Entities whose own data changed (including deleted ones, so caches can be evicted). */
  readonly seeds: readonly Id[];
  /** `seeds` plus everything that depends on them, in regeneration order (dependencies first). */
  readonly ids: readonly Id[];
  /** The site (terrain, boundary…) changed: anything hosted on it is already in `ids`. */
  readonly site: boolean;
  /** Settings changed (stud spacing defaults, waste factors…): generators that read defaults may want a full pass. */
  readonly settings: boolean;
  /** Project-local catalog items or price overrides changed. Items are matched by id, not tracked per use. */
  readonly catalog: boolean;
  /** The whole document was replaced (open/recover): treat everything as dirty. */
  readonly all: boolean;
  readonly sections: readonly string[];
}

export interface TrackedChange {
  readonly patches: readonly Patch[];
  readonly cause?: 'command' | 'undo' | 'redo' | 'load';
}

/** Keys under an entity whose change can alter *who depends on whom*. */
const EDGE_KEYS: ReadonlySet<string | number> = new Set([
  'host',
  'hostRef',
  'relations',
  'ownerAssemblyId',
  'structureId',
  'levelId',
  'refs',
  'targetId',
]);
const GRAPH_SECTIONS: ReadonlySet<string> = new Set([
  'structures',
  'levels',
  'assemblies',
  'parts',
  'annotations',
]);

/**
 * Turns document patches into "what must be regenerated". Keeps a `DependencyGraph` in step with the document,
 * rebuilding it only when a patch can change dependencies (an entity added/removed, or a host/relation edited).
 */
export class ChangeTracker {
  private g: DependencyGraph;

  constructor(
    doc: ProjectDocument,
    private readonly options: GraphOptions = {},
  ) {
    this.g = DependencyGraph.build(doc, options);
  }

  get graph(): DependencyGraph {
    return this.g;
  }

  /** Structural problems in the current graph: cycles and dangling references. */
  diagnostics(): readonly Diagnostic[] {
    return this.g.diagnostics;
  }

  /** `doc` must be the document *after* the change. */
  apply(change: TrackedChange, doc: ProjectDocument): DirtySet {
    if (change.cause === 'load') {
      this.g = DependencyGraph.build(doc, this.options);
      const all = [
        ...Object.keys(doc.structures),
        ...Object.keys(doc.levels),
        ...Object.keys(doc.assemblies),
        ...Object.keys(doc.parts),
        ...Object.keys(doc.annotations),
      ];
      return {
        seeds: all,
        ids: this.g.regenerationOrder(all),
        site: true,
        settings: true,
        catalog: true,
        all: true,
        sections: [],
      };
    }

    const summary = summarizePatches(change.patches);
    const seeds = new Set<Id>(summary.ids);
    const site = summary.sections.includes('site');
    if (site) seeds.add(SITE_NODE);

    const before = this.g;
    if (this.affectsGraph(change.patches)) this.g = DependencyGraph.build(doc, this.options);

    // Dependents in the old graph catch things that *used to* depend on a deleted or re-wired entity;
    // dependents in the new graph catch newly created links. Both must refresh.
    const dirty = this.g.closure(seeds);
    if (before !== this.g) for (const id of before.closure(seeds)) dirty.add(id);
    dirty.delete(SITE_NODE);
    const seedIds = [...seeds].filter((s) => s !== SITE_NODE).sort();
    return {
      seeds: seedIds,
      ids: this.g.regenerationOrder(dirty),
      site,
      settings: summary.sections.includes('settings'),
      catalog: summary.sections.includes('catalog'),
      all: false,
      sections: summary.sections,
    };
  }

  private affectsGraph(patches: readonly Patch[]): boolean {
    for (const p of patches) {
      const [section, id, key] = p.path;
      if (typeof section !== 'string' || !GRAPH_SECTIONS.has(section)) continue;
      if (p.path.length <= 2) return true; // entity added, removed, or the collection replaced
      if (id !== undefined && key !== undefined && EDGE_KEYS.has(key)) return true;
      // generator-declared dependencies are computed from params (e.g. a deck's attachment wall)
      if (key === 'params' && this.options.declaredDependencies) return true;
    }
    return false;
  }
}
