import type { Diagnostic } from '../diagnostics';
import type { Id } from '../ids';
import type { Assembly, ProjectDocument } from '../schema';

/** Pseudo-node for the site (terrain, boundary): assemblies hosted on the site depend on it. */
export const SITE_NODE = 'site';

export type EdgeKind =
  | 'structure' // level → structure
  | 'level' // assembly/part → level it sits on
  | 'host' // assembly → assembly that hosts it
  | 'site' // assembly/part → site
  | 'owner' // part → owning assembly
  | 'attachedTo'
  | 'bearsOn'
  | 'clipsTo'
  | 'joins' // symmetric by nature (corners): cycles are expected
  | 'hosts' // wall → opening it frames: the opening's own `host` edge points back, so this is the soft half
  | 'ref' // annotation → what it measures
  | 'declared'; // reported by a generator (`AssemblyDefinition.dependencies`)

/** Edges that are allowed to form cycles (they are mutual by design) and are ignored by cycle detection. */
const SOFT: ReadonlySet<EdgeKind> = new Set(['joins', 'hosts']);

export interface Edge {
  /** The dependent: must be regenerated when `to` changes. */
  readonly from: Id;
  /** The dependency. */
  readonly to: Id;
  readonly kind: EdgeKind;
}

export interface GraphOptions {
  /** Extra dependencies an assembly's generator reads (`AssemblyDefinition.dependencies`). */
  readonly declaredDependencies?: (assembly: Assembly, doc: ProjectDocument) => readonly Id[];
}

export interface Cycle {
  readonly ids: readonly Id[];
}

/**
 * "Who depends on whom" among the document's entities. An edge `A → B` means A's output depends on B, so when B
 * changes, A is dirty. Built from hosts, relations, ownership and generator-declared dependencies.
 * Immutable once built; `ChangeTracker` rebuilds it when structure changes.
 */
export class DependencyGraph {
  private readonly out = new Map<Id, Edge[]>();
  private readonly inc = new Map<Id, Edge[]>();
  private readonly nodes = new Set<Id>();
  readonly diagnostics: Diagnostic[] = [];

  static build(doc: ProjectDocument, options: GraphOptions = {}): DependencyGraph {
    const g = new DependencyGraph();
    g.populate(doc, options);
    return g;
  }

  private populate(doc: ProjectDocument, options: GraphOptions): void {
    const exists = (id: string) => id === SITE_NODE || this.nodes.has(id);
    for (const section of [
      doc.structures,
      doc.levels,
      doc.assemblies,
      doc.parts,
      doc.annotations,
    ] as const) {
      for (const id of Object.keys(section)) this.nodes.add(id);
    }
    this.nodes.add(SITE_NODE);

    const add = (from: Id, to: Id, kind: EdgeKind, report = true): void => {
      if (!exists(to)) {
        if (report)
          this.diagnostics.push({
            severity: 'warning',
            code: 'DANGLING_REFERENCE',
            entityId: from,
            relatedIds: [to],
            message: `${from} refers to ${to}, which does not exist`,
          });
        return;
      }
      const e: Edge = { from, to, kind };
      (this.out.get(from) ?? this.out.set(from, []).get(from)!).push(e);
      (this.inc.get(to) ?? this.inc.set(to, []).get(to)!).push(e);
    };
    const addHost = (
      from: Id,
      host:
        | { kind: 'level'; levelId: Id }
        | { kind: 'site' }
        | { kind: 'assembly'; assemblyId: Id }
        | undefined,
    ): void => {
      if (!host) return;
      if (host.kind === 'level') add(from, host.levelId, 'level');
      else if (host.kind === 'site') add(from, SITE_NODE, 'site');
      else add(from, host.assemblyId, 'host');
    };

    for (const level of Object.values(doc.levels)) add(level.id, level.structureId, 'structure');

    for (const a of Object.values(doc.assemblies)) {
      addHost(a.id, a.host);
      for (const r of a.relations) {
        switch (r.kind) {
          case 'attachedTo':
          case 'bearsOn':
          case 'clipsTo':
            if (r.otherId) add(a.id, r.otherId, r.kind);
            break;
          case 'joins':
            if (r.otherId) {
              add(a.id, r.otherId, 'joins');
              add(r.otherId, a.id, 'joins', false);
            }
            break;
          case 'hosts':
            if (r.childId) add(a.id, r.childId, 'hosts');
            break;
        }
      }
      for (const dep of options.declaredDependencies?.(a, doc) ?? [])
        if (dep !== a.id) add(a.id, dep, 'declared');
    }

    for (const p of Object.values(doc.parts)) {
      if (p.ownerAssemblyId) add(p.id, p.ownerAssemblyId, 'owner');
      addHost(p.id, p.hostRef);
    }

    for (const ann of Object.values(doc.annotations)) {
      if (ann.levelId) add(ann.id, ann.levelId, 'level');
      if (ann.targetId) add(ann.id, ann.targetId.split('#')[0]!, 'ref');
      for (const ref of ann.refs ?? [])
        if ('entityId' in ref) add(ann.id, ref.entityId.split('#')[0]!, 'ref');
    }

    for (const cycle of this.findCycles()) {
      this.diagnostics.push({
        severity: 'error',
        code: 'DEPENDENCY_CYCLE',
        entityId: cycle.ids[0]!,
        relatedIds: cycle.ids,
        message: `Circular dependency between ${cycle.ids.length === 1 ? 'an entity and itself' : `${cycle.ids.length} entities`}; they cannot be regenerated in a valid order`,
      });
    }
  }

