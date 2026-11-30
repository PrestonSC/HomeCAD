import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import {
  TRANSFORM_IDENTITY,
  type Assembly,
  type Command,
  type ProjectDocument,
} from '@homecad/core';
import { arrangeViewports } from '@homecad/drawings';
import type { ResolvedPart } from '@homecad/geometry';
import { elevationViewFor, newSheet, planViewFor, sectionFor, type Side } from '../app/drawings';
import { finishAssembly, type FinishKind } from '../app/finishes';
import { AssemblyTool, type AssemblyKind } from './assembly-tool';
import { harness } from './test-env';

const FT = 304.8;
const IN = 25.4;
const ft = (n: number): number => n * FT;

/** Pictures and plans that come from files; the caller supplies them so this module stays free of file access. */
export interface StressAssets {
  readonly dxf: Uint8Array;
  readonly png: Uint8Array;
}

/**
 * A big, busy project that uses most of what HomeCAD can do, built by driving the same tools the app has (so every document
 * in it is one the app could have made): a lot with a surveyed hillside and setbacks, a two-storey house with a roof,
 * stairs, kitchen, finishes and drawing sheets, a deck with stairs and railings, a patio, a pool, masonry and retaining
 * walls, a fence with a gate, paths, a grading pad, 140+ trees and shrubs, existing buildings that are partly demolished,
 * design options, a component, groups, layers, price overrides, a saved material list, and two underlays.
 */
