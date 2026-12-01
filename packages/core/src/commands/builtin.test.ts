import { describe, expect, it } from 'vitest';
import type { CommandError, Command } from './index';
import { at, makeAssembly, makePart, setup, unwrapOk, type Harness } from './test-helpers';

const run = (h: Harness, c: Command) => h.bus.dispatch(c);
const fails = (h: Harness, c: Command, code: string, message?: RegExp) => {
  const before = h.doc();
  const r = run(h, c);
  expect(r.ok).toBe(false);
  const e = (r as { error: CommandError }).error;
  expect(e.code).toBe(code);
  if (message) expect(e.message).toMatch(message);
  expect(h.doc()).toBe(before); // rejected commands never change the document
};

function withHouse(h: Harness) {
  const structureId = h.ids();
  unwrapOk(
    run(h, {
      type: 'structure.create',
      payload: {
        structure: {
          id: structureId,
          name: 'House',
          kind: 'house',
          phaseCreatedId: h.existingPhaseId,
          transform: at(0, 0),
          levelIds: [],
        },
      },
    }),
  );
  const levelId = h.ids();
  unwrapOk(
    run(h, {
      type: 'level.create',
      payload: {
        level: {
          id: levelId,
          name: 'Main',
          structureId,
          phaseCreatedId: h.existingPhaseId,
          elevation: 0,
          height: 2700,
        },
      },
    }),
  );
  return { structureId, levelId };
}

describe('project.rename / settings.update', () => {
  it('renames', () => {
    const h = setup();
    unwrapOk(run(h, { type: 'project.rename', payload: { name: 'Lake house' } }));
    expect(h.doc().name).toBe('Lake house');
    expect(h.bus.undoLabel()).toBe('Rename project to "Lake house"');
  });
  it('merges nested defaults and waste factors without dropping siblings', () => {
    const h = setup();
    const before = h.doc().settings;
    unwrapOk(
      run(h, {
        type: 'settings.update',
        payload: {
          patch: {
            unitSystem: 'metric',
            defaults: { studSpacing: 300 },
            wasteFactors: { lumber: 0.08 },
          },
        },
      }),
    );
    const s = h.doc().settings;
    expect(s.unitSystem).toBe('metric');
    expect(s.defaults.studSpacing).toBe(300);
    expect(s.defaults.joistSpacing).toBe(before.defaults.joistSpacing);
    expect(s.wasteFactors.lumber).toBe(0.08);
    expect(s.wasteFactors.sheet).toBe(before.wasteFactors.sheet);
  });
  it('switches the current phase, but only to a real one', () => {
    const h = setup();
    unwrapOk(
      run(h, {
        type: 'settings.update',
        payload: { patch: { currentPhaseId: h.existingPhaseId } },
      }),
    );
    expect(h.doc().settings.currentPhaseId).toBe(h.existingPhaseId);
    fails(
      h,
      { type: 'settings.update', payload: { patch: { currentPhaseId: h.ids() } } },
      'INVALID_REFERENCE',
      /Phase/,
    );
  });
  it('rejects out-of-range values', () => {
    const h = setup();
    fails(
      h,
      { type: 'settings.update', payload: { patch: { wasteFactors: { lumber: 2 } } } },
      'INVALID_PAYLOAD',
    );
    fails(
      h,
      { type: 'settings.update', payload: { patch: { imperialPrecision: 8 } } },
      'INVALID_PAYLOAD',
    );
  });
});

describe('structures and levels', () => {
  it('creates a structure and levels, keeping levelIds ordered bottom to top', () => {
    const h = setup();
    const { structureId, levelId } = withHouse(h);
    const upper = h.ids();
    const basement = h.ids();
    unwrapOk(
      run(h, {
        type: 'level.create',
        payload: {
          level: {
            id: upper,
            structureId,
            phaseCreatedId: h.newPhaseId,
            elevation: 2800,
            height: 2700,
          },
        },
      }),
    );
    unwrapOk(
      run(h, {
        type: 'level.create',
        payload: {
          level: {
            id: basement,
            structureId,
            phaseCreatedId: h.existingPhaseId,
            elevation: -2700,
            height: 2700,
          },
        },
      }),
    );
    expect(h.doc().structures[structureId]!.levelIds).toEqual([basement, levelId, upper]);
  });
  it('undoing a level removes it from the structure too', () => {
    const h = setup();
    const { structureId, levelId } = withHouse(h);
    h.bus.undo();
    expect(h.doc().levels[levelId]).toBeUndefined();
    expect(h.doc().structures[structureId]!.levelIds).toEqual([]);
  });
  it('validates references and uniqueness', () => {
    const h = setup();
    const { structureId, levelId } = withHouse(h);
    fails(
      h,
      {
        type: 'level.create',
        payload: {
          level: {
            id: h.ids(),
            structureId: h.ids(),
            phaseCreatedId: h.newPhaseId,
            elevation: 0,
            height: 2700,
          },
        },
      },
      'INVALID_REFERENCE',
      /Structure/,
    );
    fails(
      h,
      {
        type: 'level.create',
        payload: {
          level: {
            id: levelId,
            structureId,
            phaseCreatedId: h.newPhaseId,
            elevation: 0,
            height: 2700,
          },
        },
      },
      'ALREADY_EXISTS',
    );
    fails(
      h,
      {
        type: 'level.create',
        payload: {
          level: { id: h.ids(), structureId, phaseCreatedId: h.ids(), elevation: 0, height: 2700 },
        },
      },
      'INVALID_REFERENCE',
      /Phase/,
    );
    fails(
      h,
      {
        type: 'level.create',
        payload: {
          level: {
            id: h.ids(),
            structureId,
            phaseCreatedId: h.newPhaseId,
            elevation: 0,
            height: 0,
          },
        },
      },
      'INVALID_PAYLOAD',
    );
    fails(
      h,
      {
        type: 'structure.create',
        payload: {
          structure: {
            id: h.ids(),
            kind: 'house',
            phaseCreatedId: h.newPhaseId,
            transform: at(0, 0),
            levelIds: [h.ids()],
          },
        },
      },
      'INVALID_REFERENCE',
      /Level/,
    );
  });
});

