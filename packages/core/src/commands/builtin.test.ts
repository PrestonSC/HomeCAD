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