export function buildStressProject(assets: StressAssets): {
  doc: ProjectDocument;
  assets: Record<string, Uint8Array>;
} {
  const h = harness({ units: 'imperial' });
  const registry = createDefaultRegistry();
  const run = (c: Command): void => {
    const r = h.bus.dispatch(c);
    if (!r.ok) throw new Error(`${c.type}: ${r.error.message}`);
  };
  const doc = (): ProjectDocument => h.doc();
  const phases = (): { existing: string; fresh: string } => ({
    existing: doc().phases.find((p) => p.kind === 'existing')!.id,
    fresh: doc().phases.find((p) => p.kind === 'new')!.id,
  });
  const inPhase = (id: string): void =>
    run({ type: 'settings.update', payload: { patch: { currentPhaseId: id } } });
  const newest = (type: Assembly['type']): Assembly =>
    Object.values(doc().assemblies)
      .filter((a) => a.type === type)
      .at(-1)!;
  const rename = (a: Assembly, name: string): Assembly => {
    run({ type: 'assembly.update', payload: { id: a.id, patch: { name } } } as Command);
    return doc().assemblies[a.id]!;
  };

  /** Draws with the real tool: the clicks, then Enter if the tool wants it. */
  const draw = (
    kind: AssemblyKind,
    clicks: ReadonlyArray<readonly [number, number]>,
    options: { finish?: boolean; name?: string; params?: Record<string, unknown> } = {},
  ): Assembly => {
    const tool = new AssemblyTool(h.env(), kind);
    let step;
    for (const [x, y] of clicks) step = tool.click(h.point(x, y)) ?? step;
    if (!step?.commands?.length && options.finish !== false) step = tool.confirm();
    if (step?.error) throw new Error(`${kind}: ${step.error}`);
    h.run(step);
    const type = kind === 'door' || kind === 'window' ? 'opening' : kind;
    const made = newest(type as Assembly['type']);
    if (options.params)
      run({ type: 'assembly.updateParams', payload: { id: made.id, patch: options.params } });
    return options.name ? rename(made, options.name) : doc().assemblies[made.id]!;
  };
  const rect = (
    kind: AssemblyKind,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    name?: string,
  ) =>
    draw(
      kind,
      [
        [x0, y0],
        [x1, y1],
      ],
      name ? { name } : {},
    );

  /** A door or window on a wall, made the way the tool makes it. */
  const opening = (
    wall: Assembly,
    kind: 'door' | 'window',
    offset: number,
    width: number,
    name?: string,
  ): Assembly => {
    const def = registry.get('opening')!;
    const base = def.defaults({ settings: doc().settings, catalog: h.resolver }) as Record<
      string,
      unknown
    >;
    const id = h.env().ids();
    const door = kind === 'door';
    run({
      type: 'assembly.create',
      payload: {
        assembly: {
          id,
          type: 'opening',
          name: name ?? `${door ? 'Door' : 'Window'}`,
          typeVersion: def.version,
          phaseCreatedId: doc().settings.currentPhaseId,
          host: { kind: 'assembly', assemblyId: wall.id },
          placement: TRANSFORM_IDENTITY,
          params: {
            ...base,
            kind,
            offset,
            sillHeight: door ? 0 : 36 * IN,
            roughWidth: width,
            roughHeight: door ? 82 * IN : 48 * IN,
          },
          relations: [],
          overrides: {},
        } as Assembly,
      },
    });
    return doc().assemblies[id]!;
  };

  /** Anything the point/rect tools do not cover: defaults from the generator, then what is given. */
  const make = (
    type: Assembly['type'],
    name: string,
    params: Record<string, unknown>,
    extra: Partial<Assembly> = {},
  ): Assembly => {
    const def = registry.get(type)!;
    const base = def.defaults({ settings: doc().settings, catalog: h.resolver }) as Record<
      string,
      unknown
    >;
    const id = h.env().ids();
    run({
      type: 'assembly.create',
      payload: {
        assembly: {
          id,
          type,
          name,
          typeVersion: def.version,
          phaseCreatedId: doc().settings.currentPhaseId,
          host: { kind: 'site' },
          placement: TRANSFORM_IDENTITY,
          params: { ...base, ...params },
          relations: [],
          overrides: {},
          ...extra,
        } as Assembly,
      },
    });
    return doc().assemblies[id]!;
  };
  const at = (x: number, y: number, z = 0, yaw = 0) => ({
    position: { x, y, z },
    rotation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
  });

  // ─────────────────────────────── the project ───────────────────────────────
  run({ type: 'project.rename', payload: { name: 'Hillside lot: stress test' } } as Command);
  const { existing, fresh } = phases();

  // layers, to filter by
  const layers = ['Structure', 'Outdoor', 'Landscaping', 'Finishes'].map((name) => ({
    id: h.env().ids(),
    name,
  }));
  for (const layer of layers) run({ type: 'layer.create', payload: { layer } });

  // ── the lot: a survey, setbacks, a hillside, the sun ──
  const lot = [
    { x: ft(-30), y: ft(-30) },
    { x: ft(130), y: ft(-30) },
    { x: ft(130), y: ft(100) },
    { x: ft(-30), y: ft(100) },
  ];
  run({
    type: 'site.update',
    payload: {
      boundary: { polygon: lot, source: 'drawn' },
      setbacks: [
        { edgeIndex: 0, distance: ft(20), label: 'Front' },
        { edgeIndex: 1, distance: ft(8), label: 'Side' },
        { edgeIndex: 2, distance: ft(25), label: 'Rear' },
        { edgeIndex: 3, distance: ft(8), label: 'Side' },
      ],
      location: { lat: 39.74, lon: -104.99, elevationM: 1609 },
      trueNorthAngle: 0.2,
    },
  });
  // a sloping lot: falls about 6 ft from the back to the street, with a swale
  const survey = [];
  for (let i = 0; i <= 8; i++)
    for (let j = 0; j <= 7; j++) {
      const x = ft(-30 + i * 20);
      const y = ft(-30 + j * 18.6);
      const slope = (j / 7) * ft(6) * -1 + ft(6);
      const swale = Math.exp(-(((x - ft(50)) / ft(18)) ** 2)) * ft(1.2);
      survey.push({ x, y, z: slope - swale });
    }
  run({ type: 'site.update', payload: { terrain: { kind: 'tin', points: survey } } });

  // ── underlays: a surveyor's DXF and a picture of the plat ──
  const underlayBase = {
    transform: at(0, 0, 0),
    locked: false,
  };
  run({
    type: 'underlay.add',
    payload: {
      underlay: {
        ...underlayBase,
        id: h.env().ids(),
        kind: 'dxf',
        assetPath: 'assets/stress-plat.dxf',
        scale: 1,
        opacity: 0.6,
      },
    },
  });
  run({
    type: 'underlay.add',
    payload: {
      underlay: {
        ...underlayBase,
        id: h.env().ids(),
        kind: 'image',
        assetPath: 'assets/stress-plan.png',
        transform: at(ft(-30), ft(-30), 0),
        scale: ft(160) / 256,
        opacity: 0.35,
      },
    },
  });

  // ── EXISTING: the old shed and garage, a slab, a fence, big old trees ──
  inPhase(existing);
  const oldStructure = h.env().ids();
  run({
    type: 'structure.create',
    payload: {
      structure: {
        id: oldStructure,
        name: 'Old garage',
        kind: 'garage',
        phaseCreatedId: existing,
        transform: TRANSFORM_IDENTITY,
        levelIds: [],
      },
    },
  } as Command);
  const oldLevel = h.env().ids();
  run({
    type: 'level.create',
    payload: {
      level: {
        id: oldLevel,
        name: 'Garage floor',
        structureId: oldStructure,
        phaseCreatedId: existing,
        elevation: ft(3.8), // the ground at the old garage
        height: ft(8),
      },
    },
  });
  const oldSlab = rect('slab', ft(70), ft(5), ft(90), ft(25), 'Old garage slab');
  h.state.activeLevelId = oldLevel;
  const oldWalls = draw(
    'wall',
    [
      [ft(70), ft(5)],
      [ft(90), ft(5)],
      [ft(90), ft(25)],
      [ft(70), ft(25)],
      [ft(70), ft(5)],
    ],
    { name: 'Old garage wall', finish: false },
  );
  h.state.activeLevelId = null;
  const oldFence = draw(
    'fence',
    [
      [ft(-25), ft(-25)],
      [ft(-25), ft(95)],
      [ft(60), ft(95)],
    ],
    { name: 'Old fence' },
  );
  const oldTrees: Assembly[] = [];
  for (const [x, y, kind] of [
    [ft(-15), ft(80), 'shade'],
    [ft(105), ft(85), 'shade'],
    [ft(115), ft(10), 'evergreen'],
    [ft(30), ft(88), 'ornamental'],
  ] as const)
    oldTrees.push(
      make('tree', `Old ${kind} tree`, { kind, showMature: true }, { placement: at(x, y) }),
    );
  void oldSlab;

  // ── NEW CONSTRUCTION ──
  inPhase(fresh);

  // the house: a foundation, two storeys, a roof, a stair
  const house = h.env().ids();
  run({
    type: 'structure.create',
    payload: {
      structure: {
        id: house,
        name: 'House',
        kind: 'house',
        phaseCreatedId: fresh,
        transform: TRANSFORM_IDENTITY,
        levelIds: [],
      },
    },
  } as Command);
  const main = h.env().ids();
  const upper = h.env().ids();
  for (const [id, name, elevation] of [
    [main, 'Main floor', ft(3)], // the floor stands at the ground on the hillside
    [upper, 'Upper floor', ft(12)],
  ] as const)
    run({
      type: 'level.create',
      payload: {
        level: {
          id,
          name,
          structureId: house,
          phaseCreatedId: fresh,
          elevation,
          height: ft(8),
          defaultWallHeight: ft(8),
        },
      },
    } as Command);

  const hx0 = ft(25);
  const hy0 = ft(20);
  const hx1 = hx0 + ft(44);
  const hy1 = hy0 + ft(30);
  draw(
    'foundation',
    [
      [hx0, hy0],
      [hx1, hy1],
    ],
    { name: 'House foundation' },
  );

  h.state.activeLevelId = main;
  const outline = [
    [hx0, hy0],
    [hx1, hy0],
    [hx1, hy1],
    [hx0, hy1],
    [hx0, hy0],
  ] as const;
  draw('wall', outline, { name: 'Main exterior wall', finish: false });
  const mainWalls = Object.values(doc().assemblies).filter(
    (a) => a.type === 'wall' && a.host.kind === 'level' && a.host.levelId === main,
  );
  // interior partitions: a hall wall and a bedroom wall
  const hall = draw(
    'wall',
    [
      [hx0 + ft(18), hy0],
      [hx0 + ft(18), hy1],
    ],
    { name: 'Hall wall' },
  );
  const kitchenWall = draw(
    'wall',
    [
      [hx0, hy0 + ft(14)],
      [hx0 + ft(18), hy0 + ft(14)],
    ],
    {
      name: 'Kitchen wall',
    },
  );
  const partitions = [hall, kitchenWall];
  // openings: a front door, a patio door, windows all round, and doors between rooms
  const [south, east, north, west] = mainWalls;
  opening(south!, 'door', ft(8), 36 * IN, 'Front door');
  opening(south!, 'window', ft(16), ft(4), 'Living window');
  opening(south!, 'window', ft(30), ft(4), 'Dining window');
  opening(east!, 'window', ft(8), ft(5), 'Bedroom window');
  opening(east!, 'window', ft(18), ft(3), 'Bath window');
  opening(north!, 'door', ft(12), ft(6), 'Back slider');
  opening(north!, 'window', ft(26), ft(4), 'Kitchen window');
  opening(north!, 'window', ft(36), ft(4), 'Office window');
  opening(west!, 'window', ft(10), ft(4), 'Bedroom window 2');
  opening(hall, 'door', ft(8), 30 * IN, 'Hall door');
  opening(kitchenWall, 'door', ft(6), 30 * IN, 'Pantry door');
  draw(
    'floor',
    [
      [hx0, hy0],
      [hx1, hy1],
    ],
    { name: 'Main floor framing' },
  );

  // the kitchen: base cabinets with a countertop along the north wall
  draw(
    'cabinetRun',
    [
      [hx0 + ft(1), hy1 - ft(2)],
      [hx0 + ft(15), hy1 - ft(2)],
    ],
    {
      name: 'Kitchen cabinets',
    },
  );

  // the cabinets are site-hosted, so lift them to the main floor
  {
    const cab = newest('cabinetRun');
    run({
      type: 'assembly.place',
      payload: {
        id: cab.id,
        placement: { ...cab.placement, position: { ...cab.placement.position, z: ft(3) } },
      },
    });
  }

  // the stair to the upper floor
  draw(
    'stair',
    [
      [hx0 + ft(30), hy0 + ft(4)],
      [hx0 + ft(38), hy0 + ft(4)],
    ],
    {
      name: 'Main stair',
      params: { totalRise: ft(9) + 12 * IN },
    },
  );

  // the upper floor: walls, floor, ceiling, a window
  h.state.activeLevelId = upper;
  draw(
    'wall',
    [
      [hx0, hy0],
      [hx1, hy0],
      [hx1, hy1],
      [hx0, hy1],
      [hx0, hy0],
    ],
    { name: 'Upper exterior wall', finish: false },
  );
  const upperWalls = Object.values(doc().assemblies).filter(
    (a) => a.type === 'wall' && a.host.kind === 'level' && a.host.levelId === upper,
  );
  opening(upperWalls[0]!, 'window', ft(10), ft(4), 'Upper window');
  opening(upperWalls[1]!, 'window', ft(8), ft(4), 'Upper side window');
  opening(upperWalls[2]!, 'window', ft(18), ft(6), 'Upper back window');
  draw(
    'floor',
    [
      [hx0, hy0],
      [hx1, hy1],
    ],
    { name: 'Upper floor framing' },
  );
  h.state.activeLevelId = null;
  make(
    'ceiling',
    'Upper ceiling',
    {
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: hx1 - hx0, y: 0 },
          { x: hx1 - hx0, y: hy1 - hy0 },
          { x: 0, y: hy1 - hy0 },
        ],
      },
    },
    { host: { kind: 'level', levelId: upper }, placement: at(hx0, hy0, ft(8)) },
  );
  make(
    'roof',
    'Gable roof',
    { form: 'gable', width: hx1 - hx0, depth: hy1 - hy0, pitch: 7 },
    { placement: at(hx0, hy0, ft(21)) },
  );

  // ── finishes on the house: paint, flooring, tile and baseboard ──
  const engine = new AssemblyEngine(registry);
  const surfaces = engine.resolve(doc(), h.resolver).surfaces;
  const pick = (kind: string, side?: string): string[] =>
    surfaces
      .filter((s) => s.kind === kind && (!side || String(s.id).includes(side)))
      .map((s) => s.id);
  const wallSurfaces = pick('wall');
  const floorSurfaces = pick('floor');
  const ceilingSurfaces = pick('ceiling');
  const addFinish = (
    kind: FinishKind,
    ids: string[],
    name: string,
    params: Record<string, unknown>,
  ) => {
    if (ids.length === 0) return;
    const a = finishAssembly(doc(), kind, ids, h.env().ids);
    run({
      type: 'assembly.create',
      payload: { assembly: { ...a, name, params: { ...a.params, ...params } } },
    });
  };
  addFinish(
    'paint',
    wallSurfaces.slice(0, Math.ceil(wallSurfaces.length / 2)),
    'Living room paint',
    {
      color: '#c9d6df',
      colorName: 'Morning fog',
    },
  );
  addFinish('paint', wallSurfaces.slice(Math.ceil(wallSurfaces.length / 2)), 'Bedroom paint', {
    color: '#d8cdb4',
    colorName: 'Warm sand',
  });
  addFinish('paint', ceilingSurfaces, 'Ceiling paint', { color: '#f6f6f2' });
  addFinish(
    'flooring',
    floorSurfaces.slice(0, Math.max(1, floorSurfaces.length - 1)),
    'Living floor',
    {
      color: '#a67c52',
      colorName: 'Oak',
    },
  );
  addFinish('tile', floorSurfaces.slice(-1), 'Bath tile', { pattern: 'runningBond' });
  addFinish('trimRun', wallSurfaces, 'Baseboard', {});

  // ── outdoors ──
  // a back deck with stairs, a railing and posts' footings
  const deckX = hx0 + ft(8);
  const deck = draw(
    'deck',
    [
      [deckX, hy1],
      [deckX + ft(24), hy1 + ft(14)],
    ],
    { name: 'Back deck', params: { height: ft(3) } },
  );
  draw(
    'railing',
    [
      [deckX, hy1 + ft(14)],
      [deckX + ft(24), hy1 + ft(14)],
      [deckX + ft(24), hy1],
    ],
    { name: 'Deck railing' },
  );
  draw(
    'stair',
    [
      [deckX + ft(8), hy1 + ft(14)],
      [deckX + ft(8), hy1 + ft(18)],
    ],
    {
      name: 'Deck stair',
      params: { totalRise: ft(3) },
    },
  );
  for (const x of [deckX + ft(2), deckX + ft(22)])
    draw('footing', [[x, hy1 + ft(12)]], { name: 'Deck footing' });

  // an alternative deck (a design option, below), a paver patio and a walkway to the street
  const deckB = draw(
    'deck',
    [
      [deckX, hy1],
      [deckX + ft(30), hy1 + ft(10)],
    ],
    { name: 'Deck, wide and shallow', params: { height: ft(3) } },
  );
  draw(
    'patio',
    [
      [hx0 - ft(12), hy0 - ft(14)],
      [hx0 + ft(8), hy0 - ft(3)],
    ],
    { name: 'Front patio' },
  );
  draw(
    'path',
    [
      [hx0 + ft(5), hy0 - ft(3)],
      [hx0 + ft(5), ft(-5)],
      [ft(10), ft(-20)],
    ],
    { name: 'Front walk' },
  );
  draw(
    'slab',
    [
      [ft(62), hy0 - ft(30)],
      [ft(82), hy0 - ft(5)],
    ],
    { name: 'Driveway pad' },
  );
  draw(
    'yardZone',
    [
      [ft(-25), ft(10)],
      [ft(15), ft(80)],
    ],
    { name: 'Lawn' },
  );
  const beds = draw(
    'yardZone',
    [
      [ft(18), ft(-10)],
      [ft(50), ft(10)],
    ],
    {
      name: 'Front bed',
      params: { kind: 'mulch' },
    },
  );
  make(
    'gradingPad',
    'House pad',
    {
      outline: {
        outer: [
          { x: hx0 - ft(10), y: hy0 - ft(10) },
          { x: hx1 + ft(10), y: hy0 - ft(10) },
          { x: hx1 + ft(10), y: hy1 + ft(10) },
          { x: hx0 - ft(10), y: hy1 + ft(10) },
        ],
      },
      elevation: ft(3),
    },
    {},
  );

  // the pool, with a patio all round it
  const pool = draw(
    'pool',
    [
      [ft(80), ft(48)],
      [ft(112), ft(64)],
    ],
    { name: 'Pool' },
  );

  // masonry: a garden wall, a retaining wall at the back, a fence with a gate round the yard
  draw(
    'masonryWall',
    [
      [ft(75), ft(40)],
      [ft(118), ft(40)],
    ],
    { name: 'Garden wall' },
  );
  draw(
    'retainingWall',
    [
      [ft(60), ft(78)],
      [ft(115), ft(78)],
    ],
    { name: 'Back retaining wall' },
  );
  const fence = draw(
    'fence',
    [
      [ft(120), ft(-10)],
      [ft(120), ft(90)],
      [ft(60), ft(90)],
    ],
    { name: 'Yard fence', params: { style: 'privacy' } },
  );

  // trees and shrubs: a grove, a hedge, and a few specimens: lots of small assemblies
  const kinds = ['shade', 'ornamental', 'evergreen', 'columnar'] as const;
  let n = 0;
  for (let i = 0; i < 10; i++)
    for (let j = 0; j < 8; j++) {
      const x = ft(-22 + i * 5) + (j % 2) * ft(2);
      const y = ft(60 + j * 4);
      make(
        'tree',
        `Grove tree ${++n}`,
        { kind: kinds[(i + j) % 4], species: 'Grove' },
        { placement: at(x, y) },
      );
    }
  for (let i = 0; i < 60; i++)
    make(
      'tree',
      `Hedge ${i + 1}`,
      { kind: 'shrub', showMature: i % 3 === 0 },
      { placement: at(ft(120) - ft(2), ft(-8) + i * ft(1.6)) },
    );
  make(
    'tree',
    'Specimen maple',
    { kind: 'shade', species: 'Red maple', showMature: true },
    { placement: at(ft(8), ft(35)) },
  );
  void [oldTrees, oldWalls, oldFence, fence, pool, deck, beds, partitions];

  // ── hand-placed parts, a group and a component ──
  const framing = h.resolver.items().find((i) => i.id === 'lumber.spf.2x4')!;
  const board = (x: number, y: number, z: number, length: number, name: string) => {
    const id = h.env().ids();
    run({
      type: 'part.create',
      payload: {
        part: {
          id,
          name,
          catalogItemId: framing.id,
          phaseCreatedId: fresh,
          transform: at(x, y, z),
          dims: { kind: 'linear', length },
          ops: [],
        },
      },
    } as Command);
    return id;
  };
  const bench = [
    board(ft(45), ft(-12), 0, ft(6), 'Bench top'),
    board(ft(45), ft(-12) + 4 * IN, 0, ft(6), 'Bench top 2'),
    board(ft(45) + ft(1), ft(-12), -10 * IN, ft(1.5), 'Bench leg'),
    board(ft(45) + ft(5), ft(-12), -10 * IN, ft(1.5), 'Bench leg 2'),
  ];
  run({
    type: 'group.create',
    payload: {
      group: { id: h.env().ids(), name: 'Garden bench', phaseCreatedId: fresh, memberIds: bench },
    },
  } as Command);
  const stakes = [
    board(ft(40), ft(-12), 0, ft(3), 'Stake 1'),
    board(ft(41), ft(-12), 0, ft(3), 'Stake 2'),
  ];
  const definitionId = h.env().ids();
  run({
    type: 'component.create',
    payload: {
      definitionId,
      instanceId: h.env().ids(),
      name: 'Stake pair',
      phaseCreatedId: fresh,
      partIds: stakes,
      definitionPartIds: stakes.map(() => h.env().ids()),
      origin: at(ft(40), ft(-12), 0),
    },
  });
  for (const x of [ft(30), ft(34)])
    run({
      type: 'component.insert',
      payload: {
        definitionId,
        instanceId: h.env().ids(),
        partIds: stakes.map(() => h.env().ids()),
        transform: at(x, ft(-12), 0),
        phaseCreatedId: fresh,
      },
    });

  // ── layers on things ──
  const [structureLayer, outdoorLayer, landscapeLayer] = layers;
  const onLayer = (a: Assembly, layerId: string): void =>
    run({ type: 'assembly.update', payload: { id: a.id, patch: { layerId } } } as Command);
  for (const a of Object.values(doc().assemblies)) {
    if (['wall', 'floor', 'roof', 'ceiling', 'foundation'].includes(a.type))
      onLayer(a, structureLayer!.id);
    else if (
      [
        'deck',
        'railing',
        'fence',
        'patio',
        'pool',
        'path',
        'masonryWall',
        'retainingWall',
      ].includes(a.type)
    )
      onLayer(a, outdoorLayer!.id);
    else if (['tree', 'yardZone'].includes(a.type)) onLayer(a, landscapeLayer!.id);
  }

  // ── demolition: the old garage goes, the old fence stays, two old trees come out ──
  for (const a of [...(oldWalls ? [oldWalls] : []), oldSlab, ...oldTrees.slice(0, 2)])
    run({
      type: 'entity.demolish',
      payload: { target: { kind: 'assembly', id: a.id }, phaseId: fresh },
    });
  // the other walls of the old garage
  for (const a of Object.values(doc().assemblies))
    if (a.type === 'wall' && a.phaseCreatedId === existing && a.phaseDemolishedId == null)
      run({
        type: 'entity.demolish',
        payload: { target: { kind: 'assembly', id: a.id }, phaseId: fresh },
      });

  // ── design options: which deck? ──
  const set = h.env().ids();
  const optA = h.env().ids();
  const optB = h.env().ids();
  run({
    type: 'option.createSet',
    payload: {
      set: { id: set, name: 'Back deck', optionIds: [optA, optB], primaryOptionId: optA },
      options: [
        { id: optA, setId: set, name: 'Deck A: square', description: '24 × 14 ft' },
        { id: optB, setId: set, name: 'Deck B: wide', description: '30 × 10 ft' },
      ],
    },
  });
  run({
    type: 'option.assign',
    payload: { target: { kind: 'assembly', id: deck.id }, optionId: optA },
  });
  run({
    type: 'option.assign',
    payload: { target: { kind: 'assembly', id: deckB.id }, optionId: optB },
  });

  // ── price overrides ──
  run({
    type: 'catalog.setPrice',
    payload: {
      catalogItemId: 'lumber.spf.2x4',
      variantId: h.resolver.get('lumber.spf.2x4')!.variants[0]!.id,
      price: { amount: 4.19, currency: 'USD', asOf: '2026-11', source: 'user' },
    },
  } as Command);

  // ── drawings: plans, elevations, a section, and two sheets ──
  const ids = h.env().ids;
  const centre = { x: (hx0 + hx1) / 2, y: (hy0 + hy1) / 2 };
  const views = [
    planViewFor(doc(), main, ids),
    planViewFor(doc(), upper, ids),
    ...(['south', 'east', 'north', 'west'] as Side[]).map((s) =>
      elevationViewFor(doc(), s, centre, ids),
    ),
  ];
  for (const view of views) run({ type: 'view.create', payload: { view } });
  const section = sectionFor(doc(), 'north', centre, ids);
  run({ type: 'view.create', payload: { view: section.view } });
  run({ type: 'annotation.create', payload: { annotation: section.marker } });
  const viewIds = Object.keys(doc().views);
  const parts: ResolvedPart[] = [...h.env().parts.values()];
  const lookup = (id: string) => h.resolver.get(id);
  const sheetFor = (vs: string[]) =>
    newSheet(doc(), arrangeViewports(doc(), parts, lookup, vs, 'arch-d', 'landscape'), ids);
  const firstSheet = sheetFor(viewIds.slice(0, 3));
  run({
    type: 'sheet.create',
    payload: {
      sheet: { ...firstSheet, titleBlock: { project: 'Hillside lot', drawnBy: 'HomeCAD' } },
    },
  });
  run({ type: 'sheet.create', payload: { sheet: sheetFor(viewIds.slice(2)) } });
  // notes and a dimension on the main plan
  run({
    type: 'annotation.create',
    payload: {
      annotation: {
        id: ids(),
        phaseCreatedId: fresh,
        kind: 'text',
        viewId: viewIds[0]!,
        position: { x: hx0, y: hy0 - ft(4), z: 0 },
        text: 'Verify window rough openings before ordering',
        size: 120,
      },
    },
  } as Command);

  // ── saved material lists ──
  run({
    type: 'scope.create',
    payload: {
      scope: {
        id: ids(),
        name: 'Deck only',
        include: { kind: 'assemblies', ids: [deck.id] },
        phaseFilter: 'newOnly',
        groupBy: 'category',
        optimizer: { kerf: 3.175, minOffcut: 300, allowMixedLengths: true },
      },
    },
  } as Command);
  run({
    type: 'scope.create',
    payload: {
      scope: {
        id: ids(),
        name: 'Main floor, by room',
        include: { kind: 'level', levelId: main },
        phaseFilter: 'newOnly',
        groupBy: 'assembly',
        optimizer: { kerf: 3.175, minOffcut: 300, allowMixedLengths: true },
      },
    },
  } as Command);

  return {
    doc: doc(),
    assets: { 'stress-plat.dxf': assets.dxf, 'stress-plan.png': assets.png },
  };
}
