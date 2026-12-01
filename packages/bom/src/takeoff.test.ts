import { describe, expect, it } from 'vitest';
import { ALL_NEW_WORK, selectParts } from './scope';
import { board, project, rect } from './test-fixtures';
import { computeTakeoff, fastenerCount, isFullSheet, jointsOf } from './takeoff';

const two4 = (i: { kind: string; nominal?: string }) => i.kind === 'linear' && i.nominal === '2x4';

describe('takeoff by kind', () => {
  it('linear: every board is a cut, longest first, ties by id', () => {
    const p = project();
    const stud = p.item(two4 as never).id;
    p.add(stud, board(2000));
    p.add(stud, board(2400));
    p.add(stud, board(2000));
    const t = computeTakeoff(p.resolved(), p.resolver);
    expect(t.linear).toHaveLength(1);
    expect(t.linear[0]!.itemId).toBe(stud);
    expect(t.linear[0]!.cuts.map((c) => c.length)).toEqual([2400, 2000, 2000]);
    expect(t.linear[0]!.cuts[1]!.partId < t.linear[0]!.cuts[2]!.partId).toBe(true);
  });

  it('sheets: each piece with its rectangle, and whether it can turn', () => {
    const p = project();
    const grained = p.item(
      ((i: { kind: string; tags?: string[]; sheet?: { grain: string } }) =>
        i.kind === 'sheet' && i.sheet?.grain === 'length' && !i.tags?.includes('display')) as never,
    );
    const plain = p.item(
      ((i: { kind: string; tags?: string[]; sheet?: { grain: string } }) =>
        i.kind === 'sheet' && i.sheet?.grain === 'none' && !i.tags?.includes('display')) as never,
    );
    p.add(grained.id, rect(600, 1200));
    if (plain) p.add(plain.id, rect(300, 400));
    const t = computeTakeoff(p.resolved(), p.resolver);
    const g = t.sheets.find((s) => s.itemId === grained.id)!;
    expect(g.pieces[0]).toMatchObject({ width: 600, height: 1200, canRotate: false });
    if (plain) expect(t.sheets.find((s) => s.itemId === plain.id)!.pieces[0]!.canRotate).toBe(true);
  });

  it('units and cut units are counted one each, with where they are used', () => {
    const p = project();
    const brick = 'masonry.brick.modular';
    const asm = p.ids();
    p.run({
      type: 'assembly.create',
      payload: {
        assembly: {
          id: asm,
          phaseCreatedId: p.phases().new,
          type: 'wall',
          typeVersion: 1,
          host: { kind: 'site' },
          placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
          params: {},
          relations: [],
          overrides: {},
        },
      },
    });
    p.add(brick, { kind: 'unit' }, { ownerAssemblyId: asm });
    p.add(brick, { kind: 'unit' }, { ownerAssemblyId: asm });
    p.add(brick, { kind: 'unit' });
    p.add(brick, {
      kind: 'cutUnit',
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 0, y: 50 },
        ],
      },
    });
    const t = computeTakeoff(p.resolved(), p.resolver);
    expect(t.units).toHaveLength(1);
    expect(t.units[0]!.count).toBe(4);
    expect(t.units[0]!.usage).toEqual(
      [{ count: 1 + 1 }, { assemblyId: asm, count: 2 }].sort((a, b) =>
        (a.assemblyId ?? '').localeCompare(b.assemblyId ?? ''),
      ),
    );
  });

  it('bulk sums volumes and coverage sums areas times coats', () => {
    const p = project();
    const concrete = p.item(((i: { kind: string }) => i.kind === 'bulk') as never);
    const paint = p.item(((i: { kind: string }) => i.kind === 'coverage') as never);
    p.add(concrete.id, { kind: 'bulk', volume: { mode: 'explicit', mm3: 2e9 } });
    p.add(concrete.id, { kind: 'bulk', volume: { mode: 'explicit', mm3: 1e9 } });
    p.add(paint.id, { kind: 'coverage', area: 10e6 });
    const t = computeTakeoff(p.resolved(), p.resolver);
    expect(t.bulk[0]).toMatchObject({ itemId: concrete.id, quantity: 3e9 });
    expect(t.coverage[0]!.quantity).toBe(10e6 * (paint.coverage?.coatsDefault ?? 1));
  });

  it('a bulk volume taken from a solid is flagged, not guessed', () => {
    const p = project();
    const concrete = p.item(((i: { kind: string }) => i.kind === 'bulk') as never);
    p.add(concrete.id, { kind: 'bulk', volume: { mode: 'solid', solidRef: 'X' } });
    const t = computeTakeoff(p.resolved(), p.resolver);
    expect(t.bulk).toHaveLength(0);
    expect(t.warnings.map((w) => w.code)).toEqual(['BOM_BULK_SOLID']);
  });

  it('an item that is not in the catalog is reported, and the rest is still counted', () => {
    const p = project();
    p.add('nowhere.nothing', { kind: 'unit' });
    p.add('masonry.brick.modular', { kind: 'unit' });
    const t = computeTakeoff([...p.resolved()], { get: (id) => p.resolver.get(id) });
    expect(t.units[0]!.count).toBe(1);
  });

  it('an empty project has an empty takeoff', () => {
    const p = project();
    expect(computeTakeoff([], p.resolver)).toEqual({
      linear: [],
      sheets: [],
      units: [],
      fasteners: [],
      bulk: [],
      coverage: [],
      warnings: [],
    });
  });

  it('is deterministic: the order of the parts does not matter', () => {
    const p = project();
    const stud = p.item(two4 as never).id;
    for (const l of [1000, 2000, 1500]) p.add(stud, board(l));
    p.add('masonry.brick.modular', { kind: 'unit' });
    const a = computeTakeoff(p.resolved(), p.resolver);
    const b = computeTakeoff([...p.resolved()].reverse(), p.resolver);
    expect(b).toEqual(a);
  });
});

