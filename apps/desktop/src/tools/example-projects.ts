import type { Assembly, Command, ProjectDocument } from '@homecad/core';
import { arrangeViewports } from '@homecad/drawings';
import type { ResolvedPart } from '@homecad/geometry';
import { patioAroundPool } from '../app/pool-patio';
import { elevationViewFor, newSheet, planViewFor, type Side } from '../app/drawings';
import { finishAssembly, type FinishKind } from '../app/finishes';
import { AssemblyEngine } from '@homecad/assemblies';
import { connectionsOf } from '../app/plumbing';
import { createBuilder, ft, IN } from './project-builder';

export interface ExampleInfo {
  readonly id: string;
  readonly title: string;
  /** What it shows, and what to try with it. */
  readonly description: string;
}

type Builder = ReturnType<typeof createBuilder>;
type Build = (b: Builder) => void;

/** A one-storey room 16 × 12 ft with a door and a window; the walls are drawn on the main floor. */
function room(b: Builder, x0 = 0, y0 = 0, w = ft(16), d = ft(12)) {
  const { h, run, doc, draw, opening } = b;
  const fresh = doc().settings.currentPhaseId;
  const structure = h.env().ids();
  run({
    type: 'structure.create',
    payload: {
      structure: {
        id: structure,
        name: 'House',
        kind: 'house',
        phaseCreatedId: fresh,
        transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
        levelIds: [],
      },
    },
  } as Command);
  const level = h.env().ids();
  run({
    type: 'level.create',
    payload: {
      level: {
        id: level,
        name: 'Main floor',
        structureId: structure,
        phaseCreatedId: fresh,
        elevation: 0,
        height: ft(8),
        defaultWallHeight: ft(8),
      },
    },
  } as Command);
  h.state.activeLevelId = level;
  draw(
    'wall',
    [
      [x0, y0],
      [x0 + w, y0],
      [x0 + w, y0 + d],
      [x0, y0 + d],
      [x0, y0],
    ],
    { name: 'Room wall', finish: false },
  );
  const walls = Object.values(doc().assemblies).filter((a) => a.type === 'wall');
  opening(walls[0]!, 'door', ft(5), 36 * IN, 'Door');
  opening(walls[1]!, 'window', ft(6), ft(4), 'Window');
  opening(walls[2]!, 'window', ft(8), ft(3), 'Window 2');
  draw(
    'floor',
    [
      [x0, y0],
      [x0 + w, y0 + d],
    ],
    { name: 'Floor framing' },
  );
  h.state.activeLevelId = null;
  return { level, walls };
}

function finish(b: Builder, kind: FinishKind, ids: string[], name: string, params = {}) {
  if (ids.length === 0) return;
  const a = finishAssembly(b.doc(), kind, ids, b.h.env().ids);
  b.run({
    type: 'assembly.create',
    payload: { assembly: { ...a, name, params: { ...a.params, ...params } } },
  });
}

