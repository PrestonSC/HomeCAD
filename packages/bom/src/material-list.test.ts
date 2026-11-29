import { resolverForProject } from '@homecad/catalog';
import { describe, expect, it } from 'vitest';
import { assemblyShortNames, partLabels } from './labels';
import { buildMaterialList, extraPieces, wasteFor } from './material-list';
import { ALL_NEW_WORK } from './scope';
import { board, project, rect } from './test-fixtures';

const NOW = '2026-11-29T12:00:00Z';
const build = (
  p: ReturnType<typeof project>,
  extra: Parameters<typeof buildMaterialList>[4] = { now: NOW },
  scope = ALL_NEW_WORK,
) => buildMaterialList(p.doc(), p.resolved(), p.resolver, scope, extra);
const line = (b: ReturnType<typeof build>, key: string) =>
  b.list.lines.find((l) => l.lineKey === key);
const IN = 25.4;

describe('units and packs', () => {
  it('340 bricks + 5% waste: the loose bricks are cheaper than a pallet', () => {
    const p = project();
    for (let i = 0; i < 340; i++) p.add('masonry.brick.modular', { kind: 'unit' });
    const l = line(build(p), 'masonry.brick.modular|each')!;
    expect(l.quantity).toBe(357); // ceil(340 × 1.05)
    expect(l.netQuantity).toBe(340);
    expect(l.waste).toBe(0.05);
    expect(l.unitPrice).toBe(0.78);
    expect(l.extPrice).toBe(278.46);
  });
  it('450 bricks: a pallet of 500 is cheaper than 473 loose ones', () => {
    const p = project();
    for (let i = 0; i < 450; i++) p.add('masonry.brick.modular', { kind: 'unit' });
    const b = build(p);
    expect(b.list.lines.map((l) => l.lineKey)).toEqual(['masonry.brick.modular|pallet-500']);
    const l = b.list.lines[0]!;
    expect(l.quantity).toBe(1);
    expect(l.netQuantity).toBeCloseTo(0.9);
    expect(l.extPrice).toBe(360);
  });
  it('pinning a variant overrides the choice', () => {
    const p = project();
    for (let i = 0; i < 450; i++) p.add('masonry.brick.modular', { kind: 'unit' });
    const b = build(p, { now: NOW, pinnedVariants: { 'masonry.brick.modular': 'each' } });
    expect(b.list.lines[0]!.variantId).toBe('each');
    expect(b.list.lines[0]!.quantity).toBe(473);
  });
  it('a waste override on the line wins', () => {
    const p = project();
    for (let i = 0; i < 100; i++) p.add('masonry.brick.modular', { kind: 'unit' });
    expect(
      build(p, { now: NOW, wasteOverrides: { 'masonry.brick.modular|each': 0.2 } }).list.lines[0]!
        .quantity,
    ).toBe(120);
    expect(
      build(p, { now: NOW, wasteOverrides: { 'masonry.brick.modular': 0 } }).list.lines[0]!
        .quantity,
    ).toBe(100);
  });
  it('waste order: override, then the item, then the project default for the category, else none', () => {
    const p = project();
    const item = p.resolver.get('masonry.brick.modular')!;
    expect(wasteFor(p.doc(), item, 'x|y', undefined)).toBe(
      p.doc().settings.wasteFactors['masonry'] ?? 0,
    );
    expect(wasteFor(p.doc(), { ...item, wasteFactor: 0.2 }, 'x|y', undefined)).toBe(0.2);
    expect(wasteFor(p.doc(), item, 'x|y', { 'x|y': 0.5 })).toBe(0.5);
    expect(wasteFor(p.doc(), item, 'x|y', { 'x|y': -1 })).toBe(0);
  });
  it('placed fasteners and fastening rules add up on one line', () => {
    const p = project();
    const screw = p.item(
      ((i: { category: string; kind: string }) =>
        i.category === 'fastener' && i.kind === 'unit') as never,
    ).id;
    p.add(screw, { kind: 'unit' });
    p.add(
      p.item(
        ((i: { kind: string; nominal?: string }) =>
          i.kind === 'linear' && i.nominal === '2x4') as never,
      ).id,
      board(1000),
      { fastening: { rules: [{ catalogItemId: screw, pattern: 'perJoint', value: 2 }] } },
    );
    const l = build(p).list.lines.find((x) => x.catalogItemId === screw)!;
    expect(l.netQuantity).toBeGreaterThan(0);
    expect(l.quantity).toBe(Math.ceil(Math.ceil(5) * 1.1)); // 1 placed + 2 per joint × 2 joints = 5, +10% waste → 6
    expect(l.quantity).toBe(6);
  });
});

