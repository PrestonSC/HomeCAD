import { describe, expect, it } from 'vitest';
import {
  makeAssembly,
  makePart,
  setup,
  unwrapOk,
  at,
  type Harness,
} from '../commands/test-helpers';
import { ChangeTracker } from './change-tracker';
import { DependencyGraph, SITE_NODE, stronglyConnected } from './dependency-graph';

const create = (h: Harness, assembly: ReturnType<typeof makeAssembly>) =>
  unwrapOk(h.bus.dispatch({ type: 'assembly.create', payload: { assembly } }));
const sorted = (xs: Iterable<string>) => [...xs].sort();

/** deck (site) ← stair (hosted on deck) ← railing (hosted on stair); patio bears on deck; lawn is unrelated. */
function scene() {
  const h = setup();
  const deck = makeAssembly(h, { name: 'deck' });
  const stair = makeAssembly(h, {
    name: 'stair',
    type: 'stair',
    host: { kind: 'assembly', assemblyId: deck.id },
  });
  const rail = makeAssembly(h, {
    name: 'rail',
    type: 'railing',
    host: { kind: 'assembly', assemblyId: stair.id },
  });
  const patio = makeAssembly(h, {
    name: 'patio',
    type: 'patio',
    relations: [{ kind: 'bearsOn', otherId: deck.id }],
  });
  const lawn = makeAssembly(h, { name: 'lawn', type: 'yardZone' });
  for (const a of [deck, stair, rail, patio, lawn]) create(h, a);
  return { h, deck, stair, rail, patio, lawn };
}

describe('DependencyGraph closure', () => {
  it('follows hosts transitively and nothing else', () => {
    const { h, deck, stair, rail, patio, lawn } = scene();
    const g = DependencyGraph.build(h.doc());
    expect(sorted(g.closure([deck.id]))).toEqual(sorted([deck.id, stair.id, rail.id, patio.id]));
    expect(sorted(g.closure([stair.id]))).toEqual(sorted([stair.id, rail.id]));
    expect(sorted(g.closure([rail.id]))).toEqual([rail.id]);
    expect(sorted(g.closure([lawn.id]))).toEqual([lawn.id]);
  });
  it('unions several seeds and keeps unknown ids', () => {
    const { h, rail, lawn } = scene();
    const g = DependencyGraph.build(h.doc());
    expect(sorted(g.closure([rail.id, lawn.id, 'GONE']))).toEqual(
      sorted([rail.id, lawn.id, 'GONE']),
    );
    expect(g.closure([]).size).toBe(0);
  });
  it('exposes edges both ways', () => {
    const { h, deck, stair } = scene();
    const g = DependencyGraph.build(h.doc());
    expect(g.dependenciesOf(stair.id)).toEqual([{ from: stair.id, to: deck.id, kind: 'host' }]);
    expect(
      g
        .dependentsOf(deck.id)
        .map((e) => e.kind)
        .sort(),
    ).toEqual(['bearsOn', 'host']);
    expect(g.has(deck.id)).toBe(true);
    expect(g.has(SITE_NODE)).toBe(true);
    expect(g.edgeCount()).toBeGreaterThan(5);
  });
});