export const EXAMPLES: ReadonlyArray<ExampleInfo & { build: Build }> = [
  {
    id: 'deck-stairs-railing',
    title: 'Deck, stairs and railing',
    description:
      'A 16 × 12 ft freestanding deck: composite boards with hidden clips and a picture-frame border, posts on post bases anchored to concrete footings, the guard bolted to the inside of the outer joists, and stairs with notched stringers and handrails. The Material List has every connector and fastener. Select the deck and change its height or size in Properties; open the Material List and Cut List to see every board counted.',
    build: (b) => {
      const { draw } = b;
      const deck = draw(
        'deck',
        [
          [0, 0],
          [ft(16), ft(12)],
        ],
        {
          name: 'Deck',
          params: {
            height: ft(3),
            // protective tape on the tops of the joists, under composite decking
            joists: { tape: 'hardware.joist-tape' },
            // composite decking with hidden clips in the grooves, a picture-frame border screwed through the face with plugs, and a fascia
            decking: {
              item: 'decking.composite.5_4x6-gray',
              gap: 6.35,
              pattern: 'pictureFrame',
              fastening: {
                kind: 'hiddenClips',
                item: 'fastener.clip.hidden-deck',
                perJoistCrossing: 1,
              },
              overhang: 19.05,
            },
            fascia: { item: 'decking.composite.fascia-1x12' },
          },
        },
      );
      // a guard along three sides, bolted to the inside of the outermost joists; open on the south where the stairs arrive
      draw(
        'railing',
        [
          [0, 0],
          [0, ft(12)],
          [ft(16), ft(12)],
          [ft(16), 0],
        ],
        { name: 'Guard', select: [deck.id] },
      );
      // with the deck selected, the stairs take its height as their rise. The first click is the middle of the top step, at the deck's
      // edge; the second says which way they go down. They reach out as far as their rise needs.
      draw(
        'stair',
        [
          [ft(8), 0],
          [ft(8), -ft(1)],
        ],
        {
          name: 'Stairs',
          select: [deck.id],
          params: { tread: { item: 'decking.composite.5_4x6-gray', gap: 6.35 } },
        },
      );
      void deck;
    },
  },
  {
    id: 'patio-walk-and-lawn',
    title: 'Patio, walkway, lawn and painted drive',
    description:
      'A paver patio with a walkway, a mulch bed and a lawn, a concrete slab, and a driveway painted straight onto the ground. Try Outdoor → Ground paint, and change the patio paver in Properties.',
    build: (b) => {
      const { draw } = b;
      draw(
        'patio',
        [
          [0, 0],
          [ft(14), ft(12)],
        ],
        { name: 'Paver patio' },
      );
      draw(
        'path',
        [
          [ft(7), ft(12)],
          [ft(7), ft(22)],
          [ft(20), ft(30)],
        ],
        { name: 'Walkway' },
      );
      draw(
        'yardZone',
        [
          [ft(16), ft(0)],
          [ft(40), ft(18)],
        ],
        { name: 'Lawn', params: { kind: 'lawnSod' } },
      );
      draw(
        'yardZone',
        [
          [ft(-10), ft(0)],
          [ft(-2), ft(14)],
        ],
        { name: 'Mulch bed', params: { kind: 'mulch' } },
      );
      draw(
        'slab',
        [
          [ft(-14), ft(20)],
          [ft(-2), ft(34)],
        ],
        { name: 'Concrete pad' },
      );
      draw(
        'groundPaint',
        [
          [ft(24), ft(22)],
          [ft(44), ft(40)],
        ],
        { name: 'Painted drive', params: { color: '#44586b' } },
      );
    },
  },
  {
    id: 'pool-and-patio',
    title: 'Pool with patio and barrier fence',
    description:
      'A gunite pool with coping, a paver patio round it (Properties → Add a paver patio round it) and a fence. Problems shows the barrier-fence check; Material List shows shell, plaster, tile and coping.',
    build: (b) => {
      const { draw, doc, run, h } = b;
      const pool = draw(
        'pool',
        [
          [0, 0],
          [ft(32), ft(16)],
        ],
        { name: 'Pool' },
      );
      const patio = patioAroundPool(doc(), pool, h.env().ids, ft(8));
      if (patio) run({ type: 'assembly.create', payload: { assembly: patio } });
      const fence = draw(
        'fence',
        [
          [ft(-12), ft(-12)],
          [ft(44), ft(-12)],
          [ft(44), ft(28)],
          [ft(-12), ft(28)],
          [ft(-12), ft(-12)],
        ],
        { name: 'Barrier fence', params: { height: 48 * IN } },
      );
      run({
        type: 'assembly.updateParams',
        payload: { id: pool.id, patch: { fenceId: fence.id } },
      });
    },
  },
  {
    id: 'masonry-and-retaining',
    title: 'Brick wall and retaining wall on a slope',
    description:
      'A running-bond brick wall, a block retaining wall with drainage, and a hillside they stand on. The retaining wall follows the ground; check the Problems panel for the heights it reports.',
    build: (b) => {
      const { draw, run } = b;
      const pts = [];
      for (let i = 0; i <= 6; i++)
        for (let j = 0; j <= 6; j++)
          pts.push({ x: ft(-10 + i * 10), y: ft(-10 + j * 10), z: ft(j * 0.8) });
      run({ type: 'site.update', payload: { terrain: { kind: 'tin', points: pts } } });
      draw(
        'masonryWall',
        [
          [0, ft(5)],
          [ft(30), ft(5)],
        ],
        { name: 'Garden wall' },
      );
      draw(
        'retainingWall',
        [
          [0, ft(30)],
          [ft(40), ft(30)],
        ],
        { name: 'Retaining wall' },
      );
    },
  },
  {
    id: 'room-with-finishes',
    title: 'Room with kitchen and finishes',
    description:
      'A framed room with a door, windows, floor framing, a run of cabinets with a countertop, and paint, flooring, tile and baseboard. Select a wall and use Finishes in Properties; the Material List shows paint by the gallon.',
    build: (b) => {
      const { draw, h, doc, registry } = b;
      room(b);
      draw(
        'cabinetRun',
        [
          [ft(1), ft(11)],
          [ft(14), ft(11)],
        ],
        { name: 'Kitchen cabinets' },
      );
      const surfaces = new AssemblyEngine(registry).resolve(doc(), h.resolver).surfaces;
      const of = (k: string) => surfaces.filter((s) => s.kind === k).map((s) => s.id);
      finish(b, 'paint', of('wall'), 'Wall paint', { color: '#cfd8dc', colorName: 'Mist' });
      finish(b, 'paint', of('ceiling'), 'Ceiling paint', {});
      finish(b, 'flooring', of('floor').slice(0, 1), 'Floor', { color: '#a67c52' });
      finish(b, 'trimRun', of('wall'), 'Baseboard', {});
    },
  },
  {
    id: 'house-with-roof',
    title: 'Two-storey house with roof and stairs',
    description:
      'A foundation, two floors of walls with doors and windows, floors and ceilings, a gable roof and a stair. Use the Plan tab to move between levels; Views → Elevation makes a drawing.',
    build: (b) => {
      const { draw, h, run, doc, opening, make, at } = b;
      const fresh = doc().settings.currentPhaseId;
      const x1 = ft(40);
      const y1 = ft(28);
      draw(
        'foundation',
        [
          [0, 0],
          [x1, y1],
        ],
        { name: 'Foundation' },
      );
      const structure = h.env().ids();
      run({
        type: 'structure.create',
        payload: {
          structure: {
            id: structure,
            name: 'House',
            kind: 'house',
            phaseCreatedId: fresh,
            transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            levelIds: [],
          },
        },
      } as Command);
      const levels: string[] = [];
      for (const [name, elevation] of [
        ['Main floor', 0],
        ['Upper floor', ft(9)],
      ] as const) {
        const id = h.env().ids();
        levels.push(id);
        run({
          type: 'level.create',
          payload: {
            level: {
              id,
              name,
              structureId: structure,
              phaseCreatedId: fresh,
              elevation,
              height: ft(8),
              defaultWallHeight: ft(8),
            },
          },
        } as Command);
      }
      for (const [i, id] of levels.entries()) {
        h.state.activeLevelId = id;
        const before = new Set(Object.keys(doc().assemblies));
        draw(
          'wall',
          [
            [0, 0],
            [x1, 0],
            [x1, y1],
            [0, y1],
            [0, 0],
          ],
          { name: i === 0 ? 'Main wall' : 'Upper wall', finish: false },
        );
        const walls = Object.values(doc().assemblies).filter(
          (a) => !before.has(a.id) && a.type === 'wall',
        );
        if (i === 0) {
          opening(walls[0]!, 'door', ft(8), 36 * IN, 'Front door');
          opening(walls[0]!, 'window', ft(20), ft(4), 'Window');
          opening(walls[2]!, 'door', ft(14), ft(6), 'Back door');
        } else opening(walls[0]!, 'window', ft(12), ft(4), 'Bedroom window');
        draw(
          'floor',
          [
            [0, 0],
            [x1, y1],
          ],
          {
            name: i === 0 ? 'Main floor framing' : 'Upper floor framing',
            // the upper floor is open-web trusses, the main floor I-joists
            params: {
              joistItem: i === 0 ? 'engineered.ijoist.11_875' : 'engineered.floortruss.14in',
            },
          },
        );
      }
      h.state.activeLevelId = null;
      draw(
        'stair',
        [
          [ft(30), ft(4)],
          [ft(38), ft(4)],
        ],
        { name: 'Stair', params: { totalRise: ft(9) + 12 * IN } },
      );
      make(
        'ceiling',
        'Ceiling',
        {
          outline: {
            outer: [
              { x: 0, y: 0 },
              { x: x1, y: 0 },
              { x: x1, y: y1 },
              { x: 0, y: y1 },
            ],
          },
        },
        { host: { kind: 'level', levelId: levels[1]! }, placement: at(0, 0, ft(8)) },
      );
      make(
        'roof',
        'Gable roof',
        {
          form: 'gable',
          width: x1,
          depth: y1,
          pitch: 6,
          framing: { system: 'trusses', trussType: 'fink' },
        },
        { placement: at(0, 0, ft(17)) },
      );
    },
  },
  {
    id: 'bathroom-kitchen-plumbing',
    title: 'Bathroom and kitchen plumbing with routed pipes',
    description:
      'A toilet, bathroom sink and tub on one wall, a kitchen sink and a water heater, with drain, vent, hot and cold lines each drawn with the Plumbing tools. Pick a pipe tool, click a fixture connection (marked), then click where it should go: a see-through route is proposed with square turns and the right fall; click a connection to finish or anywhere to turn and carry on. Problems checks drain fall and size, and that every fixture is connected; the Material List has the pipe, fittings, traps, stops, hangers and cement.',
    build: (b) => {
      const { draw, pipe, doc, h } = b;
      const { level } = room(b, 0, 0, ft(16), ft(12));
      h.state.activeLevelId = level;
      const wall = 70; // the inside face of a wall
      // a bathroom along the west wall, facing the room (+x)
      draw(
        'toilet',
        [
          [wall, ft(3)],
          [ft(2), ft(3)],
        ],
        { name: 'Toilet' },
      );
      draw(
        'lavatory',
        [
          [wall, ft(6)],
          [ft(2), ft(6)],
        ],
        { name: 'Bathroom sink' },
      );
      draw(
        'tub',
        [
          [wall, ft(9.5)],
          [ft(2), ft(9.5)],
        ],
        { name: 'Tub' },
      );
      // the kitchen sink on the north wall, facing south, and the water heater on the east wall, facing west
      draw(
        'kitchenSink',
        [
          [ft(12), ft(12) - wall],
          [ft(12), ft(10.5)],
        ],
        { name: 'Kitchen sink' },
      );
      draw(
        'waterHeater',
        [
          [ft(16) - wall, ft(2)],
          [ft(14), ft(2)],
        ],
        { name: 'Water heater' },
      );
      const at = (kind: string, system: string, name?: string) => {
        const c = connectionsOf(doc()).find(
          (x) => x.fixtureKind === kind && x.system === system && (!name || x.name === name),
        );
        if (!c) throw new Error(`no ${system} connection on ${kind}`);
        return c.pos;
      };
      const stack = { x: ft(1.2), y: ft(4.5) };
      // drains: each to the stack, the sink's joins the toilet's pipe
      pipe('drain', at('toilet', 'drain'), [[stack.x, stack.y]], 'Toilet drain');
      pipe('drain', at('lavatory', 'drain'), [[stack.x, stack.y]], 'Bathroom sink drain');
      pipe('drain', at('tub', 'drain'), [[stack.x, stack.y]], 'Tub drain');
      pipe(
        'drain',
        at('kitchenSink', 'drain'),
        [
          [ft(8), ft(10)],
          [stack.x, stack.y],
        ],
        'Kitchen drain',
      );
      // vents up to the stack
      pipe('vent', at('toilet', 'vent'), [[stack.x, stack.y]], 'Toilet vent');
      pipe('vent', at('lavatory', 'vent'), [[stack.x, stack.y]], 'Bathroom sink vent');
      pipe('vent', at('tub', 'vent'), [[stack.x, stack.y]], 'Tub vent');
      pipe(
        'vent',
        at('kitchenSink', 'vent'),
        [
          [ft(8), ft(10.5)],
          [stack.x, stack.y],
        ],
        'Kitchen vent',
      );
      // cold and hot from the water heater
      const cold = at('waterHeater', 'cold');
      const hot = at('waterHeater', 'hot');
      pipe(
        'cold',
        cold,
        [
          [ft(14), ft(7)],
          [at('lavatory', 'cold').x, at('lavatory', 'cold').y],
        ],
        'Cold to the bathroom',
      );
      pipe(
        'hot',
        hot,
        [
          [ft(14.5), ft(7)],
          [at('lavatory', 'hot').x, at('lavatory', 'hot').y],
        ],
        'Hot to the bathroom',
      );
      pipe(
        'cold',
        at('lavatory', 'cold'),
        [[at('toilet', 'cold').x, at('toilet', 'cold').y]],
        'Cold to the toilet',
      );
      pipe(
        'hot',
        at('lavatory', 'hot'),
        [[at('tub', 'hot').x, at('tub', 'hot').y]],
        'Hot to the tub',
      );
      pipe(
        'cold',
        at('lavatory', 'cold'),
        [[at('tub', 'cold').x, at('tub', 'cold').y]],
        'Cold to the tub',
      );
      pipe(
        'cold',
        at('kitchenSink', 'cold'),
        [
          [ft(13), ft(9)],
          [ft(14), ft(7)],
        ],
        'Cold to the kitchen',
      );
      pipe(
        'hot',
        at('kitchenSink', 'hot'),
        [
          [ft(13.5), ft(9)],
          [ft(14.5), ft(7)],
        ],
        'Hot to the kitchen',
      );
      h.state.activeLevelId = null;
    },
  },
  {
    id: 'electrical-hvac-gas',
    title: 'Electrical, heating and cooling, gas and data',
    description:
      'A panel with circuits to receptacles, a switch, lights and a smoke alarm; a gas furnace with supply and return ducts, a thermostat, a condenser, and a gas range and hood with a gas meter; and a data jack. Everything was drawn with the Electrical, HVAC and gas and Low voltage tools: click a device connection, then where the cable, duct or pipe goes. Problems checks cable size against the breaker, circuit load, ground-fault protection in wet places, duct airflow, gas pipe capacity, and that every device is connected.',
    build: (b) => {
      const { draw, runTool: run, pipe, doc, h } = b;
      const { level } = room(b, 0, 0, ft(16), ft(12));
      h.state.activeLevelId = level;
      const wall = 70;
      const face = (kind: string, x: number, y: number, dx: number, dy: number, name: string) =>
        draw(
          kind as never,
          [
            [x, y],
            [x + dx, y + dy],
          ],
          { name },
        );
      // west wall: panel, thermostat, data jack and receptacles, facing east
      face('panel', wall, ft(2), ft(1), 0, 'Main panel');
      face('thermostat', wall, ft(4), ft(1), 0, 'Thermostat');
      face('receptacle', wall, ft(6), ft(1), 0, 'Receptacle W1');
      face('dataJack', wall, ft(8), ft(1), 0, 'Data jack');
      face('receptacle', wall, ft(10), ft(1), 0, 'Receptacle W2');
      face('mediaPanel', wall, ft(11.4), ft(1), 0, 'Media panel');
      // north wall: kitchen: GFCI receptacle, gas range and hood, facing south
      face('gfciReceptacle', ft(4), ft(12) - wall, 0, -ft(1), 'Counter receptacle (GFCI)');
      face('receptacle', ft(6), ft(12) - wall, 0, -ft(1), 'Counter receptacle 2');
      face('gasRange', ft(12), ft(12) - wall, 0, -ft(1), 'Gas range');
      face('rangeHood', ft(12), ft(12) - wall, 0, -ft(1), 'Range hood');
      // south wall: switch, return grille and furnace, facing north
      face('switch', ft(4), wall, 0, ft(1), 'Light switch');
      face('returnGrille', ft(10), wall, 0, ft(1), 'Return grille');
      face('furnace', ft(13), wall, 0, ft(1.5), 'Furnace');
      // east wall: gas meter, smoke alarm on the ceiling, a light, and floor registers
      face('gasMeter', ft(16) - wall, ft(9), -ft(1), 0, 'Gas meter');
      face('smokeAlarm', ft(11), ft(7), 0, ft(1), 'Smoke and CO alarm');
      face('ceilingLight', ft(8), ft(6), 0, ft(1), 'Ceiling light');
      face('supplyRegister', ft(2), ft(11), ft(1), 0, 'Supply register 1');
      face('supplyRegister', ft(6), ft(2), 0, ft(1), 'Supply register 2');
      face('ceilingDiffuser', ft(14), ft(8), 0, ft(1), 'Ceiling diffuser');
      // the service: a meter on the outside of the west wall, and a pole across the yard
      h.state.activeLevelId = null;
      face('meter', -wall, ft(2), -ft(1), 0, 'Electric meter');
      face('utilityPole', -ft(18), ft(2), -ft(1), 0, 'Utility pole');
      // outside: the condenser, on its pad
      face('condenser', ft(18), ft(3), ft(1), 0, 'Condenser');
      h.state.activeLevelId = level;
      const fx = (name: string) =>
        Object.values(doc().assemblies).find((a) => a.type === 'fixture' && a.name === name)!;
      const at = (name: string, system: string, cname?: string) => {
        const c = connectionsOf(doc()).find(
          (x) => x.fixtureId === fx(name).id && x.system === system && (!cname || x.name === cname),
        );
        if (!c) throw new Error(`no ${system} connection on ${name}`);
        return c.pos;
      };
      const to = (name: string, system: string, cname?: string): [number, number] => {
        const p = at(name, system, cname);
        return [p.x, p.y];
      };
      // service: the drop from the pole to the meter, and the feed from the meter to the panel
      run(
        'cable-power',
        at('Utility pole', 'power'),
        [to('Electric meter', 'power', 'Line (from the utility)')],
        'Service drop',
      );
      run(
        'cable-power',
        at('Electric meter', 'power', 'Load (to the panel)'),
        [to('Main panel', 'power', 'Feed (from the meter)')],
        'Meter to the panel',
      );
      // circuits from the panel, device to device along each
      const panel = at('Main panel', 'power');
      run('cable-power', panel, [to('Receptacle W1', 'power')], 'Circuit 1: west receptacles');
      run(
        'cable-power',
        at('Receptacle W1', 'power'),
        [to('Receptacle W2', 'power')],
        'Circuit 1 to W2',
      );
      run(
        'cable-power',
        panel,
        [to('Counter receptacle (GFCI)', 'power')],
        'Circuit 2: kitchen counter',
      );
      run(
        'cable-power',
        at('Counter receptacle (GFCI)', 'power'),
        [to('Counter receptacle 2', 'power')],
        'Circuit 2 to the second',
      );
      run('cable-power', panel, [to('Light switch', 'power')], 'Circuit 3: lights');
      run(
        'cable-power',
        at('Light switch', 'power'),
        [to('Ceiling light', 'power')],
        'Switch to the light',
      );
      run(
        'cable-power',
        at('Ceiling light', 'power'),
        [to('Smoke and CO alarm', 'power')],
        'Light to the alarm',
      );
      run('cable-power', panel, [to('Furnace', 'power')], 'Circuit 4: furnace');
      run('cable-power', panel, [to('Gas range', 'power')], 'Circuit 5: range (gas, 120 V)');
      run(
        'cable-power',
        at('Gas range', 'power'),
        [to('Range hood', 'power')],
        'Range to the hood',
      );
      run('cable-power', panel, [to('Condenser', 'power')], 'Circuit 6: condenser');
      run('cable-power', panel, [to('Media panel', 'power')], 'Circuit 7: media panel');
      run('cable-low', at('Data jack', 'low'), [to('Media panel', 'low')], 'Data cable');
      // low voltage: the thermostat to the furnace
      run(
        'cable-low',
        at('Thermostat', 'low'),
        [to('Furnace', 'low', 'Thermostat')],
        'Thermostat wire',
      );
      // air: each register to the furnace's supply, the return grille to its return, the hood out through the wall
      run(
        'duct-supply',
        at('Supply register 1', 'supply'),
        [to('Furnace', 'supply')],
        'Supply duct 1',
      );
      run(
        'duct-supply',
        at('Supply register 2', 'supply'),
        [to('Furnace', 'supply')],
        'Supply duct 2',
      );
      run(
        'duct-supply',
        at('Ceiling diffuser', 'supply'),
        [to('Furnace', 'supply')],
        'Supply duct 3',
      );
      run('duct-return', at('Return grille', 'return'), [to('Furnace', 'return')], 'Return duct');
      run('duct-exhaust', at('Range hood', 'exhaust'), [[ft(12), ft(14)]], 'Range hood exhaust');
      // gas: the furnace and the range both to the meter
      pipe('gas', at('Furnace', 'gas'), [to('Gas meter', 'gas')], 'Gas to the furnace');
      pipe(
        'gas',
        at('Gas range', 'gas'),
        [[ft(14), ft(10)], to('Gas meter', 'gas')],
        'Gas to the range',
      );
      h.state.activeLevelId = null;
    },
  },
  {
    id: 'furnished-home',
    title: 'Furnished rooms: beds, dressers, TVs and appliances',
    description:
      'A living room, bedroom and kitchen furnished from the Catalog: a queen bed with nightstands, a dresser and wardrobe, a sofa, coffee table and TV on a stand, a dining table with chairs, and a refrigerator, dishwasher, washer and dryer. Choose Catalog → Furniture or Appliance, double-click an item, then use Place part: click where it goes, then the way its front faces. Use Catalog → New item to make a piece of your own size, or Make my own version on any item.',
    build: (b) => {
      const { place, h } = b;
      const { level } = room(b, 0, 0, ft(26), ft(16));
      h.state.activeLevelId = level;
      const w = 70; // a wall's inside face
      const N = ft(16) - w; // the north wall
      // living room (west): sofa facing the TV on the west wall
      place('furniture.tv-stand-72', [w + 9 * IN, ft(8)], [ft(8), ft(8)]);
      place('appliance.tv-65', [w + 9 * IN, ft(8)], [ft(8), ft(8)], 24 * IN);
      place('furniture.sofa-3', [ft(8.5), ft(8)], [w, ft(8)]);
      place('furniture.coffee-table', [ft(5.5), ft(8)], [w, ft(8)]);
      place('furniture.armchair', [ft(6.5), ft(4.2)], [ft(6.5), ft(8)]);
      place('furniture.side-table', [ft(8.5), ft(5.2)], [ft(8.5), ft(8)]);
      place('furniture.bookshelf', [ft(4), N - 6 * IN], [ft(4), ft(8)]);
      // bedroom (east): the bed's head on the north wall
      place('furniture.bed-queen', [ft(21), N - 42 * IN], [ft(21), ft(1)]);
      place('furniture.nightstand', [ft(21) - 44 * IN, N - 8 * IN], [ft(21) - 44 * IN, ft(1)]);
      place('furniture.nightstand', [ft(21) + 44 * IN, N - 8 * IN], [ft(21) + 44 * IN, ft(1)]);
      place('furniture.dresser-6', [ft(24), w + 9 * IN], [ft(24), ft(8)]);
      place('furniture.wardrobe', [ft(15.5), N - 11 * IN], [ft(15.5), ft(8)]);
      place('appliance.tv-43', [ft(24), w + 9 * IN], [ft(24), ft(8)], 34 * IN);
      // kitchen and dining (south): appliances along the wall
      place('appliance.fridge-french-36', [ft(11), w + 17 * IN], [ft(11), ft(8)]);
      place('appliance.dishwasher-24', [ft(13.5), w + 12 * IN], [ft(13.5), ft(8)]);
      place('appliance.washer-front', [ft(16), w + 16 * IN], [ft(16), ft(8)]);
      place('appliance.dryer-front', [ft(18.4), w + 16 * IN], [ft(18.4), ft(8)]);
      place('furniture.dining-table-6', [ft(11.5), ft(10.5)], [ft(18), ft(10.5)]);
      for (const x of [-27, -9, 9, 27])
        for (const side of [-1, 1])
          place(
            'furniture.dining-chair',
            [ft(11.5) + x * IN, ft(10.5) + side * 24 * IN],
            [ft(11.5) + x * IN, ft(10.5)],
          );
      h.state.activeLevelId = null;
    },
  },
  {
    id: 'flooring-and-tile',
    title: 'Floors: hardwood, vinyl plank, carpet and a tiled bathroom',
    description:
      'Four floors in one house: solid oak nailed down over rosin paper, click-lock vinyl plank on foam, carpet with pad and tack strip, and a bathroom floor of porcelain tile on cement board and an uncoupling membrane, set in thinset and grouted, with spacers and a caulked movement joint at the walls. Select a floor and change the product, pattern or installation in Properties; the Material List counts boards by the box, nails, paper, adhesive, thinset by the bag, grout, membrane, spacers and caulk.',
    build: (b) => {
      const { draw, doc, run, h } = b;
      const fresh = doc().settings.currentPhaseId;
      const structure = h.env().ids();
      run({
        type: 'structure.create',
        payload: {
          structure: {
            id: structure,
            name: 'House',
            kind: 'house',
            phaseCreatedId: fresh,
            transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            levelIds: [],
          },
        },
      } as Command);
      const level = h.env().ids();
      run({
        type: 'level.create',
        payload: {
          level: {
            id: level,
            name: 'Main floor',
            structureId: structure,
            phaseCreatedId: fresh,
            elevation: 0,
            height: ft(8),
            defaultWallHeight: ft(8),
          },
        },
      } as Command);
      h.state.activeLevelId = level;
      const rooms: Array<[string, number, number, number, number]> = [
        ['Living room floor', 0, 0, ft(16), ft(14)],
        ['Hall floor', ft(16), 0, ft(26), ft(14)],
        ['Bedroom floor', 0, ft(14), ft(16), ft(26)],
        ['Bathroom floor', ft(16), ft(14), ft(26), ft(26)],
      ];
      for (const [name, x0, y0, x1, y1] of rooms)
        draw(
          'floor',
          [
            [x0, y0],
            [x1, y1],
          ],
          { name },
        );
      const floors = Object.values(doc().assemblies).filter((a) => a.type === 'floor');
      const top = (n: string) => `${floors.find((f) => f.name === n)!.id}#top`;
      const put = (
        kind: 'flooring' | 'tile',
        surface: string,
        name: string,
        params: Record<string, unknown>,
      ) => {
        const a = finishAssembly(doc(), kind, [surface], h.env().ids);
        run({
          type: 'assembly.create',
          payload: { assembly: { ...a, name, params: { ...a.params, ...params } } },
        });
      };
      put('flooring', top('Living room floor'), 'Oak floor', {
        product: 'flooring.hardwood.oak-red-3_25',
        expansionGap: 19,
      });
      put('flooring', top('Hall floor'), 'Vinyl plank hall', {
        product: 'flooring.lvp.spc-9x60',
        pattern: 'random',
        direction: 90,
      });
      put('flooring', top('Bedroom floor'), 'Carpet', { product: 'flooring.carpet.plush' });
      put('tile', top('Bathroom floor'), 'Bathroom tile', {
        tileItem: 'tile.porcelain.12x24',
        pattern: 'runningBond',
        joint: 3.175,
        groutItem: 'tile.grout.sanded',
        backerItem: 'sheet.cementboard.1_2',
        membrane: 'tile.membrane.uncoupling',
        sealer: true,
      });
      h.state.activeLevelId = null;
    },
  },
  {
    id: 'lot-and-trees',
    title: 'Sloping lot with setbacks, grading and trees',
    description:
      'A surveyed lot with a hillside, setbacks, a level grading pad, and trees and shrubs standing on the ground at planted size; turn on "Show mature" in a tree’s Properties. Site tab → Terrain shows contours; Site → Sun shows shadows.',
    build: (b) => {
      const { run, make, at, draw } = b;
      run({
        type: 'site.update',
        payload: {
          boundary: {
            polygon: [
              { x: 0, y: 0 },
              { x: ft(100), y: 0 },
              { x: ft(100), y: ft(80) },
              { x: 0, y: ft(80) },
            ],
            source: 'drawn',
          },
          setbacks: [
            { edgeIndex: 0, distance: ft(20), label: 'Front' },
            { edgeIndex: 1, distance: ft(8), label: 'Side' },
            { edgeIndex: 2, distance: ft(25), label: 'Rear' },
            { edgeIndex: 3, distance: ft(8), label: 'Side' },
          ],
          location: { lat: 39.74, lon: -104.99 },
          trueNorthAngle: 0.2,
        },
      });
      const pts = [];
      for (let i = 0; i <= 5; i++)
        for (let j = 0; j <= 4; j++) pts.push({ x: ft(i * 20), y: ft(j * 20), z: ft(5 - j * 1.2) });
      run({ type: 'site.update', payload: { terrain: { kind: 'tin', points: pts } } });
      make(
        'gradingPad',
        'House pad',
        {
          outline: {
            outer: [
              { x: ft(30), y: ft(25) },
              { x: ft(70), y: ft(25) },
              { x: ft(70), y: ft(55) },
              { x: ft(30), y: ft(55) },
            ],
          },
          elevation: ft(3),
        },
        {},
      );
      draw(
        'slab',
        [
          [ft(60), ft(2)],
          [ft(80), ft(24)],
        ],
        { name: 'Driveway' },
      );
      const kinds = ['shade', 'ornamental', 'evergreen', 'columnar', 'shrub'] as const;
      kinds.forEach((kind, i) =>
        make('tree', `${kind} tree`, { kind }, { placement: at(ft(8 + i * 8), ft(70)) }),
      );
      kinds.forEach((kind, i) =>
        make(
          'tree',
          `Mature ${kind}`,
          { kind, showMature: true },
          { placement: at(ft(10 + i * 16), ft(76)) },
        ),
      );
    },
  },
  {
    id: 'remodel-phases-options',
    title: 'Remodel: existing, demolition, new work and options',
    description:
      'An existing room with a wall taken out and a new addition, in the Existing and New Construction phases, with two design options for the addition. Try Show → Existing plus demo, Options panel, and Material List → Include existing.',
    build: (b) => {
      const { draw, h, run, doc, phases, inPhase, newest } = b;
      const { existing, fresh } = phases();
      inPhase(existing);
      room(b);
      inPhase(fresh);
      const walls = Object.values(doc().assemblies).filter((a) => a.type === 'wall');
      run({
        type: 'entity.demolish',
        payload: { target: { kind: 'assembly', id: walls[1]!.id }, phaseId: fresh },
      });
      const a = draw(
        'deck',
        [
          [ft(16), 0],
          [ft(28), ft(12)],
        ],
        { name: 'Addition A: deck', params: { height: ft(1.5) } },
      );
      const bOpt = draw(
        'deck',
        [
          [ft(16), 0],
          [ft(34), ft(8)],
        ],
        { name: 'Addition B: long deck', params: { height: ft(1.5) } },
      );
      const set = h.env().ids();
      const oa = h.env().ids();
      const ob = h.env().ids();
      run({
        type: 'option.createSet',
        payload: {
          set: { id: set, name: 'Addition', optionIds: [oa, ob], primaryOptionId: oa },
          options: [
            { id: oa, setId: set, name: 'A: square', description: '12 × 12 ft' },
            { id: ob, setId: set, name: 'B: long', description: '18 × 8 ft' },
          ],
        },
      });
      run({
        type: 'option.assign',
        payload: { target: { kind: 'assembly', id: a.id }, optionId: oa },
      });
      run({
        type: 'option.assign',
        payload: { target: { kind: 'assembly', id: bOpt.id }, optionId: ob },
      });
      void newest;
    },
  },
  {
    id: 'drawings-and-sheets',
    title: 'Plans, elevations and a drawing sheet',
    description:
      'A small house with plan and elevation views already made and laid out on a sheet. Open the Views tab, then Export PDF or DXF; try Auto-dimension and the drafting tools (Line, Region, Note).',
    build: (b) => {
      const { h, run, doc } = b;
      room(b, 0, 0, ft(24), ft(16));
      const ids = h.env().ids;
      const level = Object.keys(doc().levels)[0]!;
      const centre = { x: ft(12), y: ft(8) };
      const views = [
        planViewFor(doc(), level, ids),
        ...(['south', 'east'] as Side[]).map((s) => elevationViewFor(doc(), s, centre, ids)),
      ];
      for (const view of views) run({ type: 'view.create', payload: { view } });
      const parts: ResolvedPart[] = [...h.env().parts.values()];
      const sheet = newSheet(
        doc(),
        arrangeViewports(
          doc(),
          parts,
          (id) => h.resolver.get(id),
          Object.keys(doc().views),
          'arch-d',
          'landscape',
        ),
        ids,
      );
      run({
        type: 'sheet.create',
        payload: { sheet: { ...sheet, titleBlock: { project: 'Drawing example' } } },
      });
    },
  },
];

/** Builds one example project (the document only: examples have no attached files). */
export function buildExample(id: string): ProjectDocument {
  const e = EXAMPLES.find((x) => x.id === id);
  if (!e) throw new Error(`No example '${id}'`);
  const b = createBuilder();
  b.run({ type: 'project.rename', payload: { name: e.title } } as Command);
  e.build(b);
  return b.doc();
}

export type { Assembly };