describe('assembly commands', () => {
  it('creates an assembly hosted on a level', () => {
    const h = setup();
    const { levelId } = withHouse(h);
    const a = makeAssembly(h, { type: 'wall', host: { kind: 'level', levelId } });
    unwrapOk(run(h, { type: 'assembly.create', payload: { assembly: a } }));
    expect(h.doc().assemblies[a.id]!.host).toEqual({ kind: 'level', levelId });
    expect(h.bus.undoLabel()).toBe('Add wall "Back deck"');
  });
  it('checks phase, host, layer, option and relation references', () => {
    const h = setup();
    const { structureId } = withHouse(h);
    const bad = (patch: Parameters<typeof makeAssembly>[1], re: RegExp) =>
      fails(
        h,
        { type: 'assembly.create', payload: { assembly: makeAssembly(h, patch) } },
        'INVALID_REFERENCE',
        re,
      );
    bad({ phaseCreatedId: h.ids() }, /Phase/);
    bad({ phaseDemolishedId: h.ids() }, /Phase/);
    bad({ host: { kind: 'level', levelId: h.ids() } }, /Level/);
    bad({ host: { kind: 'assembly', assemblyId: h.ids() } }, /Assembly/);
    bad({ layerId: h.ids() }, /Layer/);
    bad({ optionId: h.ids() }, /option/);
    bad({ relations: [{ kind: 'bearsOn', otherId: h.ids() }] }, /does not exist/);
    // but pointing at a real structure is fine (a deck attached to the house)
    unwrapOk(
      run(h, {
        type: 'assembly.create',
        payload: {
          assembly: makeAssembly(h, {
            relations: [{ kind: 'attachedTo', otherId: structureId, via: 'ledger' }],
          }),
        },
      }),
    );
  });
  it('rejects duplicates and malformed assemblies', () => {
    const h = setup();
    const a = makeAssembly(h);
    unwrapOk(run(h, { type: 'assembly.create', payload: { assembly: a } }));
    fails(h, { type: 'assembly.create', payload: { assembly: a } }, 'ALREADY_EXISTS');
    fails(
      h,
      { type: 'assembly.create', payload: { assembly: { ...makeAssembly(h), typeVersion: 0 } } },
      'INVALID_PAYLOAD',
    );
    fails(
      h,
      {
        type: 'assembly.create',
        payload: { assembly: { ...makeAssembly(h), relations: [{ kind: 'hosts' }] } },
      },
      'INVALID_PAYLOAD',
    );
  });
  it('merges and unsets params', () => {
    const h = setup();
    const a = makeAssembly(h, { params: { height: 762, spacing: 406.4, pattern: 'parallel' } });
    unwrapOk(run(h, { type: 'assembly.create', payload: { assembly: a } }));
    unwrapOk(
      run(h, {
        type: 'assembly.updateParams',
        payload: { id: a.id, patch: { height: 900 }, unset: ['pattern'] },
      }),
    );
    expect(h.doc().assemblies[a.id]!.params).toEqual({ height: 900, spacing: 406.4 });
    fails(h, { type: 'assembly.updateParams', payload: { id: h.ids(), patch: {} } }, 'NOT_FOUND');
  });
  it('places and edits metadata', () => {
    const h = setup();
    const a = makeAssembly(h);
    unwrapOk(run(h, { type: 'assembly.create', payload: { assembly: a } }));
    unwrapOk(
      run(h, { type: 'assembly.place', payload: { id: a.id, placement: at(1000, 2000, 5) } }),
    );
    unwrapOk(
      run(h, {
        type: 'assembly.update',
        payload: {
          id: a.id,
          patch: { name: 'Patio deck', hidden: true, lod: 'massing', tags: ['phase-2'] },
        },
      }),
    );
    expect(h.doc().assemblies[a.id]).toMatchObject({
      name: 'Patio deck',
      hidden: true,
      lod: 'massing',
      tags: ['phase-2'],
    });
    expect(h.doc().assemblies[a.id]!.placement.position).toEqual({ x: 1000, y: 2000, z: 5 });
    fails(
      h,
      { type: 'assembly.update', payload: { id: a.id, patch: { layerId: h.ids() } } },
      'INVALID_REFERENCE',
      /Layer/,
    );
  });
  it('sets, replaces and removes part overrides', () => {
    const h = setup();
    const a = makeAssembly(h);
    unwrapOk(run(h, { type: 'assembly.create', payload: { assembly: a } }));
    const set = (override: unknown) =>
      run(h, {
        type: 'assembly.setOverride',
        payload: { id: a.id, roleKey: 'studs/field/3', override },
      });
    unwrapOk(set({ suppress: true }));
    expect(h.doc().assemblies[a.id]!.overrides['studs/field/3']).toEqual({ suppress: true });
    unwrapOk(set({ catalogItemId: 'engineered.lvl.1_75x9_25' }));
    expect(h.doc().assemblies[a.id]!.overrides['studs/field/3']).toEqual({
      catalogItemId: 'engineered.lvl.1_75x9_25',
    });
    unwrapOk(set(null));
    expect(h.doc().assemblies[a.id]!.overrides).toEqual({});
    expect(set({ bogus: 1 }).ok).toBe(false);
  });
  it('clears an orphaned override when its key is reset', () => {
    const h = setup();
    const a = makeAssembly(h, { orphanedOverrides: { 'studs/field/9': { suppress: true } } });
    unwrapOk(run(h, { type: 'assembly.create', payload: { assembly: a } }));
    unwrapOk(
      run(h, {
        type: 'assembly.setOverride',
        payload: { id: a.id, roleKey: 'studs/field/9', override: null },
      }),
    );
    expect(h.doc().assemblies[a.id]!.orphanedOverrides).toEqual({});
  });
});

describe('assembly.delete cascades', () => {
  it('removes hosted assemblies, owned and hosted parts, relations and group membership', () => {
    const h = setup();
    const deck = makeAssembly(h, { name: 'Deck' });
    const stair = makeAssembly(h, {
      type: 'stair',
      name: 'Stair',
      host: { kind: 'assembly', assemblyId: deck.id },
    });
    const rail = makeAssembly(h, {
      type: 'railing',
      name: 'Rail',
      host: { kind: 'assembly', assemblyId: stair.id },
    }); // transitive
    const patio = makeAssembly(h, {
      type: 'patio',
      name: 'Patio',
      relations: [
        { kind: 'bearsOn', otherId: deck.id },
        { kind: 'clipsTo', otherId: stair.id },
      ],
    });
    for (const assembly of [deck, stair, rail, patio])
      unwrapOk(run(h, { type: 'assembly.create', payload: { assembly } }));

    const owned = makePart(h, { ownerAssemblyId: deck.id });
    const hosted = makePart(h, { hostRef: { kind: 'assembly', assemblyId: stair.id } });
    const free = makePart(h);
    for (const part of [owned, hosted, free])
      unwrapOk(run(h, { type: 'part.create', payload: { part } }));

    const before = h.doc();
    unwrapOk(run(h, { type: 'assembly.delete', payload: { id: deck.id } }));

    const after = h.doc();
    expect(Object.keys(after.assemblies)).toEqual([patio.id]);
    expect(Object.keys(after.parts)).toEqual([free.id]);
    expect(after.assemblies[patio.id]!.relations).toEqual([]); // both pointed at deleted assemblies
    h.bus.undo();
    expect(h.doc()).toEqual(before);
  });
  it('removes deleted ids from group membership', () => {
    const h = setup();
    const deck = makeAssembly(h);
    const owned = makePart(h, { ownerAssemblyId: deck.id });
    const free = makePart(h);
    unwrapOk(run(h, { type: 'assembly.create', payload: { assembly: deck } }));
    for (const part of [owned, free]) unwrapOk(run(h, { type: 'part.create', payload: { part } }));
    const groupId = h.ids();
    // No built-in command creates groups yet (P3-10), so load a document that has one.
    h.bus.load({
      ...h.doc(),
      groups: {
        [groupId]: {
          id: groupId,
          phaseCreatedId: h.newPhaseId,
          memberIds: [deck.id, owned.id, free.id],
        },
      },
    });
    unwrapOk(run(h, { type: 'assembly.delete', payload: { id: deck.id } }));
    expect(h.doc().groups[groupId]!.memberIds).toEqual([free.id]);
  });
  it('touches nothing unrelated: patches only mention what was deleted or rewritten', () => {
    const h = setup();
    const doomed = makeAssembly(h);
    const bystander = makeAssembly(h);
    const linked = makeAssembly(h, { relations: [{ kind: 'bearsOn', otherId: doomed.id }] });
    for (const assembly of [doomed, bystander, linked])
      unwrapOk(run(h, { type: 'assembly.create', payload: { assembly } }));
    const gid = h.ids();
    h.bus.load({
      ...h.doc(),
      groups: { [gid]: { id: gid, phaseCreatedId: h.newPhaseId, memberIds: [bystander.id] } },
    });
    const r = unwrapOk(run(h, { type: 'assembly.delete', payload: { id: doomed.id } }));
    expect([...r.affectedIds].sort()).toEqual([doomed.id, linked.id].sort()); // not the bystander, not the unrelated group
    expect(r.patches.some((p) => p.path[0] === 'groups')).toBe(false);
  });
  it('keeps unrelated relations', () => {
    const h = setup();
    const a = makeAssembly(h);
    const b = makeAssembly(h);
    const c = makeAssembly(h, { relations: [{ kind: 'bearsOn', otherId: b.id }] });
    for (const assembly of [a, b, c])
      unwrapOk(run(h, { type: 'assembly.create', payload: { assembly } }));
    unwrapOk(run(h, { type: 'assembly.delete', payload: { id: a.id } }));
    expect(h.doc().assemblies[c.id]!.relations).toEqual([{ kind: 'bearsOn', otherId: b.id }]);
  });
  it('fails for unknown assemblies', () => {
    const h = setup();
    fails(h, { type: 'assembly.delete', payload: { id: h.ids() } }, 'NOT_FOUND');
  });
});