describe('fastening rules', () => {
  const screw = (p: ReturnType<typeof project>) =>
    p.item(
      ((i: { category: string; kind: string }) =>
        i.category === 'fastener' && i.kind === 'unit') as never,
    ).id;

  it('per joint: a board has two ends, a sheet four corners', () => {
    const p = project();
    const s = screw(p);
    const sheet = p.item(((i: { kind: string }) => i.kind === 'sheet') as never).id;
    p.add(p.item(two4 as never).id, board(2000), {
      fastening: { rules: [{ catalogItemId: s, pattern: 'perJoint', value: 2 }] },
    });
    p.add(sheet, rect(1000, 1000), {
      fastening: { rules: [{ catalogItemId: s, pattern: 'perJoint', value: 1 }] },
    });
    expect(computeTakeoff(p.resolved(), p.resolver).fasteners[0]).toMatchObject({
      itemId: s,
      count: 4 + 4,
    });
  });
  it('per inch: along a board, round a sheet', () => {
    const p = project();
    const s = screw(p);
    p.add(p.item(two4 as never).id, board(25.4 * 48), {
      fastening: { rules: [{ catalogItemId: s, pattern: 'perInch', value: 0.5 }] },
    });
    expect(computeTakeoff(p.resolved(), p.resolver).fasteners[0]!.count).toBeCloseTo(24);
    const q = project();
    const sheet = q.item(((i: { kind: string }) => i.kind === 'sheet') as never).id;
    q.add(sheet, rect(25.4 * 10, 25.4 * 20), {
      fastening: { rules: [{ catalogItemId: screw(q), pattern: 'perInch', value: 1 }] },
    });
    expect(computeTakeoff(q.resolved(), q.resolver).fasteners[0]!.count).toBeCloseTo(60);
  });
  it('per square foot and a fixed count', () => {
    const p = project();
    const s = screw(p);
    const sheet = p.item(((i: { kind: string }) => i.kind === 'sheet') as never).id;
    p.add(sheet, rect(1219.2, 2438.4), {
      fastening: {
        rules: [
          { catalogItemId: s, pattern: 'perSqFt', value: 1.5 },
          { catalogItemId: s, pattern: 'count', value: 10 },
        ],
      },
    });
    expect(computeTakeoff(p.resolved(), p.resolver).fasteners[0]!.count).toBeCloseTo(
      32 * 1.5 + 10,
      6,
    );
  });
  it('rules from many parts add up per fastener, and the placed fasteners are counted as units', () => {
    const p = project();
    const s = screw(p);
    for (let i = 0; i < 3; i++)
      p.add(p.item(two4 as never).id, board(1000), {
        fastening: { rules: [{ catalogItemId: s, pattern: 'perJoint', value: 2 }] },
      });
    p.add(s, { kind: 'unit' });
    const t = computeTakeoff(p.resolved(), p.resolver);
    expect(t.fasteners[0]!.count).toBe(12);
    expect(t.units.find((u) => u.itemId === s)!.count).toBe(1);
  });
  it('an unknown fastener is a warning', () => {
    const p = project();
    p.add(p.item(two4 as never).id, board(1000), {
      fastening: { rules: [{ catalogItemId: 'no.such', pattern: 'count', value: 1 }] },
    });
    const t = computeTakeoff(p.resolved(), p.resolver);
    expect(t.fasteners).toHaveLength(0);
    expect(t.warnings).toHaveLength(1);
  });
  it('helpers', () => {
    expect(jointsOf({ dims: { kind: 'unit' } } as never)).toBe(1);
    expect(
      fastenerCount(
        {
          dims: { kind: 'unit' },
          localBounds: { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } },
        } as never,
        { pattern: 'count', value: 3 },
      ),
    ).toBe(3);
  });
});