describe('what depends on what', () => {
  it('structure → level → assemblies on the level', () => {
    const h = setup();
    const structureId = h.ids();
    const levelId = h.ids();
    unwrapOk(
      h.bus.dispatch({
        type: 'structure.create',
        payload: {
          structure: {
            id: structureId,
            kind: 'house',
            phaseCreatedId: h.existingPhaseId,
            transform: at(0, 0),
            levelIds: [],
          },
        },
      }),
    );
    unwrapOk(
      h.bus.dispatch({
        type: 'level.create',
        payload: {
          level: {
            id: levelId,
            structureId,
            phaseCreatedId: h.existingPhaseId,
            elevation: 0,
            height: 2700,
          },
        },
      }),
    );
    const wall = makeAssembly(h, { type: 'wall', host: { kind: 'level', levelId } });
    create(h, wall);
    const g = DependencyGraph.build(h.doc());
    expect(sorted(g.closure([structureId]))).toEqual(sorted([structureId, levelId, wall.id]));
    expect(sorted(g.closure([levelId]))).toEqual(sorted([levelId, wall.id]));
  });
  it('site changes reach site-hosted assemblies (and their dependents) but not level-hosted ones', () => {
    const { h, deck, stair, rail, patio, lawn } = scene();
    const g = DependencyGraph.build(h.doc());
    expect(sorted(g.closure([SITE_NODE]))).toEqual(
      sorted([SITE_NODE, deck.id, stair.id, rail.id, patio.id, lawn.id]),
    );
  });
  it('parts depend on their owner and host', () => {
    const { h, deck, stair } = scene();
    const owned = makePart(h, { ownerAssemblyId: deck.id });
    const hosted = makePart(h, { hostRef: { kind: 'assembly', assemblyId: stair.id } });
    const free = makePart(h);
    for (const part of [owned, hosted, free])
      unwrapOk(h.bus.dispatch({ type: 'part.create', payload: { part } }));
    const g = DependencyGraph.build(h.doc());
    const dirty = g.closure([deck.id]);
    expect(dirty.has(owned.id)).toBe(true);
    expect(dirty.has(hosted.id)).toBe(true); // via stair
    expect(dirty.has(free.id)).toBe(false);
  });
  it('annotations depend on what they measure', () => {
    const { h, deck } = scene();
    const annId = h.ids();
    h.bus.load({
      ...h.doc(),
      annotations: {
        [annId]: {
          id: annId,
          phaseCreatedId: h.newPhaseId,
          kind: 'dimension',
          refs: [
            { entityId: `${deck.id}#joists/0`, feature: 'start' },
            { point: { x: 0, y: 0, z: 0 } },
          ],
        },
      },
    });
    const g = DependencyGraph.build(h.doc());
    expect(g.closure([deck.id]).has(annId)).toBe(true);
  });
  it('includes generator-declared dependencies', () => {
    const { h, deck, lawn } = scene();
    const g = DependencyGraph.build(h.doc(), {
      declaredDependencies: (a) => (a.id === lawn.id ? [deck.id] : []),
    });
    expect(g.closure([deck.id]).has(lawn.id)).toBe(true);
    expect(g.dependenciesOf(lawn.id)).toContainEqual({
      from: lawn.id,
      to: deck.id,
      kind: 'declared',
    });
  });
  it('ignores a generator declaring itself', () => {
    const { h, deck } = scene();
    const g = DependencyGraph.build(h.doc(), { declaredDependencies: (a) => [a.id] });
    expect(g.findCycles()).toEqual([]);
    expect(g.closure([deck.id]).size).toBeGreaterThan(0);
  });
});

describe('mutual dependencies are fine (joined walls, openings)', () => {
  function walls() {
    const h = setup();
    const a = makeAssembly(h, { type: 'wall', name: 'A' });
    const b = makeAssembly(h, {
      type: 'wall',
      name: 'B',
      relations: [{ kind: 'joins', otherId: a.id, atEnd: 'start', otherAt: 'end' }],
    });
    const c = makeAssembly(h, {
      type: 'wall',
      name: 'C',
      relations: [{ kind: 'joins', otherId: b.id }],
    });
    const door = makeAssembly(h, {
      type: 'opening',
      name: 'door',
      host: { kind: 'assembly', assemblyId: a.id },
    });
    create(h, a);
    create(h, b);
    create(h, c);
    create(h, door);
    unwrapOk(
      h.bus.dispatch({ type: 'assembly.update', payload: { id: a.id, patch: { name: 'A' } } }),
    );
    // the wall frames the opening: add the 'hosts' relation
    h.bus.load({
      ...h.doc(),
      assemblies: {
        ...h.doc().assemblies,
        [a.id]: { ...h.doc().assemblies[a.id]!, relations: [{ kind: 'hosts', childId: door.id }] },
      },
    });
    return { h, a, b, c, door };
  }
  it('a joined wall dirties its neighbours, transitively, and terminates', () => {
    const { h, a, b, c } = walls();
    const g = DependencyGraph.build(h.doc());
    expect(sorted(g.closure([a.id]))).toEqual(expect.arrayContaining([a.id, b.id, c.id]));
    expect(sorted(g.closure([c.id]))).toEqual(expect.arrayContaining([a.id, b.id, c.id]));
  });
  it('an opening change dirties the wall that frames it; a wall change dirties the opening', () => {
    const { h, a, door } = walls();
    const g = DependencyGraph.build(h.doc());
    expect(g.closure([door.id]).has(a.id)).toBe(true);
    expect(g.closure([a.id]).has(door.id)).toBe(true);
  });
  it('reports no cycle for them', () => {
    const { h } = walls();
    const g = DependencyGraph.build(h.doc());
    expect(g.findCycles()).toEqual([]);
    expect(g.diagnostics.filter((d) => d.code === 'DEPENDENCY_CYCLE')).toEqual([]);
  });
});