describe('part commands', () => {
  it('creates, moves, edits and deletes parts', () => {
    const h = setup();
    const p = makePart(h);
    unwrapOk(run(h, { type: 'part.create', payload: { part: p } }));
    unwrapOk(run(h, { type: 'part.place', payload: { id: p.id, transform: at(10, 20, 30) } }));
    unwrapOk(
      run(h, {
        type: 'part.update',
        payload: {
          id: p.id,
          patch: {
            dims: { kind: 'linear', length: 1829 },
            ops: [{ op: 'miter', end: 'start', angle: 0.785, axis: 'width' }],
            name: 'Top plate',
          },
        },
      }),
    );
    const stored = h.doc().parts[p.id]!;
    expect(stored.transform.position).toEqual({ x: 10, y: 20, z: 30 });
    expect(stored.dims).toEqual({ kind: 'linear', length: 1829 });
    expect(stored.ops).toHaveLength(1);
    expect(stored.name).toBe('Top plate');
    unwrapOk(run(h, { type: 'part.delete', payload: { ids: [p.id] } }));
    expect(h.doc().parts[p.id]).toBeUndefined();
    expect(h.bus.undoLabel()).toBe('Delete part');
  });
  it('deletes several parts as one step', () => {
    const h = setup();
    const ps = [makePart(h), makePart(h), makePart(h)];
    for (const part of ps) unwrapOk(run(h, { type: 'part.create', payload: { part } }));
    unwrapOk(run(h, { type: 'part.delete', payload: { ids: ps.map((p) => p.id) } }));
    expect(h.bus.undoLabel()).toBe('Delete 3 parts');
    expect(Object.keys(h.doc().parts)).toEqual([]);
    h.bus.undo();
    expect(Object.keys(h.doc().parts)).toHaveLength(3);
  });
  it('part.delete is all-or-nothing', () => {
    const h = setup();
    const p = makePart(h);
    unwrapOk(run(h, { type: 'part.create', payload: { part: p } }));
    fails(h, { type: 'part.delete', payload: { ids: [p.id, h.ids()] } }, 'NOT_FOUND');
    expect(h.doc().parts[p.id]).toBeDefined();
  });
  it('validates references', () => {
    const h = setup();
    const bad = (patch: Parameters<typeof makePart>[1], re: RegExp) =>
      fails(
        h,
        { type: 'part.create', payload: { part: makePart(h, patch) } },
        'INVALID_REFERENCE',
        re,
      );
    bad({ phaseCreatedId: h.ids() }, /Phase/);
    bad({ ownerAssemblyId: h.ids() }, /Owner assembly/);
    bad({ groupId: h.ids() }, /Group/);
    bad({ hostRef: { kind: 'level', levelId: h.ids() } }, /Level/);
  });
  it('rejects bad geometry and duplicates', () => {
    const h = setup();
    const p = makePart(h);
    unwrapOk(run(h, { type: 'part.create', payload: { part: p } }));
    fails(h, { type: 'part.create', payload: { part: p } }, 'ALREADY_EXISTS');
    fails(
      h,
      {
        type: 'part.create',
        payload: { part: { ...makePart(h), dims: { kind: 'linear', length: -5 } } },
      },
      'INVALID_PAYLOAD',
    );
    fails(
      h,
      { type: 'part.create', payload: { part: { ...makePart(h), ops: [{ op: 'warp' }] } } },
      'INVALID_PAYLOAD',
    );
    fails(h, { type: 'part.place', payload: { id: h.ids(), transform: at(0, 0) } }, 'NOT_FOUND');
    fails(
      h,
      { type: 'part.update', payload: { id: p.id, patch: { layerId: h.ids() } } },
      'INVALID_REFERENCE',
    );
  });
});

describe('layer commands', () => {
  const layer = (h: Harness, name = 'Framing') => ({ id: h.ids(), name, visible: true });

  it('creates, edits and deletes layers, and undo restores them', () => {
    const h = setup();
    const l = layer(h);
    unwrapOk(run(h, { type: 'layer.create', payload: { layer: l } }));
    expect(h.doc().layers[l.id]).toEqual(l);
    unwrapOk(
      run(h, {
        type: 'layer.update',
        payload: { id: l.id, patch: { visible: false, name: 'Hidden' } },
      }),
    );
    expect(h.doc().layers[l.id]).toMatchObject({ visible: false, name: 'Hidden' });
    unwrapOk(run(h, { type: 'layer.delete', payload: { id: l.id } }));
    expect(h.doc().layers[l.id]).toBeUndefined();
    h.bus.undo();
    expect(h.doc().layers[l.id]).toMatchObject({ visible: false });
  });

  it('labels a visibility toggle for the Undo menu', () => {
    const h = setup();
    const l = layer(h);
    unwrapOk(run(h, { type: 'layer.create', payload: { layer: l } }));
    unwrapOk(run(h, { type: 'layer.update', payload: { id: l.id, patch: { visible: false } } }));
    expect(h.bus.undoLabel()).toBe('Hide layer');
  });

  it('deleting a layer frees the things on it', () => {
    const h = setup();
    const l = layer(h);
    unwrapOk(run(h, { type: 'layer.create', payload: { layer: l } }));
    const p = { ...makePart(h), layerId: l.id };
    unwrapOk(run(h, { type: 'part.create', payload: { part: p } }));
    unwrapOk(run(h, { type: 'layer.delete', payload: { id: l.id } }));
    expect(h.doc().parts[p.id]!.layerId).toBeUndefined();
  });

  it('rejects duplicates, unknown layers and empty names', () => {
    const h = setup();
    const l = layer(h);
    unwrapOk(run(h, { type: 'layer.create', payload: { layer: l } }));
    fails(h, { type: 'layer.create', payload: { layer: l } }, 'ALREADY_EXISTS');
    fails(
      h,
      { type: 'layer.update', payload: { id: h.ids(), patch: { visible: false } } },
      'NOT_FOUND',
    );
    fails(h, { type: 'layer.delete', payload: { id: h.ids() } }, 'NOT_FOUND');
    fails(
      h,
      { type: 'layer.update', payload: { id: l.id, patch: { name: '' } } },
      'INVALID_PAYLOAD',
    );
  });
});

describe('project price commands', () => {
  const price = (amount: number) => ({ amount, currency: 'USD' });
  const set = (h: Harness, amount: number, variantId = '8ft') =>
    unwrapOk(
      run(h, {
        type: 'catalog.setPrice',
        payload: { catalogItemId: 'lumber.spf.2x4', variantId, price: price(amount) },
      }),
    );

  it('sets, replaces and clears a project price, and undo restores it', () => {
    const h = setup();
    set(h, 4.5);
    expect(h.doc().catalog.priceOverrides).toEqual([
      { catalogItemId: 'lumber.spf.2x4', variantId: '8ft', price: price(4.5) },
    ]);
    set(h, 5);
    expect(h.doc().catalog.priceOverrides).toHaveLength(1);
    expect(h.doc().catalog.priceOverrides![0]!.price.amount).toBe(5);
    unwrapOk(
      run(h, {
        type: 'catalog.clearPrice',
        payload: { catalogItemId: 'lumber.spf.2x4', variantId: '8ft' },
      }),
    );
    expect(h.doc().catalog.priceOverrides).toBeUndefined();
    h.bus.undo();
    expect(h.doc().catalog.priceOverrides![0]!.price.amount).toBe(5);
  });
  it('keeps overrides for other variants and items', () => {
    const h = setup();
    set(h, 4, '8ft');
    set(h, 6, '10ft');
    unwrapOk(
      run(h, {
        type: 'catalog.clearPrice',
        payload: { catalogItemId: 'lumber.spf.2x4', variantId: '8ft' },
      }),
    );
    expect(h.doc().catalog.priceOverrides!.map((o) => o.variantId)).toEqual(['10ft']);
  });
  it('clearing what is not there is a quiet no-op', () => {
    const h = setup();
    unwrapOk(
      run(h, { type: 'catalog.clearPrice', payload: { catalogItemId: 'x.y', variantId: 'z' } }),
    );
    expect(h.bus.canUndo()).toBe(false);
  });
  it('rejects a negative price', () => {
    const h = setup();
    fails(
      h,
      {
        type: 'catalog.setPrice',
        payload: { catalogItemId: 'a.b', variantId: 'c', price: price(-1) },
      },
      'INVALID_PAYLOAD',
    );
  });
});