describe('full sheets', () => {
  it('matches a whole sheet either way round, within a millimetre', () => {
    const sheet = { width: 1219.2, length: 2438.4 };
    expect(isFullSheet({ width: 1219.2, height: 2438.4 }, sheet)).toBe(true);
    expect(isFullSheet({ width: 2438, height: 1219.5 }, sheet)).toBe(true);
    expect(isFullSheet({ width: 1219, height: 2000 }, sheet)).toBe(false);
  });
});

describe('scope', () => {
  const setup = () => {
    const p = project();
    const stud = p.item(two4 as never).id;
    const std = p.add(stud, board(1000));
    const existingStud = p.add(stud, board(1000), { phaseCreatedId: p.phases().existing });
    const demolished = p.add(stud, board(1000), {
      phaseCreatedId: p.phases().existing,
      phaseDemolishedId: p.phases().new,
    });
    const neverStands = p.add(stud, board(1000), { phaseDemolishedId: p.phases().new });
    return { p, std, existingStud, demolished, neverStands };
  };
  const ids = (ps: Array<{ id: string }>) => ps.map((x) => x.id).sort();

  it('new work is bought, existing is not, existing that is removed is hauled away, new-then-removed is neither', () => {
    const { p, std, demolished } = setup();
    const r = selectParts(p.doc(), p.resolved(), ALL_NEW_WORK);
    expect(ids(r.purchase)).toEqual([std]);
    expect(ids(r.demolition)).toEqual([demolished]);
  });
  it('phaseFilter "all" also buys what exists', () => {
    const { p, std, existingStud } = setup();
    const r = selectParts(p.doc(), p.resolved(), { ...ALL_NEW_WORK, phaseFilter: 'all' });
    expect(ids(r.purchase)).toEqual(ids([{ id: std }, { id: existingStud }]));
  });
  it('scope by selection, assemblies, phase', () => {
    const { p, std } = setup();
    expect(
      ids(
        selectParts(p.doc(), p.resolved(), {
          ...ALL_NEW_WORK,
          include: { kind: 'selection', partIds: [std] },
        }).purchase,
      ),
    ).toEqual([std]);
    expect(
      selectParts(p.doc(), p.resolved(), {
        ...ALL_NEW_WORK,
        include: { kind: 'selection', partIds: ['x'] },
      }).purchase,
    ).toEqual([]);
    expect(
      selectParts(p.doc(), p.resolved(), {
        ...ALL_NEW_WORK,
        include: { kind: 'assemblies', ids: ['nope'] },
      }).purchase,
    ).toEqual([]);
    expect(
      selectParts(p.doc(), p.resolved(), {
        ...ALL_NEW_WORK,
        include: { kind: 'phase', phaseId: p.phases().new },
      }).purchase,
    ).toHaveLength(1);
  });
  it('scope by level and structure, through the assembly a part belongs to', () => {
    const p = project();
    const phase = p.phases().new;
    const structure = p.ids();
    const level = p.ids();
    const flat = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
    p.run({
      type: 'structure.create',
      payload: {
        structure: {
          id: structure,
          kind: 'house',
          phaseCreatedId: phase,
          transform: flat,
          levelIds: [],
        },
      },
    });
    p.run({
      type: 'level.create',
      payload: {
        level: {
          id: level,
          structureId: structure,
          phaseCreatedId: phase,
          elevation: 0,
          height: 2400,
        },
      },
    });
    const asm = p.ids();
    p.run({
      type: 'assembly.create',
      payload: {
        assembly: {
          id: asm,
          phaseCreatedId: phase,
          type: 'wall',
          typeVersion: 1,
          host: { kind: 'level', levelId: level },
          placement: flat,
          params: {},
          relations: [],
          overrides: {},
        },
      },
    });
    const inLevel = p.add('masonry.brick.modular', { kind: 'unit' }, { ownerAssemblyId: asm });
    const placed = p.add(
      'masonry.brick.modular',
      { kind: 'unit' },
      { hostRef: { kind: 'level', levelId: level } },
    );
    p.add('masonry.brick.modular', { kind: 'unit' }); // on the site
    const byLevel = selectParts(p.doc(), p.resolved(), {
      ...ALL_NEW_WORK,
      include: { kind: 'level', levelId: level },
    });
    expect(ids(byLevel.purchase)).toEqual(ids([{ id: inLevel }, { id: placed }]));
    const byStructure = selectParts(p.doc(), p.resolved(), {
      ...ALL_NEW_WORK,
      include: { kind: 'structure', structureId: structure },
    });
    expect(ids(byStructure.purchase)).toEqual(ids(byLevel.purchase));
    expect(
      selectParts(p.doc(), p.resolved(), {
        ...ALL_NEW_WORK,
        include: { kind: 'level', levelId: 'other' },
      }).purchase,
    ).toEqual([]);
  });
  it('design options: only the chosen option is bought, and an option scope is just that option', () => {
    const p = project();
    const phase = p.phases().new;
    const set = p.ids();
    const [a, b] = [p.ids(), p.ids()];
    // build the option set directly in the document: there is no command for it yet
    p.store.commit(
      {
        ...p.doc(),
        optionSets: { [set]: { id: set, name: 'Decking', optionIds: [a, b], primaryOptionId: a } },
        options: {
          [a]: { id: a, name: 'Wood', setId: set },
          [b]: { id: b, name: 'Composite', setId: set },
        },
      } as never,
      { cause: 'load', label: 'x', patches: [] },
      { undoLabels: [], redoLabels: [] },
    );
    void phase;
    const wood = p.add('masonry.brick.modular', { kind: 'unit' }, { optionId: a });
    const composite = p.add('masonry.brick.modular', { kind: 'unit' }, { optionId: b });
    const common = p.add('masonry.brick.modular', { kind: 'unit' });
    expect(ids(selectParts(p.doc(), p.resolved(), ALL_NEW_WORK).purchase)).toEqual(
      ids([{ id: wood }, { id: common }]),
    );
    expect(
      ids(
        selectParts(p.doc(), p.resolved(), { ...ALL_NEW_WORK, optionSelection: { [set]: b } })
          .purchase,
      ),
    ).toEqual(ids([{ id: composite }, { id: common }]));
    expect(
      ids(
        selectParts(p.doc(), p.resolved(), {
          ...ALL_NEW_WORK,
          include: { kind: 'option', optionId: b },
        }).purchase,
      ),
    ).toEqual([composite]);
  });
});