describe('cycle detection', () => {
  it('flags a circular hard dependency, with the members, without hanging', () => {
    const h = setup();
    const a = makeAssembly(h, { name: 'A' });
    const b = makeAssembly(h, { name: 'B', relations: [{ kind: 'bearsOn', otherId: a.id }] });
    create(h, a);
    create(h, b);
    unwrapOk(h.bus.dispatch({ type: 'assembly.updateParams', payload: { id: a.id, patch: {} } })); // no-op
    h.bus.load({
      ...h.doc(),
      assemblies: {
        ...h.doc().assemblies,
        [a.id]: { ...h.doc().assemblies[a.id]!, relations: [{ kind: 'bearsOn', otherId: b.id }] },
      },
    });
    const g = DependencyGraph.build(h.doc());
    expect(g.findCycles()).toEqual([{ ids: sorted([a.id, b.id]) }]);
    const d = g.diagnostics.find((x) => x.code === 'DEPENDENCY_CYCLE')!;
    expect(d).toMatchObject({ severity: 'error' });
    expect(sorted(d.relatedIds!)).toEqual(sorted([a.id, b.id]));
    expect(sorted(g.closure([a.id]))).toEqual(sorted([a.id, b.id])); // still terminates
    expect(sorted(g.regenerationOrder([a.id, b.id]))).toEqual(sorted([a.id, b.id]));
  });
  it('flags a self-dependency', () => {
    const h = setup();
    const a = makeAssembly(h);
    create(h, a);
    h.bus.load({
      ...h.doc(),
      assemblies: {
        [a.id]: {
          ...h.doc().assemblies[a.id]!,
          relations: [{ kind: 'attachedTo', otherId: a.id }],
        },
      },
    });
    expect(DependencyGraph.build(h.doc()).findCycles()).toEqual([{ ids: [a.id] }]);
  });
  it('flags a cycle through a three-assembly ring but not the assemblies hanging off it', () => {
    const h = setup();
    const [a, b, c, tail] = ['a', 'b', 'c', 'tail'].map((name) => makeAssembly(h, { name }));
    const ring = (x: typeof a, y: typeof a) => ({
      ...x!,
      relations: [{ kind: 'clipsTo' as const, otherId: y!.id }],
    });
    const assemblies = Object.fromEntries(
      [
        ring(a, b),
        ring(b, c),
        ring(c, a),
        { ...tail!, host: { kind: 'assembly' as const, assemblyId: a!.id } },
      ].map((x) => [x.id, x]),
    );
    const g = DependencyGraph.build({ ...h.doc(), assemblies });
    expect(g.findCycles()).toEqual([{ ids: sorted([a!.id, b!.id, c!.id]) }]);
  });
  it('reports none for a healthy document', () => {
    expect(DependencyGraph.build(scene().h.doc()).findCycles()).toEqual([]);
  });
});

describe('dangling references', () => {
  it('are reported once and do not create edges', () => {
    const { h, patio } = scene();
    const ghost = h.ids();
    h.bus.load({
      ...h.doc(),
      assemblies: {
        ...h.doc().assemblies,
        [patio.id]: {
          ...h.doc().assemblies[patio.id]!,
          relations: [{ kind: 'bearsOn', otherId: ghost }],
        },
      },
    });
    const g = DependencyGraph.build(h.doc());
    expect(g.diagnostics).toEqual([
      expect.objectContaining({
        code: 'DANGLING_REFERENCE',
        severity: 'warning',
        entityId: patio.id,
        relatedIds: [ghost],
      }),
    ]);
    expect(g.dependentsOf(ghost)).toEqual([]);
  });
});