describe('groups and components', () => {
  function threeParts(h: Harness) {
    const ps = [makePart(h), makePart(h), makePart(h)].map((p, i) => ({
      ...p,
      transform: at(1000 * i, 500),
    }));
    for (const part of ps) unwrapOk(run(h, { type: 'part.create', payload: { part } }));
    return ps;
  }
  const group = (h: Harness, ids: string[]) => ({
    id: h.ids(),
    phaseCreatedId: h.newPhaseId,
    memberIds: ids,
  });

  it('groups parts, ungroups them, and undo restores the group', () => {
    const h = setup();
    const ps = threeParts(h);
    const g = group(h, [ps[0]!.id, ps[1]!.id]);
    unwrapOk(run(h, { type: 'group.create', payload: { group: g } }));
    expect(h.doc().parts[ps[0]!.id]!.groupId).toBe(g.id);
    unwrapOk(run(h, { type: 'group.ungroup', payload: { id: g.id } }));
    expect(h.doc().groups[g.id]).toBeUndefined();
    expect(h.doc().parts[ps[0]!.id]!.groupId).toBeUndefined();
    h.bus.undo();
    expect(h.doc().parts[ps[0]!.id]!.groupId).toBe(g.id);
  });
  it('a part can only be in one group, and a group needs real parts', () => {
    const h = setup();
    const ps = threeParts(h);
    unwrapOk(run(h, { type: 'group.create', payload: { group: group(h, [ps[0]!.id]) } }));
    fails(h, { type: 'group.create', payload: { group: group(h, [ps[0]!.id]) } }, 'INVALID_STATE');
    fails(h, { type: 'group.create', payload: { group: group(h, [h.ids()]) } }, 'NOT_FOUND');
    fails(h, { type: 'group.create', payload: { group: group(h, []) } }, 'INVALID_PAYLOAD');
  });

  describe('components', () => {
    function make(h: Harness) {
      const ps = threeParts(h);
      const def = h.ids();
      const inst = h.ids();
      const defParts = ps.map(() => h.ids());
      unwrapOk(
        run(h, {
          type: 'component.create',
          payload: {
            definitionId: def,
            instanceId: inst,
            name: 'Sawhorse',
            phaseCreatedId: h.newPhaseId,
            partIds: ps.map((p) => p.id),
            definitionPartIds: defParts,
            origin: at(1000, 500),
          },
        }),
      );
      return { ps, def, inst, defParts };
    }
    const insert = (h: Harness, def: string, x: number) => {
      const inst = h.ids();
      const ids = h.doc().groups[def]!.memberIds.map(() => h.ids());
      unwrapOk(
        run(h, {
          type: 'component.insert',
          payload: {
            definitionId: def,
            instanceId: inst,
            partIds: ids,
            transform: at(x, 0),
            phaseCreatedId: h.newPhaseId,
          },
        }),
      );
      return { inst, ids };
    };

    it('makes the selection the first instance and keeps a hidden master copy relative to the origin', () => {
      const h = setup();
      const { ps, def, inst, defParts } = make(h);
      const d = h.doc();
      expect(d.groups[def]).toMatchObject({ componentId: def, meta: { component: 'definition' } });
      expect(d.groups[inst]).toMatchObject({ componentId: def, memberIds: ps.map((p) => p.id) });
      expect(d.parts[defParts[0]!]).toMatchObject({ hidden: true, groupId: def });
      // the master copies are stored relative to the origin at x = 1000
      expect(defParts.map((id) => d.parts[id]!.transform.position.x)).toEqual([-1000, 0, 1000]);
      expect(d.parts[ps[1]!.id]!.groupId).toBe(inst);
      expect(d.parts[ps[1]!.id]!.hidden).toBeUndefined();
    });
    it('inserts instances where asked, as ordinary visible parts in a group', () => {
      const h = setup();
      const { def } = make(h);
      const { inst, ids } = insert(h, def, 5000);
      const d = h.doc();
      expect(d.groups[inst]!.memberIds).toEqual(ids);
      expect(ids.map((id) => d.parts[id]!.transform.position.x)).toEqual([4000, 5000, 6000]);
      expect(ids.every((id) => !d.parts[id]!.hidden && d.parts[id]!.groupId === inst)).toBe(true);
    });
    it('AC: insert twice, edit the definition, and both instances follow', () => {
      const h = setup();
      const { def, defParts } = make(h);
      const a = insert(h, def, 5000);
      const b = insert(h, def, 9000);
      unwrapOk(
        run(h, { type: 'component.setEditing', payload: { definitionId: def, editing: true } }),
      );
      expect(h.doc().parts[defParts[0]!]!.hidden).toBeUndefined();
      // lengthen the first master part
      unwrapOk(
        run(h, {
          type: 'part.update',
          payload: { id: defParts[0]!, patch: { dims: { kind: 'linear', length: 1234 } } },
        }),
      );
      unwrapOk(
        run(h, { type: 'component.setEditing', payload: { definitionId: def, editing: false } }),
      );
      const instances = Object.values(h.doc().groups).filter(
        (g) => g.componentId === def && g.meta?.['component'] !== 'definition',
      );
      expect(instances).toHaveLength(3);
      const newIds = Object.fromEntries(
        instances.map((g) => [g.id, g.memberIds.map(() => h.ids())]),
      );
      unwrapOk(run(h, { type: 'component.sync', payload: { definitionId: def, newIds } }));
      const d = h.doc();
      for (const g of instances) {
        const members = d.groups[g.id]!.memberIds.map((id) => d.parts[id]!);
        expect(members).toHaveLength(3);
        expect(members[0]!.dims).toMatchObject({ length: 1234 });
        expect(members.every((m) => m.groupId === g.id)).toBe(true);
      }
      expect(d.parts[d.groups[a.inst]!.memberIds[1]!]!.transform.position.x).toBe(5000);
      expect(d.parts[d.groups[b.inst]!.memberIds[1]!]!.transform.position.x).toBe(9000);
      // the old parts are gone, so nothing is counted twice
      expect(a.ids.every((id) => d.parts[id] === undefined)).toBe(true);
      expect(h.bus.undoLabel()).toBe('Update component instances');
    });
    it('sync needs new ids for every instance', () => {
      const h = setup();
      const { def } = make(h);
      fails(
        h,
        { type: 'component.sync', payload: { definitionId: def, newIds: {} } },
        'INVALID_PAYLOAD',
      );
    });
    it('cannot be deleted while it is used, then can', () => {
      const h = setup();
      const { def, inst, defParts } = make(h);
      fails(h, { type: 'component.delete', payload: { definitionId: def } }, 'INVALID_STATE');
      unwrapOk(run(h, { type: 'group.ungroup', payload: { id: inst } }));
      unwrapOk(run(h, { type: 'component.delete', payload: { definitionId: def } }));
      expect(h.doc().groups[def]).toBeUndefined();
      expect(defParts.every((id) => h.doc().parts[id] === undefined)).toBe(true);
    });
    it('the definition itself cannot be ungrouped, and unknown components are rejected', () => {
      const h = setup();
      const { def } = make(h);
      fails(h, { type: 'group.ungroup', payload: { id: def } }, 'INVALID_STATE');
      fails(
        h,
        {
          type: 'component.insert',
          payload: {
            definitionId: h.ids(),
            instanceId: h.ids(),
            partIds: [h.ids()],
            transform: at(0, 0),
            phaseCreatedId: h.newPhaseId,
          },
        },
        'NOT_FOUND',
      );
    });
    it('insert needs one id per part', () => {
      const h = setup();
      const { def } = make(h);
      fails(
        h,
        {
          type: 'component.insert',
          payload: {
            definitionId: def,
            instanceId: h.ids(),
            partIds: [h.ids()],
            transform: at(0, 0),
            phaseCreatedId: h.newPhaseId,
          },
        },
        'INVALID_PAYLOAD',
      );
    });
    it('undo of making a component restores the original parts', () => {
      const h = setup();
      const { ps, def } = make(h);
      h.bus.undo();
      expect(h.doc().groups[def]).toBeUndefined();
      expect(h.doc().parts[ps[0]!.id]!.groupId).toBeUndefined();
    });
  });
});