describe('component masters', () => {
  it('the hidden master copies of a component are not bought, only its instances', () => {
    const p = project();
    const brick = 'masonry.brick.modular';
    const a = p.add(brick, { kind: 'unit' });
    const defId = p.ids();
    const instId = p.ids();
    p.run({
      type: 'component.create',
      payload: {
        definitionId: defId,
        instanceId: instId,
        name: 'One brick',
        phaseCreatedId: p.phases().new,
        partIds: [a],
        definitionPartIds: [p.ids()],
        origin: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      },
    });
    p.run({
      type: 'component.insert',
      payload: {
        definitionId: defId,
        instanceId: p.ids(),
        partIds: [p.ids()],
        transform: { position: { x: 500, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
        phaseCreatedId: p.phases().new,
      },
    });
    expect(p.resolved()).toHaveLength(3); // the original, its master, and the new instance's brick
    const bought = selectParts(p.doc(), p.resolved(), ALL_NEW_WORK).purchase;
    expect(bought).toHaveLength(2);
    expect(computeTakeoff(bought, p.resolver).units[0]!.count).toBe(2);
  });
});

describe('sheets laid sideways', () => {
  it('a sheet whose grain runs along x is nested turned, so a whole sheet fits whole', async () => {
    const { project, rect } = await import('./test-fixtures');
    const p = project();
    const osb = p.item(((i: { id: string }) => i.id === 'sheet.osb.7_16') as never).id;
    const id = p.add(osb, { ...rect(2438.4, 1219.2), grainAngle: 0 } as never);
    const t = computeTakeoff(p.resolved(), p.resolver);
    const piece = t.sheets[0]!.pieces.find((x) => x.partId === id)!;
    expect([piece.width, piece.height]).toEqual([1219.2, 2438.4]);
    const plain = p.add(osb, rect(1219.2, 2438.4));
    expect(
      computeTakeoff(p.resolved(), p.resolver).sheets[0]!.pieces.find((x) => x.partId === plain)!
        .width,
    ).toBe(1219.2);
  });
});