describe('regenerationOrder', () => {
  it('puts dependencies before dependents regardless of input order', () => {
    const { h, deck, stair, rail } = scene();
    const g = DependencyGraph.build(h.doc());
    for (const input of [
      [rail.id, stair.id, deck.id],
      [stair.id, rail.id, deck.id],
      [deck.id, rail.id, stair.id],
    ]) {
      const order = g.regenerationOrder(input);
      expect(order.indexOf(deck.id)).toBeLessThan(order.indexOf(stair.id));
      expect(order.indexOf(stair.id)).toBeLessThan(order.indexOf(rail.id));
    }
  });
  it('is deterministic and keeps unknown ids last', () => {
    const { h, deck, stair } = scene();
    const g = DependencyGraph.build(h.doc());
    const a = g.regenerationOrder([stair.id, 'ZZZ', deck.id, 'AAA']);
    expect(a).toEqual(g.regenerationOrder(['AAA', deck.id, 'ZZZ', stair.id]));
    expect(a.slice(-2)).toEqual(['AAA', 'ZZZ']);
  });
  it('orders a deep chain without blowing the stack', () => {
    const h = setup();
    const N = 6000;
    const assemblies: Record<string, ReturnType<typeof makeAssembly>> = {};
    let prev: string | undefined;
    const idsInOrder: string[] = [];
    for (let i = 0; i < N; i++) {
      const a = makeAssembly(h, {
        host: prev ? { kind: 'assembly', assemblyId: prev } : { kind: 'site' },
      });
      assemblies[a.id] = a;
      idsInOrder.push(a.id);
      prev = a.id;
    }
    const g = DependencyGraph.build({ ...h.doc(), assemblies });
    expect(g.findCycles()).toEqual([]);
    expect(g.closure([idsInOrder[0]!]).size).toBe(N);
    expect(g.regenerationOrder(idsInOrder)).toEqual(idsInOrder); // creation order = dependency order
  });
});

describe('stronglyConnected', () => {
  const edges: Record<string, string[]> = {
    a: ['b'],
    b: ['c'],
    c: ['a', 'd'],
    d: ['e'],
    e: ['d'],
    f: ['f'],
    g: [],
  };
  const comps = stronglyConnected(Object.keys(edges), (id) => edges[id] ?? []);
  it('finds the components', () => {
    expect(comps.map((c) => [...c].sort()).sort((x, y) => (x[0]! < y[0]! ? -1 : 1))).toEqual([
      ['a', 'b', 'c'],
      ['d', 'e'],
      ['f'],
      ['g'],
    ]);
  });
  it('emits a component after the components it points to', () => {
    const pos = (id: string) => comps.findIndex((c) => c.includes(id));
    expect(pos('d')).toBeLessThan(pos('a')); // a→…→d, so d first
  });
});