describe('scope commands', () => {
  const scope = (h: Harness) => ({
    id: h.ids(),
    name: 'Deck',
    include: { kind: 'all' as const },
    phaseFilter: 'newOnly' as const,
    groupBy: 'category' as const,
    optimizer: { kerf: 3.175, minOffcut: 0, allowMixedLengths: true },
  });
  it('saves, edits and deletes scopes, and undo restores them', () => {
    const h = setup();
    const s = scope(h);
    unwrapOk(run(h, { type: 'scope.create', payload: { scope: s } }));
    expect(h.doc().materialScopes[s.id]).toEqual(s);
    unwrapOk(run(h, { type: 'scope.update', payload: { scope: { ...s, name: 'Deck 2' } } }));
    expect(h.doc().materialScopes[s.id]!.name).toBe('Deck 2');
    unwrapOk(run(h, { type: 'scope.delete', payload: { id: s.id } }));
    expect(h.doc().materialScopes[s.id]).toBeUndefined();
    h.bus.undo();
    expect(h.doc().materialScopes[s.id]!.name).toBe('Deck 2');
  });
  it('refuses a duplicate, an unknown update and an unknown delete', () => {
    const h = setup();
    const s = scope(h);
    unwrapOk(run(h, { type: 'scope.create', payload: { scope: s } }));
    fails(h, { type: 'scope.create', payload: { scope: s } }, 'ALREADY_EXISTS');
    fails(h, { type: 'scope.update', payload: { scope: { ...s, id: h.ids() } } }, 'NOT_FOUND');
    fails(h, { type: 'scope.delete', payload: { id: h.ids() } }, 'NOT_FOUND');
  });
});

describe('assembly override commands', () => {
  it('re-targets an edit and refuses to overwrite another', () => {
    const h = setup();
    const id = h.ids();
    const phase = h.doc().phases[0]!.id;
    unwrapOk(
      run(h, {
        type: 'assembly.create',
        payload: {
          assembly: {
            id,
            type: 'fence',
            typeVersion: 1,
            phaseCreatedId: phase,
            host: { kind: 'site' },
            placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            params: {},
            relations: [],
            overrides: { a: { suppress: true }, b: { notes: 'x' } },
          },
        },
      }),
    );
    unwrapOk(run(h, { type: 'assembly.retargetOverride', payload: { id, from: 'a', to: 'c' } }));
    expect(Object.keys(h.doc().assemblies[id]!.overrides).sort()).toEqual(['b', 'c']);
    fails(
      h,
      { type: 'assembly.retargetOverride', payload: { id, from: 'c', to: 'b' } },
      'ALREADY_EXISTS',
    );
    fails(
      h,
      { type: 'assembly.retargetOverride', payload: { id, from: 'zz', to: 'q' } },
      'NOT_FOUND',
    );
  });
});

describe('site.update', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 30000, y: 0 },
    { x: 30000, y: 40000 },
    { x: 0, y: 40000 },
  ];
  it('sets the boundary, setbacks, terrain and location, and undo restores each', () => {
    const h = setup();
    unwrapOk(
      run(h, { type: 'site.update', payload: { boundary: { polygon: square, source: 'drawn' } } }),
    );
    expect(h.doc().site.boundary?.polygon).toHaveLength(4);
    unwrapOk(
      run(h, {
        type: 'site.update',
        payload: { setbacks: [{ edgeIndex: 0, distance: 6000, label: 'Front' }] },
      }),
    );
    expect(h.doc().site.setbacks).toEqual([{ edgeIndex: 0, distance: 6000, label: 'Front' }]);
    unwrapOk(
      run(h, {
        type: 'site.update',
        payload: {
          terrain: { kind: 'plane', origin: { x: 0, y: 0, z: 0 }, slopeX: 0.05, slopeY: 0 },
        },
      }),
    );
    expect(h.doc().site.terrain.kind).toBe('plane');
    unwrapOk(
      run(h, {
        type: 'site.update',
        payload: { location: { lat: 40, lon: -105 }, trueNorthAngle: 0.1 },
      }),
    );
    expect(h.doc().site.location).toEqual({ lat: 40, lon: -105 });
    unwrapOk(run(h, { type: 'site.update', payload: { location: null, boundary: null } }));
    expect(h.doc().site.location).toBeUndefined();
    expect(h.doc().site.boundary).toBeUndefined();
    h.bus.undo();
    expect(h.doc().site.boundary).toBeDefined();
    expect(h.doc().site.trueNorthAngle).toBe(0.1);
  });
  it('refuses a setback on an edge that is not there, and a bad terrain', () => {
    const h = setup();
    unwrapOk(
      run(h, { type: 'site.update', payload: { boundary: { polygon: square, source: 'drawn' } } }),
    );
    fails(
      h,
      { type: 'site.update', payload: { setbacks: [{ edgeIndex: 9, distance: 1 }] } },
      'INVALID_REFERENCE',
    );
    expect(
      run(h, {
        type: 'site.update',
        payload: { terrain: { kind: 'tin', points: [{ x: 0, y: 0, z: 0 }] } } as never,
      }).ok,
    ).toBe(false);
  });
});

describe('assembly.setRelations', () => {
  it('replaces the relations, checks the targets, and undo restores them', () => {
    const h = setup();
    const phase = h.doc().phases[0]!.id;
    const mk = (id: string) =>
      unwrapOk(
        run(h, {
          type: 'assembly.create',
          payload: {
            assembly: {
              id,
              type: 'wall',
              typeVersion: 1,
              phaseCreatedId: phase,
              host: { kind: 'site' },
              placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
              params: {},
              relations: [],
              overrides: {},
            },
          },
        }),
      );
    const a = h.ids();
    const b = h.ids();
    mk(a);
    mk(b);
    unwrapOk(
      run(h, {
        type: 'assembly.setRelations',
        payload: {
          id: a,
          relations: [{ kind: 'joins', otherId: b, atEnd: 'start', otherAt: 'end', style: 'butt' }],
        },
      }),
    );
    expect(h.doc().assemblies[a]!.relations).toHaveLength(1);
    fails(
      h,
      {
        type: 'assembly.setRelations',
        payload: { id: a, relations: [{ kind: 'joins', otherId: h.ids(), atEnd: 'start' }] },
      },
      'INVALID_REFERENCE',
    );
    h.bus.undo();
    expect(h.doc().assemblies[a]!.relations).toHaveLength(0);
  });
});