describe('boards', () => {
  const stud = (p: ReturnType<typeof project>) =>
    p.item(
      ((i: { kind: string; nominal?: string }) =>
        i.kind === 'linear' && i.nominal === '2x4') as never,
    ).id;
  it('cuts are planned onto stock and the pieces bought, with waste', () => {
    const p = project();
    const id = stud(p);
    for (let i = 0; i < 10; i++) p.add(id, board(2300)); // 10 cuts of 2300 mm: one per stud-length piece
    const b = build(p);
    expect(b.cuts).toHaveLength(1);
    const plan = b.cuts[0]!.plan;
    expect(plan.stock).toHaveLength(10);
    expect(plan.unplaceable).toEqual([]);
    const total = b.list.lines
      .filter((l) => l.catalogItemId === id)
      .reduce((s, l) => s + l.netQuantity, 0);
    expect(total).toBe(10);
    const bought = b.list.lines
      .filter((l) => l.catalogItemId === id)
      .reduce((s, l) => s + l.quantity, 0);
    expect(bought).toBe(10); // the offcuts (10 × 138 mm) already cover the 5% allowance (1150 mm)
  });
  it('buys an extra piece when the offcuts do not cover the allowance', () => {
    const p = project();
    const id = stud(p);
    for (let i = 0; i < 10; i++) p.add(id, board(2430)); // 8 mm spare per stud: 80 mm against 1215 mm wanted
    const b = build(p);
    const bought = b.list.lines
      .filter((l) => l.catalogItemId === id)
      .reduce((s, l) => s + l.quantity, 0);
    expect(bought).toBe(11);
  });
  it('short cuts share a piece: kerf counted', () => {
    const p = project();
    const id = stud(p);
    for (let i = 0; i < 6; i++) p.add(id, board(400));
    const b = build(p);
    expect(b.cuts[0]!.plan.stock).toHaveLength(1);
    expect(
      b.list.lines.filter((l) => l.catalogItemId === id).reduce((s, l) => s + l.netQuantity, 0),
    ).toBe(1);
  });
  it('labels each cut with its assembly and number', () => {
    const p = project();
    const id = stud(p);
    p.add(id, board(1000));
    const b = build(p);
    expect(b.cuts[0]!.plan.stock[0]!.cuts[0]!.label).toBe('P-01');
  });
  it('a board longer than any stock is reported and left out', () => {
    const p = project();
    p.add(stud(p), board(9000));
    const b = build(p);
    expect(b.list.warnings.map((w) => w.code)).toContain('BOM_PART_EXCEEDS_STOCK');
    expect(b.list.lines.filter((l) => l.catalogItemId === stud(p))).toEqual([]);
  });
  it('"use one length" buys a single stock length', () => {
    const p = project();
    const id = stud(p);
    for (const l of [800, 1500, 2200, 600, 1900]) p.add(id, board(l));
    const mixed = build(p).list.lines.filter((l) => l.catalogItemId === id);
    const one = build(
      p,
      { now: NOW },
      { ...ALL_NEW_WORK, optimizer: { ...ALL_NEW_WORK.optimizer, allowMixedLengths: false } },
    ).list.lines.filter((l) => l.catalogItemId === id);
    expect(new Set(one.map((l) => l.variantId)).size).toBe(1);
    expect(mixed.length).toBeGreaterThanOrEqual(1);
  });
});

describe('sheets', () => {
  const osb = (p: ReturnType<typeof project>) =>
    p.item(
      ((i: { kind: string; name: string }) => i.kind === 'sheet' && /osb/i.test(i.name)) as never,
    );
  it('whole sheets are counted, with waste', () => {
    const p = project();
    const item = osb(p);
    for (let i = 0; i < 8; i++) p.add(item.id, rect(item.sheet!.width, item.sheet!.length));
    const l = build(p).list.lines.find((x) => x.catalogItemId === item.id)!;
    expect(l.netQuantity).toBe(8);
    expect(l.quantity).toBe(9); // ceil(8 × 1.05)
  });
  it('pieces are nested: four quarters make one sheet', () => {
    const p = project();
    const item = osb(p);
    for (let i = 0; i < 4; i++)
      p.add(item.id, rect(item.sheet!.width / 2 - 2, item.sheet!.length / 2 - 2));
    const b = build(p);
    expect(b.sheets[0]!.plan.sheets).toHaveLength(1);
    expect(b.list.lines.find((x) => x.catalogItemId === item.id)!.netQuantity).toBe(1);
  });
});