  has(id: Id): boolean {
    return this.nodes.has(id);
  }
  get size(): number {
    return this.nodes.size;
  }
  edgeCount(): number {
    let n = 0;
    for (const e of this.out.values()) n += e.length;
    return n;
  }
  dependenciesOf(id: Id): Edge[] {
    return this.out.get(id) ?? [];
  }
  dependentsOf(id: Id): Edge[] {
    return this.inc.get(id) ?? [];
  }

  /** `seeds` plus everything that (transitively) depends on them. Terminates on cycles. */
  closure(seeds: Iterable<Id>): Set<Id> {
    const seen = new Set<Id>();
    const queue: Id[] = [];
    for (const s of seeds) {
      if (!seen.has(s)) {
        seen.add(s);
        queue.push(s);
      }
    }
    for (let i = 0; i < queue.length; i++) {
      for (const e of this.inc.get(queue[i]!) ?? []) {
        if (!seen.has(e.from)) {
          seen.add(e.from);
          queue.push(e.from);
        }
      }
    }
    return seen;
  }

  /**
   * Order for regeneration: dependencies before dependents. Entities in a mutual (soft) cycle, such as walls that
   * join at corners, come out adjacent and sorted by id. Unknown ids are kept (sorted last) so callers can still
   * evict their caches.
   */
  regenerationOrder(ids: Iterable<Id>): Id[] {
    const subset = new Set(ids);
    const known = [...subset].filter((id) => this.nodes.has(id)).sort();
    const unknown = [...subset].filter((id) => !this.nodes.has(id)).sort();
    const comps = stronglyConnected(known, (id) =>
      (this.out.get(id) ?? []).map((e) => e.to).filter((t) => subset.has(t)),
    );
    return [...comps.flatMap((c) => [...c].sort()), ...unknown];
  }

  /** Cycles among *hard* dependencies (host, bearsOn, attachedTo, clipsTo, owner, declared…). Soft mutual edges are ignored. */
  findCycles(): Cycle[] {
    const hard = (id: Id) =>
      (this.out.get(id) ?? []).filter((e) => !SOFT.has(e.kind)).map((e) => e.to);
    const ids = [...this.nodes].sort();
    const selfLoop = new Set(ids.filter((id) => hard(id).includes(id)));
    return stronglyConnected(ids, hard)
      .filter((c) => c.length > 1 || selfLoop.has(c[0]!))
      .map((c) => ({ ids: [...c].sort() }))
      .sort((a, b) => (a.ids[0]! < b.ids[0]! ? -1 : 1));
  }
}

/**
 * Tarjan's strongly connected components, iterative (no recursion limit on deep chains).
 * Components come out so that every component appears after all components it has edges to,
 * i.e. dependencies first when edges point from dependent to dependency.
 */
export function stronglyConnected(
  nodes: readonly Id[],
  edgesOf: (id: Id) => readonly Id[],
): Id[][] {
  const index = new Map<Id, number>();
  const low = new Map<Id, number>();
  const onStack = new Set<Id>();
  const stack: Id[] = [];
  const result: Id[][] = [];
  let counter = 0;

  for (const root of nodes) {
    if (index.has(root)) continue;
    const work: Array<{ id: Id; edges: readonly Id[]; i: number }> = [];
    const open = (id: Id): void => {
      index.set(id, counter);
      low.set(id, counter);
      counter++;
      stack.push(id);
      onStack.add(id);
      work.push({ id, edges: edgesOf(id), i: 0 });
    };
    open(root);
    while (work.length > 0) {
      const frame = work[work.length - 1]!;
      if (frame.i < frame.edges.length) {
        const next = frame.edges[frame.i++]!;
        if (!index.has(next)) open(next);
        else if (onStack.has(next))
          low.set(frame.id, Math.min(low.get(frame.id)!, index.get(next)!));
      } else {
        work.pop();
        const parent = work[work.length - 1];
        if (parent) low.set(parent.id, Math.min(low.get(parent.id)!, low.get(frame.id)!));
        if (low.get(frame.id) === index.get(frame.id)) {
          const comp: Id[] = [];
          let w: Id;
          do {
            w = stack.pop()!;
            onStack.delete(w);
            comp.push(w);
          } while (w !== frame.id);
          result.push(comp);
        }
      }
    }
  }
  return result;
}