describe('structure and level editing', () => {
  const setupHouse = () => {
    const h = setup();
    const phase = h.doc().phases[0]!.id;
    const sid = h.ids();
    const l1 = h.ids();
    const l2 = h.ids();
    const base = { phaseCreatedId: phase };
    unwrapOk(
      run(h, {
        type: 'structure.create',
        payload: {
          structure: {
            id: sid,
            kind: 'house',
            name: 'House',
            ...base,
            transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            levelIds: [],
          },
        },
      }),
    );
    unwrapOk(
      run(h, {
        type: 'level.create',
        payload: {
          level: { id: l1, name: 'Main', structureId: sid, elevation: 0, height: 2700, ...base },
        },
      }),
    );
    unwrapOk(
      run(h, {
        type: 'level.create',
        payload: {
          level: {
            id: l2,
            name: 'Upper',
            structureId: sid,
            elevation: 2800,
            height: 2700,
            ...base,
          },
        },
      }),
    );
    return { h, sid, l1, l2, phase };
  };
  it('edits a level and keeps the levels in order from the bottom', () => {
    const { h, sid, l1, l2 } = setupHouse();
    unwrapOk(
      run(h, {
        type: 'level.update',
        payload: { id: l1, patch: { elevation: 5000, name: 'Roof deck' } },
      }),
    );
    expect(h.doc().structures[sid]!.levelIds).toEqual([l2, l1]);
    expect(h.doc().levels[l1]).toMatchObject({ name: 'Roof deck', elevation: 5000 });
    unwrapOk(run(h, { type: 'level.update', payload: { id: l1, patch: { hidden: true } } }));
    expect(h.doc().levels[l1]!.hidden).toBe(true);
    unwrapOk(
      run(h, { type: 'level.update', payload: { id: l2, patch: { defaultWallHeight: 2500 } } }),
    );
    unwrapOk(
      run(h, { type: 'level.update', payload: { id: l2, patch: { defaultWallHeight: null } } }),
    );
    expect(h.doc().levels[l2]!.defaultWallHeight).toBeUndefined();
    fails(h, { type: 'level.update', payload: { id: h.ids(), patch: { name: 'x' } } }, 'NOT_FOUND');
  });
  it('deletes a level, but not one that something stands on', () => {
    const { h, sid, l1, l2, phase } = setupHouse();
    unwrapOk(
      run(h, {
        type: 'assembly.create',
        payload: {
          assembly: {
            id: h.ids(),
            type: 'wall',
            typeVersion: 1,
            phaseCreatedId: phase,
            host: { kind: 'level', levelId: l1 },
            placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            params: {},
            relations: [],
            overrides: {},
          },
        },
      }),
    );
    fails(h, { type: 'level.delete', payload: { id: l1 } }, 'INVALID_STATE');
    unwrapOk(run(h, { type: 'level.delete', payload: { id: l2 } }));
    expect(h.doc().structures[sid]!.levelIds).toEqual([l1]);
    h.bus.undo();
    expect(h.doc().structures[sid]!.levelIds).toEqual([l1, l2]);
    fails(h, { type: 'structure.delete', payload: { id: sid } }, 'INVALID_STATE');
  });
  it('renames and hides a structure; deleting an empty one takes its levels', () => {
    const { h, sid, l1, l2 } = setupHouse();
    unwrapOk(
      run(h, {
        type: 'structure.update',
        payload: { id: sid, patch: { name: 'Main house', hidden: true } },
      }),
    );
    expect(h.doc().structures[sid]).toMatchObject({ name: 'Main house', hidden: true });
    unwrapOk(run(h, { type: 'structure.delete', payload: { id: sid } }));
    expect(h.doc().structures[sid]).toBeUndefined();
    expect(h.doc().levels[l1]).toBeUndefined();
    expect(h.doc().levels[l2]).toBeUndefined();
  });
});

describe('sync.published', () => {
  const payload = (revision: number) => ({
    scopeKey: 'project',
    remoteListId: '0b0f4a3e-6a41-4b7b-9d6e-0f1d2c3b4a59',
    revision,
    publishedAt: '2026-11-30T12:00:00.000Z',
  });
  it('remembers the remote list and its revision, and undo takes it back', () => {
    const h = setup();
    unwrapOk(run(h, { type: 'sync.published', payload: payload(1) }));
    expect(h.doc().sync.publishedLists['project']?.revision).toBe(1);
    unwrapOk(run(h, { type: 'sync.published', payload: payload(2) }));
    expect(h.doc().sync.publishedLists['project']?.revision).toBe(2);
    h.bus.undo();
    expect(h.doc().sync.publishedLists['project']?.revision).toBe(1);
  });
  it('refuses a revision of zero', () => {
    const h = setup();
    expect(run(h, { type: 'sync.published', payload: payload(0) }).ok).toBe(false);
  });
});

describe('views and annotations', () => {
  const view = (h: Harness) => ({
    id: h.ids(),
    name: 'South',
    kind: 'elevation' as const,
    camera: {
      position: { x: 0, y: -10000, z: 1500 },
      target: { x: 0, y: 0, z: 1500 },
      up: { x: 0, y: 0, z: 1 },
    },
    phaseId: h.existingPhaseId,
    optionSelection: {},
    style: 'hiddenLine' as const,
  });
  const marker = (h: Harness, viewId: string) => ({
    id: h.ids(),
    kind: 'elevationMarker' as const,
    viewId,
    position: { x: 0, y: -5000, z: 0 },
    direction: { x: 0, y: 1, z: 0 },
    phaseCreatedId: h.existingPhaseId,
  });

  it('creates, edits and deletes a view, and undo restores it', () => {
    const h = setup();
    const v = view(h);
    unwrapOk(run(h, { type: 'view.create', payload: { view: v } }));
    unwrapOk(run(h, { type: 'view.update', payload: { view: { ...v, name: 'South elevation' } } }));
    expect(h.doc().views[v.id]!.name).toBe('South elevation');
    unwrapOk(run(h, { type: 'view.delete', payload: { id: v.id } }));
    expect(h.doc().views[v.id]).toBeUndefined();
    h.bus.undo();
    expect(h.doc().views[v.id]!.name).toBe('South elevation');
  });

  it('deleting a view removes the markers that make it', () => {
    const h = setup();
    const v = view(h);
    unwrapOk(run(h, { type: 'view.create', payload: { view: v } }));
    const m = marker(h, v.id);
    unwrapOk(run(h, { type: 'annotation.create', payload: { annotation: m } }));
    expect(h.doc().annotations[m.id]).toBeDefined();
    unwrapOk(run(h, { type: 'view.delete', payload: { id: v.id } }));
    expect(h.doc().annotations[m.id]).toBeUndefined();
  });

  it('refuses a marker for a view that does not exist, and unknown ids', () => {
    const h = setup();
    fails(
      h,
      { type: 'annotation.create', payload: { annotation: marker(h, h.ids()) } },
      'NOT_FOUND',
    );
    fails(h, { type: 'view.update', payload: { view: view(h) } }, 'NOT_FOUND');
    fails(h, { type: 'view.delete', payload: { id: h.ids() } }, 'NOT_FOUND');
    fails(h, { type: 'annotation.delete', payload: { id: h.ids() } }, 'NOT_FOUND');
  });

  it('moves a marker', () => {
    const h = setup();
    const v = view(h);
    unwrapOk(run(h, { type: 'view.create', payload: { view: v } }));
    const m = marker(h, v.id);
    unwrapOk(run(h, { type: 'annotation.create', payload: { annotation: m } }));
    unwrapOk(
      run(h, {
        type: 'annotation.update',
        payload: { annotation: { ...m, position: { x: 100, y: -5000, z: 0 } } },
      }),
    );
    expect(h.doc().annotations[m.id]!.position!.x).toBe(100);
  });
});

describe('sheets', () => {
  const mk = (h: Harness) => {
    const view = {
      id: h.ids(),
      name: 'Plan',
      kind: 'plan' as const,
      camera: {
        position: { x: 0, y: 0, z: 10000 },
        target: { x: 0, y: 0, z: 0 },
        up: { x: 0, y: 1, z: 0 },
      },
      phaseId: h.existingPhaseId,
      optionSelection: {},
      style: 'hiddenLine' as const,
    };
    unwrapOk(run(h, { type: 'view.create', payload: { view } }));
    const sheet = {
      id: h.ids(),
      name: 'A-101',
      size: 'arch-d' as const,
      orientation: 'landscape' as const,
      titleBlock: {},
      viewports: [{ viewId: view.id, position: { x: 200, y: 200 }, scale: 1 / 48 }],
    };
    return { view, sheet };
  };
  it('creates, edits and deletes a sheet; undo restores it', () => {
    const h = setup();
    const { sheet } = mk(h);
    unwrapOk(run(h, { type: 'sheet.create', payload: { sheet } }));
    unwrapOk(run(h, { type: 'sheet.update', payload: { sheet: { ...sheet, name: 'A-102' } } }));
    expect(h.doc().sheets[sheet.id]!.name).toBe('A-102');
    unwrapOk(run(h, { type: 'sheet.delete', payload: { id: sheet.id } }));
    h.bus.undo();
    expect(h.doc().sheets[sheet.id]!.name).toBe('A-102');
  });
  it('refuses a viewport for a view that does not exist', () => {
    const h = setup();
    const { sheet } = mk(h);
    const bad = { ...sheet, viewports: [{ ...sheet.viewports[0]!, viewId: h.ids() }] };
    fails(h, { type: 'sheet.create', payload: { sheet: bad } }, 'NOT_FOUND');
  });
  it('deleting a view takes its viewports off sheets', () => {
    const h = setup();
    const { view, sheet } = mk(h);
    unwrapOk(run(h, { type: 'sheet.create', payload: { sheet } }));
    unwrapOk(run(h, { type: 'view.delete', payload: { id: view.id } }));
    expect(h.doc().sheets[sheet.id]!.viewports).toHaveLength(0);
  });
});