describe('bulk and coverage', () => {
  it('bulk volume becomes bags or yards by cost, with waste', () => {
    const p = project();
    const base = p.resolver.get('aggregate.base.paver')!;
    // 2 cubic yards of base
    p.add(base.id, { kind: 'bulk', volume: { mode: 'explicit', mm3: 2 * 764554857.984 } });
    const l = build(p).list.lines.find((x) => x.catalogItemId === base.id)!;
    expect(l.variantId).toBe('cuyd');
    expect(l.quantity).toBe(3); // 2 yd + 10% = 2.2 → 3 whole yards
    expect(l.netQuantity).toBeCloseTo(2);
    expect(l.extPrice).toBe(144);
  });
  it('coverage becomes rolls', () => {
    const p = project();
    const grid = p.resolver.get('aggregate.geogrid.retaining')!;
    p.add(grid.id, { kind: 'coverage', area: 3 * 18580608 });
    const l = build(p).list.lines.find((x) => x.catalogItemId === grid.id)!;
    expect(l.quantity).toBe(4); // 3 rolls + 10% = 3.3 → 4 (landscape/aggregate default waste)
  });
  it('an item whose variants do not say how much one unit covers is flagged', () => {
    const p = project();
    const grid = p.resolver.get('aggregate.geogrid.retaining')!;
    const noYield = {
      ...grid,
      variants: grid.variants.map(({ yield: _y, ...v }) => v),
    } as typeof grid;
    const fake = {
      get: (id: string) => (id === grid.id ? noYield : p.resolver.get(id)),
      price: p.resolver.price.bind(p.resolver),
    } as never;
    p.add(grid.id, { kind: 'coverage', area: 1000 });
    const b = buildMaterialList(p.doc(), p.resolved(), fake, ALL_NEW_WORK, { now: NOW });
    expect(b.list.warnings.map((w) => w.code)).toContain('BOM_NO_YIELD');
  });
});