describe('ChangeTracker', () => {
  function tracked() {
    const s = scene();
    const tracker = new ChangeTracker(s.h.doc());
    const changes: Array<ReturnType<ChangeTracker['apply']>> = [];
    s.h.store.onChange((c) => changes.push(tracker.apply(c, s.h.doc())));
    return { ...s, tracker, changes };
  }

  it('a param edit dirties the assembly and its dependents, in order, without rebuilding the graph', () => {
    const { h, tracker, changes, deck, stair, rail, patio } = tracked();
    const graph = tracker.graph;
    unwrapOk(
      h.bus.dispatch({
        type: 'assembly.updateParams',
        payload: { id: deck.id, patch: { height: 900 } },
      }),
    );
    expect(changes).toHaveLength(1);
    const d = changes[0]!;
    expect(d.seeds).toEqual([deck.id]);
    expect(sorted(d.ids)).toEqual(sorted([deck.id, stair.id, rail.id, patio.id]));
    expect(d.ids.indexOf(deck.id)).toBe(0);
    expect(d.ids.indexOf(stair.id)).toBeLessThan(d.ids.indexOf(rail.id));
    expect(d).toMatchObject({ site: false, settings: false, catalog: false, all: false });
    expect(tracker.graph).toBe(graph); // params alone cannot change dependencies
  });
  it('a leaf edit dirties only the leaf', () => {
    const { h, changes, lawn } = tracked();
    unwrapOk(
      h.bus.dispatch({ type: 'assembly.place', payload: { id: lawn.id, placement: at(5, 5) } }),
    );
    expect(changes[0]!.ids).toEqual([lawn.id]);
  });
  it('creating an assembly rebuilds the graph so later edits reach it', () => {
    const { h, tracker, changes, deck } = tracked();
    const before = tracker.graph;
    const rail2 = makeAssembly(h, { host: { kind: 'assembly', assemblyId: deck.id } });
    create(h, rail2);
    expect(tracker.graph).not.toBe(before);
    expect(changes[0]!.seeds).toEqual([rail2.id]);
    unwrapOk(
      h.bus.dispatch({
        type: 'assembly.updateParams',
        payload: { id: deck.id, patch: { height: 1 } },
      }),
    );
    expect(changes[1]!.ids).toContain(rail2.id);
  });
  it('deleting an assembly dirties it (for cache eviction) and what used to depend on it', () => {
    const { h, changes, deck, stair, rail, patio, lawn } = tracked();
    unwrapOk(h.bus.dispatch({ type: 'assembly.delete', payload: { id: deck.id } }));
    const d = changes[0]!;
    expect(sorted(d.seeds)).toEqual(sorted([deck.id, stair.id, rail.id, patio.id])); // all removed or rewritten
    expect(d.ids).toEqual(expect.arrayContaining([deck.id, stair.id, rail.id]));
    expect(d.ids).not.toContain(lawn.id);
  });
  it('re-hosting rewires the graph: the new host now reaches the assembly, the old one no longer does', () => {
    const { h, tracker, stair, rail, lawn } = tracked();
    // there is no re-host command yet, so build the "after" document by hand and report the patch a command would emit
    const rehosted = {
      ...h.doc().assemblies[rail.id]!,
      host: { kind: 'assembly' as const, assemblyId: lawn.id },
    };
    const after = { ...h.doc(), assemblies: { ...h.doc().assemblies, [rail.id]: rehosted } };
    const d = tracker.apply(
      { patches: [{ op: 'replace', path: ['assemblies', rail.id, 'host'], value: rehosted.host }] },
      after,
    );
    expect(d.seeds).toEqual([rail.id]);
    expect(d.ids).toContain(rail.id); // the old graph's dependents are included too, so nothing is missed in the transition
    const edit = (id: string) =>
      tracker.apply(
        { patches: [{ op: 'replace', path: ['assemblies', id, 'params'], value: {} }] },
        after,
      ).ids;
    expect(edit(lawn.id)).toContain(rail.id); // new host
    expect(edit(stair.id)).not.toContain(rail.id); // old host
  });
  it('site changes mark the site dirty and reach site-hosted assemblies', () => {
    const { h, tracker, deck, patio, lawn, rail } = tracked();
    const d = tracker.apply(
      {
        patches: [
          { op: 'replace', path: ['site', 'terrain'], value: { kind: 'flat', elevation: 5 } },
        ],
      },
      h.doc(),
    );
    expect(d.site).toBe(true);
    expect(sorted(d.ids)).toEqual(
      sorted([deck.id, patio.id, lawn.id, rail.id, ...Object.keys(h.doc().assemblies)]).filter(
        (x, i, arr) => arr.indexOf(x) === i,
      ),
    );
    expect(d.seeds).toEqual([]); // 'site' is a pseudo-node, not an entity
  });
  it('flags settings and catalog changes', () => {
    const { h, tracker } = tracked();
    expect(
      tracker.apply(
        { patches: [{ op: 'replace', path: ['settings', 'unitSystem'], value: 'metric' }] },
        h.doc(),
      ),
    ).toMatchObject({ settings: true, catalog: false, ids: [] });
    expect(
      tracker.apply(
        { patches: [{ op: 'add', path: ['catalog', 'items', 0], value: {} }] },
        h.doc(),
      ),
    ).toMatchObject({ catalog: true, settings: false });
  });
  it('treats a load as "everything is dirty"', () => {
    const { h, tracker } = tracked();
    const d = tracker.apply({ patches: [], cause: 'load' }, h.doc());
    expect(d).toMatchObject({ all: true, site: true, settings: true, catalog: true });
    expect(d.ids.length).toBe(Object.keys(h.doc().assemblies).length);
  });
  it('undo and redo report the same dirty set as the original edit', () => {
    const { h, changes, deck } = tracked();
    unwrapOk(
      h.bus.dispatch({
        type: 'assembly.updateParams',
        payload: { id: deck.id, patch: { height: 5 } },
      }),
    );
    h.bus.undo();
    h.bus.redo();
    expect(changes).toHaveLength(3);
    expect(changes[1]!.ids).toEqual(changes[0]!.ids);
    expect(changes[2]!.ids).toEqual(changes[0]!.ids);
  });
  it('rebuilds on params changes when generators declare param-derived dependencies', () => {
    const { h, deck } = tracked();
    const tracker = new ChangeTracker(h.doc(), { declaredDependencies: () => [] });
    const before = tracker.graph;
    tracker.apply(
      { patches: [{ op: 'replace', path: ['assemblies', deck.id, 'params', 'height'], value: 1 }] },
      h.doc(),
    );
    expect(tracker.graph).not.toBe(before);
  });
  it('exposes structural diagnostics', () => {
    const { tracker } = tracked();
    expect(tracker.diagnostics()).toEqual([]);
  });
});