describe('phases', () => {
  const newPhase = (h: Harness, name = 'Phase 2') => ({
    id: h.ids(),
    name,
    kind: 'new' as const,
    order: 99,
  });
  it('adds a phase at the end, renames it, moves it, and undo restores it', () => {
    const h = setup();
    const a = newPhase(h, 'Deck');
    const b = newPhase(h, 'Basement');
    unwrapOk(run(h, { type: 'phase.create', payload: { phase: a } }));
    unwrapOk(run(h, { type: 'phase.create', payload: { phase: b } }));
    expect(h.doc().phases.map((p) => [p.name, p.order])).toEqual([
      ['Existing', 0],
      ['New Construction', 1],
      ['Deck', 2],
      ['Basement', 3],
    ]);
    unwrapOk(
      run(h, {
        type: 'phase.update',
        payload: { id: a.id, patch: { name: 'Back deck', color: '#2a9d8f' } },
      }),
    );
    expect(h.doc().phases.find((p) => p.id === a.id)).toMatchObject({
      name: 'Back deck',
      color: '#2a9d8f',
    });
    unwrapOk(run(h, { type: 'phase.move', payload: { id: b.id, to: 2 } }));
    expect(h.doc().phases.map((p) => p.name)).toEqual([
      'Existing',
      'New Construction',
      'Basement',
      'Back deck',
    ]);
    h.bus.undo();
    expect(h.doc().phases.find((p) => p.id === b.id)!.order).toBe(3);
  });
  it('keeps Existing first and does not allow a second one', () => {
    const h = setup();
    const existing = h.doc().phases.find((p) => p.kind === 'existing')!;
    fails(h, { type: 'phase.move', payload: { id: existing.id, to: 2 } }, 'INVALID_REFERENCE');
    fails(
      h,
      { type: 'phase.create', payload: { phase: { ...newPhase(h), kind: 'existing' } } },
      'INVALID_REFERENCE',
    );
    const np = h.doc().phases.find((p) => p.kind === 'new')!;
    unwrapOk(run(h, { type: 'phase.move', payload: { id: np.id, to: 0 } }));
    expect(h.doc().phases[0]!.kind).toBe('existing');
    expect(h.doc().phases.find((p) => p.id === np.id)!.order).toBe(1);
  });
  it('deleting a phase moves what was in it to the phase before, and the current phase too', () => {
    const h = setup();
    const p2 = newPhase(h, 'Deck');
    unwrapOk(run(h, { type: 'phase.create', payload: { phase: p2 } }));
    unwrapOk(run(h, { type: 'settings.update', payload: { patch: { currentPhaseId: p2.id } } }));
    const partId = h.ids();
    unwrapOk(
      run(h, {
        type: 'part.create',
        payload: {
          part: {
            id: partId,
            phaseCreatedId: p2.id,
            catalogItemId: 'lumber.spf.2x4',
            transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            dims: { kind: 'linear', length: 1000 },
            ops: [],
          },
        },
      }),
    );
    unwrapOk(run(h, { type: 'phase.delete', payload: { id: p2.id } }));
    const before = h.doc().phases.find((p) => p.kind === 'new')!.id;
    expect(h.doc().parts[partId]!.phaseCreatedId).toBe(before);
    expect(h.doc().settings.currentPhaseId).toBe(before);
    fails(
      h,
      {
        type: 'phase.delete',
        payload: { id: h.doc().phases.find((p) => p.kind === 'existing')!.id },
      },
      'INVALID_REFERENCE',
    );
  });
});

describe('demolition', () => {
  const addPart = (h: Harness, phaseId: string) => {
    const id = h.ids();
    unwrapOk(
      run(h, {
        type: 'part.create',
        payload: {
          part: {
            id,
            phaseCreatedId: phaseId,
            catalogItemId: 'lumber.spf.2x4',
            transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            dims: { kind: 'linear', length: 1000 },
            ops: [],
          },
        },
      }),
    );
    return id;
  };
  it('demolishes a part in the new phase and restores it; both undo', () => {
    const h = setup();
    const existing = h.doc().phases.find((p) => p.kind === 'existing')!.id;
    const nw = h.doc().phases.find((p) => p.kind === 'new')!.id;
    const id = addPart(h, existing);
    unwrapOk(
      run(h, { type: 'entity.demolish', payload: { target: { kind: 'part', id }, phaseId: nw } }),
    );
    expect(h.doc().parts[id]!.phaseDemolishedId).toBe(nw);
    h.bus.undo();
    expect(h.doc().parts[id]!.phaseDemolishedId ?? null).toBeNull();
    unwrapOk(
      run(h, { type: 'entity.demolish', payload: { target: { kind: 'part', id }, phaseId: nw } }),
    );
    unwrapOk(run(h, { type: 'entity.restore', payload: { target: { kind: 'part', id } } }));
    expect(h.doc().parts[id]!.phaseDemolishedId).toBeNull();
  });
  it('refuses to demolish something before it was made', () => {
    const h = setup();
    const existing = h.doc().phases.find((p) => p.kind === 'existing')!.id;
    const nw = h.doc().phases.find((p) => p.kind === 'new')!.id;
    const id = addPart(h, nw);
    fails(
      h,
      { type: 'entity.demolish', payload: { target: { kind: 'part', id }, phaseId: existing } },
      'INVALID_REFERENCE',
    );
  });
  it('demolishes one part of an assembly by an override, and restoring removes the override', () => {
    const h = setup();
    const nw = h.doc().phases.find((p) => p.kind === 'new')!.id;
    const aid = h.ids();
    unwrapOk(
      run(h, {
        type: 'assembly.create',
        payload: {
          assembly: {
            id: aid,
            type: 'wall',
            typeVersion: 1,
            phaseCreatedId: h.existingPhaseId,
            host: { kind: 'site' },
            placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            params: {},
            relations: [],
            overrides: {},
          },
        },
      }),
    );
    unwrapOk(
      run(h, {
        type: 'entity.demolish',
        payload: {
          target: { kind: 'generatedPart', assemblyId: aid, roleKey: 'studs/field/3' },
          phaseId: nw,
        },
      }),
    );
    expect(h.doc().assemblies[aid]!.overrides['studs/field/3']).toEqual({ phaseDemolishedId: nw });
    unwrapOk(
      run(h, {
        type: 'entity.restore',
        payload: { target: { kind: 'generatedPart', assemblyId: aid, roleKey: 'studs/field/3' } },
      }),
    );
    expect(h.doc().assemblies[aid]!.overrides['studs/field/3']).toBeUndefined();
  });
});