describe('prices and totals', () => {
  it('sums the priced lines, subtotals by category, tax when set', () => {
    const p = project();
    for (let i = 0; i < 100; i++) p.add('masonry.brick.modular', { kind: 'unit' });
    const b = build(p);
    const ext = b.list.lines[0]!.extPrice!;
    expect(b.list.total).toBe(ext);
    expect(b.list.subtotals).toEqual({ masonry: ext });
    expect(b.list.tax).toBeUndefined();
    p.run({ type: 'settings.update', payload: { patch: { taxRate: 0.1 } } });
    const t = build(p).list;
    expect(t.tax).toBeCloseTo(ext * 0.1, 2);
    expect(t.totalWithTax).toBeCloseTo(ext * 1.1, 2);
  });
  it('a project price replaces the catalog price', () => {
    const p = project();
    p.add('masonry.brick.modular', { kind: 'unit' });
    p.run({
      type: 'catalog.setPrice',
      payload: {
        catalogItemId: 'masonry.brick.modular',
        variantId: 'each',
        price: { amount: 2, currency: 'USD' },
      },
    });
    // the app builds its resolver from the project, so the project's prices apply
    const l = buildMaterialList(p.doc(), p.resolved(), resolverForProject(p.doc()), ALL_NEW_WORK, {
      now: NOW,
    }).list.lines[0]!;
    expect(l.unitPrice).toBe(2);
  });
  it('lines without a price are counted, flagged and left out of the total', () => {
    const p = project();
    const item = p.resolver.get('masonry.brick.modular')!;
    const unpriced = {
      ...item,
      variants: item.variants.map(({ price: _p, ...v }) => v),
    } as typeof item;
    const fake = {
      get: (id: string) => (id === item.id ? unpriced : p.resolver.get(id)),
      price: () => undefined,
    } as never;
    p.add(item.id, { kind: 'unit' });
    const b = buildMaterialList(p.doc(), p.resolved(), fake, ALL_NEW_WORK, { now: NOW });
    expect(b.list).toMatchObject({ total: 0, unpricedLines: 1 });
    expect(b.list.warnings.map((w) => w.code)).toContain('BOM_UNPRICED');
    expect(b.list.lines[0]!.extPrice).toBeUndefined();
  });
  it('groups subtotals by assembly in proportion to use', () => {
    const p = project();
    const flat = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
    const [a1, a2] = [p.ids(), p.ids()];
    for (const [id, name] of [
      [a1, 'North'],
      [a2, 'South'],
    ] as const)
      p.run({
        type: 'assembly.create',
        payload: {
          assembly: {
            id,
            name,
            phaseCreatedId: p.phases().new,
            type: 'wall',
            typeVersion: 1,
            host: { kind: 'site' },
            placement: flat,
            params: {},
            relations: [],
            overrides: {},
          },
        },
      });
    for (let i = 0; i < 30; i++)
      p.add('masonry.brick.modular', { kind: 'unit' }, { ownerAssemblyId: a1 });
    for (let i = 0; i < 10; i++)
      p.add('masonry.brick.modular', { kind: 'unit' }, { ownerAssemblyId: a2 });
    const b = build(p, { now: NOW }, { ...ALL_NEW_WORK, groupBy: 'assembly' });
    expect(b.list.subtotals['North']! / b.list.subtotals['South']!).toBeCloseTo(3, 1);
    expect(b.list.lines[0]!.usage).toEqual(
      [
        { assemblyId: a1, assemblyName: 'North', count: 30 },
        { assemblyId: a2, assemblyName: 'South', count: 10 },
      ].sort((x, y) => x.assemblyId.localeCompare(y.assemblyId)),
    );
  });
  it('stamps the project, scope and time, and is deterministic', () => {
    const p = project();
    p.add('masonry.brick.modular', { kind: 'unit' });
    const a = build(p);
    expect(a.list).toMatchObject({
      scopeId: 'all',
      generatedAt: NOW,
      projectName: 'T',
      currency: 'USD',
    });
    expect(JSON.stringify(build(p))).toBe(JSON.stringify(a));
    expect(a.list.lines[0]!.lineKey).toBe('masonry.brick.modular|each');
    expect(a.list.lines[0]!.partIds).toHaveLength(1);
  });
  it('line keys stay the same when other things change', () => {
    const p = project();
    p.add('masonry.brick.modular', { kind: 'unit' });
    const before = build(p).list.lines[0]!.lineKey;
    p.add('masonry.brick.modular', { kind: 'unit' });
    p.add('lumber.spf.2x4', board(1000));
    expect(
      build(p).list.lines.find((l) => l.catalogItemId === 'masonry.brick.modular')!.lineKey,
    ).toBe(before);
  });
  it('an empty project gives an empty list', () => {
    const b = build(project());
    expect(b.list).toMatchObject({ lines: [], total: 0, subtotals: {}, unpricedLines: 0 });
    expect(b.cuts).toEqual([]);
  });
  it('lists the demolition apart from the purchase', () => {
    const p = project();
    p.add(
      'masonry.brick.modular',
      { kind: 'unit' },
      { phaseCreatedId: p.phases().existing, phaseDemolishedId: p.phases().new },
    );
    p.add(
      'masonry.brick.modular',
      { kind: 'unit' },
      { phaseCreatedId: p.phases().existing, phaseDemolishedId: p.phases().new },
    );
    const b = build(p);
    expect(b.list.lines).toEqual([]);
    expect(b.demolition).toEqual([
      { catalogItemId: 'masonry.brick.modular', name: 'Modular clay brick (red)', count: 2 },
    ]);
  });
});

describe('labels', () => {
  it('short names number each type of assembly in id order', () => {
    const doc = {
      assemblies: {
        B: { id: 'B', type: 'wall' },
        A: { id: 'A', type: 'wall' },
        D: { id: 'D', type: 'deck' },
      },
    } as never;
    const m = assemblyShortNames(doc);
    expect([m.get('A'), m.get('B'), m.get('D')]).toEqual(['W1', 'W2', 'D1']);
  });
  it('parts are numbered within their assembly, loose parts as P', () => {
    const doc = { assemblies: { A: { id: 'A', type: 'wall' } } } as never;
    const m = partLabels(doc, [
      { id: 'p2', assemblyId: 'A' },
      { id: 'p1', assemblyId: 'A' },
      { id: 'x' },
    ] as never);
    expect([m.get('p1'), m.get('p2'), m.get('x')]).toEqual(['W1-01', 'W1-02', 'P-01']);
  });
});

describe('inches', () => {
  it('sanity: 96 inches is a stud length bucket', () => expect(96 * IN).toBeCloseTo(2438.4));
});

describe('waste is covered by what is left over first', () => {
  it('extraPieces buys only what the offcuts do not cover', () => {
    expect(extraPieces(900, 1000, 1, 0.05)).toBe(0);
    expect(extraPieces(990, 1000, 1, 0.05)).toBe(1);
    expect(extraPieces(1000, 1000, 8, 0.05)).toBe(1);
    expect(extraPieces(0, 0, 0, 0.5)).toBe(0);
    expect(extraPieces(500, 1000, 1, 0)).toBe(0);
  });
});