describe('design options', () => {
  const mkSet = (h: Harness) => {
    const set = {
      id: h.ids(),
      name: 'Deck design',
      optionIds: [h.ids(), h.ids()],
      primaryOptionId: '',
    };
    set.primaryOptionId = set.optionIds[0]!;
    const options = set.optionIds.map((id, i) => ({
      id,
      setId: set.id,
      name: i === 0 ? 'Composite' : 'Cedar',
    }));
    return { set, options };
  };
  const addPart = (h: Harness, optionId: string | null) => {
    const id = h.ids();
    unwrapOk(
      run(h, {
        type: 'part.create',
        payload: {
          part: {
            id,
            phaseCreatedId: h.existingPhaseId,
            optionId,
            catalogItemId: 'lumber.spf.2x4',
            transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            dims: { kind: 'linear', length: 1000 },
            ops: [],
          },
        },
      }),
    );
    return id;
  };
  it('makes a set, switches between its options, and undo restores both', () => {
    const h = setup();
    const { set, options } = mkSet(h);
    unwrapOk(run(h, { type: 'option.createSet', payload: { set, options } }));
    unwrapOk(
      run(h, { type: 'option.select', payload: { setId: set.id, optionId: set.optionIds[1]! } }),
    );
    expect(h.doc().settings.activeOptionSelection[set.id]).toBe(set.optionIds[1]);
    h.bus.undo();
    expect(h.doc().settings.activeOptionSelection[set.id]).toBeUndefined();
    h.bus.undo();
    expect(h.doc().optionSets[set.id]).toBeUndefined();
  });
  it('refuses a set whose options do not match', () => {
    const h = setup();
    const { set, options } = mkSet(h);
    fails(
      h,
      { type: 'option.createSet', payload: { set: { ...set, primaryOptionId: h.ids() }, options } },
      'INVALID_REFERENCE',
    );
    fails(
      h,
      {
        type: 'option.createSet',
        payload: { set, options: options.map((o) => ({ ...o, setId: h.ids() })) },
      },
      'INVALID_REFERENCE',
    );
  });
  it('assigns things to an option; accepting one keeps its things, deletes the others, and removes the set', () => {
    const h = setup();
    const { set, options } = mkSet(h);
    unwrapOk(run(h, { type: 'option.createSet', payload: { set, options } }));
    const always = addPart(h, null);
    const a = addPart(h, set.optionIds[0]!);
    const b = addPart(h, set.optionIds[1]!);
    unwrapOk(
      run(h, { type: 'option.accept', payload: { setId: set.id, optionId: set.optionIds[1]! } }),
    );
    expect(h.doc().parts[always]).toBeDefined();
    expect(h.doc().parts[a]).toBeUndefined();
    expect(h.doc().parts[b]!.optionId).toBeNull();
    expect(h.doc().optionSets[set.id]).toBeUndefined();
    expect(Object.keys(h.doc().options)).toHaveLength(0);
    h.bus.undo();
    expect(h.doc().parts[a]).toBeDefined();
    expect(h.doc().parts[b]!.optionId).toBe(set.optionIds[1]);
  });
  it('assign puts a part in an option and null takes it out', () => {
    const h = setup();
    const { set, options } = mkSet(h);
    unwrapOk(run(h, { type: 'option.createSet', payload: { set, options } }));
    const p = addPart(h, null);
    unwrapOk(
      run(h, {
        type: 'option.assign',
        payload: { target: { kind: 'part', id: p }, optionId: set.optionIds[0]! },
      }),
    );
    expect(h.doc().parts[p]!.optionId).toBe(set.optionIds[0]);
    unwrapOk(
      run(h, {
        type: 'option.assign',
        payload: { target: { kind: 'part', id: p }, optionId: null },
      }),
    );
    expect(h.doc().parts[p]!.optionId).toBeNull();
  });
});

describe('underlays', () => {
  const underlay = (h: Harness) => ({
    id: h.ids(),
    kind: 'dxf' as const,
    assetPath: 'assets/abc.dxf',
    transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
    scale: 1,
    opacity: 0.6,
    locked: false,
  });
  it('adds and removes an underlay; undo restores it', () => {
    const h = setup();
    const u = underlay(h);
    unwrapOk(run(h, { type: 'underlay.add', payload: { underlay: u } }));
    expect(h.doc().site.underlays).toEqual([u]);
    unwrapOk(run(h, { type: 'underlay.remove', payload: { id: u.id } }));
    expect(h.doc().site.underlays).toEqual([]);
    h.bus.undo();
    expect(h.doc().site.underlays).toHaveLength(1);
  });
  it('refuses the same id twice, an unknown id, and an asset path outside assets/', () => {
    const h = setup();
    const u = underlay(h);
    unwrapOk(run(h, { type: 'underlay.add', payload: { underlay: u } }));
    fails(h, { type: 'underlay.add', payload: { underlay: u } }, 'ALREADY_EXISTS');
    fails(h, { type: 'underlay.remove', payload: { id: h.ids() } }, 'NOT_FOUND');
    fails(
      h,
      { type: 'underlay.add', payload: { underlay: { ...underlay(h), assetPath: '../x.dxf' } } },
      'INVALID_PAYLOAD',
    );
  });
});

describe('underlay.update', () => {
  it('recalibrates and fades an underlay, and undo restores it', () => {
    const h = setup();
    const u = {
      id: h.ids(),
      kind: 'image' as const,
      assetPath: 'assets/x.png',
      transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      scale: 1,
      opacity: 0.6,
      locked: false,
    };
    unwrapOk(run(h, { type: 'underlay.add', payload: { underlay: u } }));
    unwrapOk(run(h, { type: 'underlay.update', payload: { id: u.id, scale: 2.5, opacity: 0.3 } }));
    expect(h.doc().site.underlays[0]).toMatchObject({ scale: 2.5, opacity: 0.3 });
    h.bus.undo();
    expect(h.doc().site.underlays[0]).toMatchObject({ scale: 1, opacity: 0.6 });
    expect(run(h, { type: 'underlay.update', payload: { id: 'nope', scale: 2 } }).ok).toBe(false);
  });
});

describe('grouping assemblies', () => {
  it('groups assemblies with parts, sets groupId on each, and ungroup and delete tidy up', () => {
    const h = setup();
    const phase = h.doc().settings.currentPhaseId;
    const make = (id: string) =>
      unwrapOk(
        run(h, {
          type: 'assembly.create',
          payload: {
            assembly: {
              id,
              type: 'deck',
              typeVersion: 1,
              phaseCreatedId: phase,
              host: { kind: 'site' },
              placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
              params: {},
              relations: [],
              overrides: {},
            },
          },
        }),
      );
    const a = h.ids();
    const b = h.ids();
    make(a);
    make(b);
    const g = h.ids();
    unwrapOk(
      run(h, {
        type: 'group.create',
        payload: { group: { id: g, name: 'Yard', phaseCreatedId: phase, memberIds: [a, b] } },
      }),
    );
    expect(h.doc().assemblies[a]!.groupId).toBe(g);
    // an assembly can only be in one group
    fails(
      h,
      {
        type: 'group.create',
        payload: {
          group: { id: h.ids(), name: 'Again', phaseCreatedId: phase, memberIds: [a] },
        },
      },
      'INVALID_STATE',
    );
    h.bus.undo();
    h.bus.redo();
    unwrapOk(run(h, { type: 'assembly.delete', payload: { id: b } }));
    expect(h.doc().groups[g]!.memberIds).toEqual([a]);
    unwrapOk(run(h, { type: 'group.ungroup', payload: { id: g } }));
    expect(h.doc().assemblies[a]!.groupId).toBeUndefined();
  });
});

describe('project catalog items', () => {
  const item = {
    id: 'custom.my-bed',
    name: 'My bed',
    category: 'furniture' as const,
    kind: 'unit' as const,
    unit: { shape: 'box' as const, size: { x: 1600, y: 2100, z: 500 } },
    variants: [{ id: 'each', label: 'each', purchaseUnit: 'each' as const }],
  };
  it('adds an item marked as the project’s own, refuses a duplicate, and removes it', () => {
    const h = setup();
    unwrapOk(run(h, { type: 'catalog.addItem', payload: { item } }));
    expect(h.doc().catalog.items.find((i) => i.id === 'custom.my-bed')?.source).toBe('project');
    fails(h, { type: 'catalog.addItem', payload: { item } }, 'COMMAND_FAILED');
    unwrapOk(run(h, { type: 'catalog.removeItem', payload: { catalogItemId: 'custom.my-bed' } }));
    expect(h.doc().catalog.items).toHaveLength(0);
    h.bus.undo();
    expect(h.doc().catalog.items).toHaveLength(1);
  });
});
