export const PIPE_SYSTEMS = ['cold', 'hot', 'drain', 'vent', 'gas'] as const;
export type PipeSystem = (typeof PIPE_SYSTEMS)[number];
/** Cable (`power`: NM-B cable; `low`: data, coax, thermostat) and duct (`supply`, `return`, `exhaust`) systems. */
export const CABLE_SYSTEMS = ['power', 'low', 'conduit'] as const;
export const DUCT_SYSTEMS = ['supply', 'return', 'exhaust'] as const;
export type CableSystem = (typeof CABLE_SYSTEMS)[number];
export type DuctSystem = (typeof DUCT_SYSTEMS)[number];
export type UtilitySystem = PipeSystem | CableSystem | DuctSystem;

/** Nominal pipe sizes, as people say them. */
export const PIPE_SIZES = ['1/2', '3/4', '1', '1-1/4', '1-1/2', '2', '3', '4'] as const;
export type PipeSize = (typeof PIPE_SIZES)[number];

const PLUMBING_KINDS = [
  'toilet',
  'lavatory',
  'kitchenSink',
  'tub',
  'shower',
  'washer',
  'dishwasher',
  'waterHeater',
] as const;
const UTILITY_KINDS = [
  // electrical
  'panel',
  'subpanel',
  'receptacle',
  'gfciReceptacle',
  'outdoorReceptacle',
  'switch',
  'dimmer',
  'ceilingLight',
  'vanityLight',
  'ceilingFan',
  'exteriorLight',
  'smokeAlarm',
  'rangeOutlet',
  'dryerOutlet',
  'disconnect',
  'utilityPole',
  'servicePole',
  'meter',
  'transformer',
  'recessedLight',
  'pendantLight',
  'chandelier',
  'sconce',
  'floodLight',
  'trackLight',
  'underCabinetLight',
  'switch3way',
  // wired and plumbed appliances
  'refrigerator',
  'washerMachine',
  'dryerElectric',
  'electricRange',
  'microwave',
  // HVAC and gas
  'furnace',
  'airHandler',
  'condenser',
  'supplyRegister',
  'ceilingDiffuser',
  'returnGrille',
  'bathFan',
  'rangeHood',
  'thermostat',
  'gasRange',
  'gasDryer',
  'fireplace',
  'gasMeter',
  // water service
  'waterMeter',
  'pressureReducer',
  'waterFilter',
  'waterFilter2',
  'coldManifold6',
  'coldManifold8',
  'coldManifold10',
  'hotManifold8',
  'hotManifold10',
  // low voltage
  'dataJack',
  'coaxJack',
  'mediaPanel',
] as const;
export const FIXTURE_KINDS = [...PLUMBING_KINDS, ...UTILITY_KINDS] as const;
export type FixtureKind = (typeof FIXTURE_KINDS)[number];
type PlumbingKind = (typeof PLUMBING_KINDS)[number];
type UtilityKind = (typeof UTILITY_KINDS)[number];

/** A place on a fixture where a pipe joins, in the fixture's frame (x across, y out from the wall, z up from the floor), mm. */
export interface Connection {
  readonly name: string;
  readonly system: UtilitySystem;
  /** A pipe size ("1/2"), a duct size in inches ("6"), or "" for a cable. */
  readonly size: string;
  /** Many runs may start here (a panel's circuits): it is never "unconnected". */
  readonly multi?: boolean;
  /** The fixture works without it (a condensate drain), so nothing is said when it is left. */
  readonly optional?: boolean;
  /** Airflow through this connection, CFM (registers, equipment). */
  readonly cfm?: number;
  readonly at: { readonly x: number; readonly y: number; readonly z: number };
}

/** An electrical load: what it draws and what circuit it needs. */
export interface Load {
  readonly va: number;
  readonly volts: 120 | 240;
  /** The breaker it needs (a lamp on 15, a kitchen receptacle on 20, a range on 50). */
  readonly amps: 15 | 20 | 30 | 40 | 50;
  /** The cable for that breaker. */
  readonly cable: string;
}

/** Where a kind is found in the toolbar. */
export type FixtureGroup =
  'Plumbing' | 'Electrical' | 'Appliances' | 'HVAC and gas' | 'Low voltage';

export interface FixtureSpec {
  readonly group: FixtureGroup;
  /** Mounting height of the origin above the floor (switches and receptacles are on a wall; lights are on the ceiling), mm. */
  readonly mount?: number;
  readonly load?: Load;
  /** The device itself gives ground-fault protection (a GFCI receptacle), to itself and to what is wired after it. */
  readonly gfci?: boolean;
  /** Water supply fixture units (IPC table E103.3(2), private use), for sizing the supply pipes. */
  readonly wsfu?: number;
  /** Heat output, BTU/h, for sizing the gas pipe that feeds it. */
  readonly btu?: number;
  readonly label: string;
  readonly item: string;
  /** Drainage fixture units (IPC table 709.1, private use). */
  readonly dfu: number;
  readonly connections: readonly Connection[];
  /** What goes with it that is not part of the fixture: traps, stops, supply lines, flanges. */
  readonly hardware: ReadonlyArray<{ readonly item: string; readonly count: number }>;
}

const c = (
  name: string,
  system: UtilitySystem,
  size: string,
  x: number,
  y: number,
  z: number,
  more: Partial<Pick<Connection, 'multi' | 'optional' | 'cfm'>> = {},
): Connection => ({ name, system, size, at: { x, y, z }, ...more });

const STOP = 'plumbing.valve.stop-quarter-turn';
const LINE = 'plumbing.supply.braided-3_8in';

/**
 * Every fixture starts at the middle of its back, against the wall (y = 0) and reaches into the room along +y; the assembly's
 * rotation turns it to face. Drains through the floor are at z = 0 (the pipe goes down from there); drains through the wall are
 * at their rough-in height.
 */
const PLUMBING_FIXTURES: Readonly<Record<PlumbingKind, FixtureSpec>> = {
  toilet: {
    group: 'Plumbing',
    wsfu: 2.5,
    label: 'Toilet',
    item: 'plumbing.fixture.toilet',
    dfu: 3,
    connections: [
      c('Drain', 'drain', '3', 0, 304.8, 0), // 12 in rough-in from the wall
      c('Cold', 'cold', '1/2', -150, 0, 200),
      c('Vent', 'vent', '2', 0, 0, 300),
    ],
    hardware: [
      { item: 'plumbing.flange.closet-3in', count: 1 },
      { item: 'plumbing.wax-ring', count: 1 },
      { item: STOP, count: 1 },
      { item: LINE, count: 1 },
    ],
  },
  lavatory: {
    group: 'Plumbing',
    wsfu: 1,
    label: 'Bathroom sink',
    item: 'plumbing.fixture.lavatory',
    dfu: 1,
    connections: [
      c('Drain', 'drain', '1-1/2', 0, 0, 450),
      c('Cold', 'cold', '1/2', -100, 0, 550),
      c('Hot', 'hot', '1/2', 100, 0, 550),
      c('Vent', 'vent', '1-1/2', 0, 0, 800),
    ],
    hardware: [
      { item: 'plumbing.trap.p-trap-1_5in', count: 1 },
      { item: STOP, count: 2 },
      { item: LINE, count: 2 },
    ],
  },
  kitchenSink: {
    group: 'Plumbing',
    wsfu: 1.4,
    label: 'Kitchen sink',
    item: 'plumbing.fixture.kitchen-sink',
    dfu: 2,
    mount: 650, // the rim sits at counter height, 34-1/2 in
    connections: [
      c('Drain', 'drain', '2', 0, 0, 450),
      c('Cold', 'cold', '1/2', -100, 0, 500),
      c('Hot', 'hot', '1/2', 100, 0, 500),
      c('Vent', 'vent', '1-1/2', 0, 0, 900),
    ],
    hardware: [
      { item: 'plumbing.trap.p-trap-2in', count: 1 },
      { item: STOP, count: 2 },
      { item: LINE, count: 2 },
    ],
  },
  tub: {
    group: 'Plumbing',
    wsfu: 4,
    label: 'Bathtub',
    item: 'plumbing.fixture.tub',
    dfu: 2,
    connections: [
      c('Drain', 'drain', '1-1/2', -650, 300, 0),
      c('Cold', 'cold', '1/2', 650, 0, 600),
      c('Hot', 'hot', '1/2', 750, 0, 600),
      c('Vent', 'vent', '1-1/2', -650, 0, 400),
    ],
    hardware: [{ item: 'plumbing.trap.p-trap-1_5in', count: 1 }],
  },
  shower: {
    group: 'Plumbing',
    wsfu: 2,
    label: 'Shower',
    item: 'plumbing.fixture.shower',
    dfu: 2,
    connections: [
      c('Drain', 'drain', '2', 0, 457, 0),
      c('Cold', 'cold', '1/2', -150, 0, 1100),
      c('Hot', 'hot', '1/2', 150, 0, 1100),
      c('Vent', 'vent', '1-1/2', 0, 0, 400),
    ],
    hardware: [{ item: 'plumbing.trap.p-trap-2in', count: 1 }],
  },
  washer: {
    group: 'Plumbing',
    wsfu: 4,
    label: 'Washing machine box',
    item: 'plumbing.fixture.washer-box',
    dfu: 2,
    connections: [
      c('Drain', 'drain', '2', 0, 0, 900),
      c('Cold', 'cold', '1/2', -100, 0, 1000),
      c('Hot', 'hot', '1/2', 100, 0, 1000),
      c('Vent', 'vent', '1-1/2', 0, 0, 1300),
    ],
    hardware: [{ item: 'plumbing.trap.p-trap-2in', count: 1 }],
  },
  dishwasher: {
    group: 'Plumbing',
    wsfu: 1.5,
    label: 'Dishwasher',
    item: 'plumbing.fixture.dishwasher',
    dfu: 2,
    connections: [c('Drain', 'drain', '1-1/2', 150, 0, 350), c('Hot', 'hot', '1/2', -150, 0, 100)],
    hardware: [
      { item: STOP, count: 1 },
      { item: LINE, count: 1 },
    ],
  },
  waterHeater: {
    group: 'Plumbing',
    label: 'Water heater',
    item: 'plumbing.fixture.water-heater',
    dfu: 0,
    connections: [
      c('Cold in', 'cold', '3/4', -100, 280, 1520),
      c('Hot out', 'hot', '3/4', 100, 280, 1520),
      c('Gas', 'gas', '1/2', 0, 100, 300, { optional: true }),
    ],
    hardware: [
      { item: 'plumbing.gas.flex-connector-1_2in', count: 1 },
      { item: 'plumbing.valve.gas-ball-1_2in', count: 1 },
      { item: 'plumbing.gas.sediment-trap-1_2in', count: 1 },
      { item: 'plumbing.expansion-tank', count: 1 },
      { item: 'plumbing.valve.ball-3_4in', count: 2 },
      { item: LINE, count: 2 },
    ],
  },
};

const L = (va: number, volts: 120 | 240, amps: Load['amps'], cable: string): Load => ({
  va,
  volts,
  amps,
  cable,
});
const NM12 = 'electrical.wire.nm-b-12-2';
const NM14 = 'electrical.wire.nm-b-14-2';
const BOX1 = 'electrical.box.new-work-1gang';
const NUTS = 'electrical.connector.wire-nut-pack';
const CLAMP = 'electrical.connector.nm-clamp';
const PLATE = 'electrical.cover-plate';
const device = (
  label: string,
  item: string,
  mount: number,
  load: Load | undefined,
  hardware: ReadonlyArray<{ item: string; count: number }>,
  more: Partial<FixtureSpec> = {},
): FixtureSpec => ({
  group: 'Electrical',
  label,
  item,
  dfu: 0,
  mount,
  ...(load ? { load } : {}),
  connections: [c('Power', 'power', '', 0, 0, 0)],
  hardware,
  ...more,
});
const wallDevice = (
  label: string,
  item: string,
  mount: number,
  load: Load | undefined,
  more: Partial<FixtureSpec> = {},
): FixtureSpec =>
  device(
    label,
    item,
    mount,
    load,
    [
      { item: BOX1, count: 1 },
      { item: PLATE, count: 1 },
      { item: NUTS, count: 0.03 },
      { item: CLAMP, count: 1 },
    ],
    more,
  );
const CEIL = 2368; // the top of an 8 ft wall, less the fixture

/** A PEX manifold: one 3/4 in inlet at the left end and a 1/2 in outlet for each fixture, along the front. Matches the model in `furnishing/fixtures.ts`. */
const manifold = (ports: number, hot: boolean, width: number, item: string): FixtureSpec => {
  const system = hot ? 'hot' : 'cold';
  const span = width - 160;
  return {
    group: 'Plumbing',
    mount: 1100,
    label: `${hot ? 'Hot' : 'Cold'} water manifold, ${ports} port`,
    item,
    dfu: 0,
    connections: [
      c('Inlet', system, ports > 8 ? '1' : '3/4', -width / 2, 52, 206),
      ...Array.from({ length: ports }, (_, i) =>
        c(`Port ${i + 1}`, system, '1/2', -span / 2 + (span * i) / Math.max(1, ports - 1), 48, 90, {
          optional: true,
        }),
      ),
    ],
    hardware: [],
  };
};

const UTILITY_FIXTURES: Readonly<Record<UtilityKind, FixtureSpec>> = {
  waterMeter: {
    group: 'Plumbing',
    mount: 500,
    label: 'Water meter (where the water comes in)',
    item: 'plumbing.meter.water-3_4',
    dfu: 0,
    connections: [
      c('Street side', 'cold', '3/4', -250, 100, 168, { optional: true }),
      c('House side', 'cold', '3/4', 250, 100, 168),
    ],
    hardware: [],
  },
  pressureReducer: {
    group: 'Plumbing',
    mount: 500,
    label: 'Pressure reducing valve',
    item: 'plumbing.valve.prv-3_4',
    dfu: 0,
    connections: [c('In', 'cold', '3/4', -125, 75, 77), c('Out', 'cold', '3/4', 125, 75, 77)],
    hardware: [],
  },
  waterFilter: {
    group: 'Plumbing',
    mount: 400,
    label: 'Whole-house filter',
    item: 'plumbing.filter.whole-house-20',
    dfu: 0,
    connections: [c('In', 'cold', '3/4', -170, 130, 546), c('Out', 'cold', '3/4', 170, 130, 546)],
    hardware: [
      { item: 'plumbing.filter.cartridge-sediment-20', count: 1 },
      { item: 'plumbing.valve.bypass-3_4', count: 1 },
    ],
  },
  waterFilter2: {
    group: 'Plumbing',
    mount: 400,
    label: 'Two-stage whole-house filter',
    item: 'plumbing.filter.two-stage-20',
    dfu: 0,
    connections: [c('In', 'cold', '3/4', -300, 130, 546), c('Out', 'cold', '3/4', 300, 130, 546)],
    hardware: [
      { item: 'plumbing.filter.cartridge-sediment-20', count: 1 },
      { item: 'plumbing.filter.cartridge-carbon-20', count: 1 },
      { item: 'plumbing.valve.bypass-3_4', count: 1 },
    ],
  },
  coldManifold6: manifold(6, false, 600, 'plumbing.manifold.pex-6port-cold'),
  coldManifold8: manifold(8, false, 760, 'plumbing.manifold.pex-8port-cold'),
  coldManifold10: manifold(10, false, 920, 'plumbing.manifold.pex-10port-cold'),
  hotManifold8: manifold(8, true, 760, 'plumbing.manifold.pex-8port-hot'),
  hotManifold10: manifold(10, true, 920, 'plumbing.manifold.pex-10port-hot'),

  panel: device(
    'Main panel (200 A)',
    'electrical.panel.main-200a',
    // the bottom of the can: 4 ft, so the top breaker is at about 6 ft 3 in, under the 6 ft 7 in the code allows (NEC 240.24)
    1200,
    undefined,
    [
      { item: 'electrical.ground-rod-5_8', count: 2 },
      { item: 'electrical.wire.ground-6-bare', count: 25 },
      { item: 'electrical.arc-fault-label', count: 1 },
    ],
    {
      connections: [
        c('Circuits', 'power', '', 0, 0, 0, { multi: true }),
        c('Feed (from the meter)', 'power', '', 0, 0, 100, { optional: true }),
      ],
    },
  ),
  subpanel: device(
    'Sub panel (100 A)',
    'electrical.panel.sub-100a',
    1200,
    undefined,
    [{ item: 'electrical.arc-fault-label', count: 1 }],
    {
      connections: [
        c('Feed', 'power', '', 0, 0, 100),
        c('Circuits', 'power', '', 0, 0, 0, { multi: true }),
      ],
    },
  ),
  receptacle: wallDevice('Receptacle', 'electrical.outlet.duplex-20a', 406, L(180, 120, 20, NM12)),
  gfciReceptacle: wallDevice(
    'GFCI receptacle',
    'electrical.outlet.gfci-20a',
    1066,
    L(180, 120, 20, NM12),
    {
      gfci: true,
    },
  ),
  outdoorReceptacle: wallDevice(
    'Outdoor receptacle (GFCI)',
    'electrical.outlet.weatherproof-gfci',
    500,
    L(180, 120, 20, NM12),
    { gfci: true },
  ),
  switch: wallDevice('Switch', 'electrical.switch.single-pole', 1220, undefined),
  dimmer: wallDevice('Dimmer', 'electrical.switch.dimmer', 1220, undefined),
  ceilingLight: device(
    'Ceiling light',
    'electrical.light.ceiling-flush',
    CEIL,
    L(60, 120, 15, NM14),
    [
      { item: 'electrical.box.ceiling-4in', count: 1 },
      { item: NUTS, count: 0.03 },
      { item: CLAMP, count: 1 },
    ],
  ),
  vanityLight: device('Vanity light', 'electrical.light.vanity-bar', 1830, L(60, 120, 15, NM14), [
    { item: 'electrical.box.ceiling-4in', count: 1 },
    { item: NUTS, count: 0.03 },
    { item: CLAMP, count: 1 },
  ]),
  ceilingFan: device('Ceiling fan', 'electrical.light.fan-ceiling', 2050, L(135, 120, 15, NM14), [
    { item: 'electrical.box.fan-rated', count: 1 },
    { item: NUTS, count: 0.04 },
    { item: CLAMP, count: 1 },
  ]),
  exteriorLight: device(
    'Exterior light',
    'electrical.light.exterior-wall',
    2100,
    L(40, 120, 15, NM14),
    [
      { item: BOX1, count: 1 },
      { item: NUTS, count: 0.03 },
      { item: CLAMP, count: 1 },
    ],
  ),
  smokeAlarm: device(
    'Smoke and CO alarm',
    'electrical.detector.smoke-co',
    CEIL,
    L(5, 120, 15, NM14),
    [
      { item: 'electrical.box.ceiling-4in', count: 1 },
      { item: NUTS, count: 0.03 },
      { item: CLAMP, count: 1 },
    ],
  ),
  rangeOutlet: device(
    'Range receptacle (50 A)',
    'electrical.outlet.range-50a',
    300,
    L(12000, 240, 50, 'electrical.wire.nm-b-6-3'),
    [
      { item: 'electrical.box.junction-4sq', count: 1 },
      { item: CLAMP, count: 1 },
    ],
  ),
  dryerOutlet: device(
    'Dryer receptacle (30 A)',
    'electrical.outlet.dryer-30a',
    1000,
    L(5000, 240, 30, 'electrical.wire.nm-b-10-3'),
    [
      { item: 'electrical.box.junction-4sq', count: 1 },
      { item: CLAMP, count: 1 },
    ],
  ),
  disconnect: device(
    'AC disconnect (60 A)',
    'hvac.disconnect-60a',
    1220,
    undefined,
    [{ item: CLAMP, count: 2 }],
    {
      connections: [c('Line', 'power', '', 0, 0, 0), c('Load', 'power', '', 0, 0, 150)],
    },
  ),

  utilityPole: {
    group: 'Electrical',
    label: 'Utility pole (with transformer)',
    item: 'electrical.pole.utility-40ft',
    dfu: 0,
    mount: 0,
    connections: [c('Service drop', 'power', '', 0, 0, 9000, { multi: true })],
    hardware: [],
  },
  servicePole: {
    group: 'Electrical',
    label: 'Service pole (6x6 with meter board)',
    item: 'electrical.pole.service-6x6-20ft',
    dfu: 0,
    mount: 0,
    connections: [c('Drop', 'power', '', 0, 0, 5800), c('Down to meter', 'power', '', 0, 0, 1500)],
    hardware: [
      { item: 'electrical.service-mast-2in', count: 1 },
      { item: 'electrical.ground-rod-5_8', count: 2 },
    ],
  },
  meter: {
    group: 'Electrical',
    label: 'Electric meter (200 A socket)',
    item: 'electrical.meter.socket-200a',
    dfu: 0,
    // the middle of the socket is between 4 and 6 ft up; its load wire runs a short way down to the panel
    mount: 1200,
    connections: [
      c('Line (from the utility)', 'power', '', 0, 0, 380),
      c('Load (to the panel)', 'power', '', 0, 0, 40),
    ],
    hardware: [{ item: CLAMP, count: 2 }],
  },
  transformer: {
    group: 'Electrical',
    label: 'Pad-mount transformer (utility)',
    item: 'electrical.transformer.pad-mount',
    dfu: 0,
    mount: 0,
    connections: [c('Secondary', 'power', '', 0, 0, 300, { multi: true })],
    hardware: [],
  },
  recessedLight: device(
    'Recessed light',
    'electrical.light.recessed-led-6in-trim',
    CEIL + 20,
    L(12, 120, 15, NM14),
    [
      { item: CLAMP, count: 1 },
      { item: NUTS, count: 0.02 },
    ],
  ),
  pendantLight: device(
    'Pendant light',
    'electrical.light.pendant',
    CEIL - 430,
    L(40, 120, 15, NM14),
    [
      { item: 'electrical.box.ceiling-4in', count: 1 },
      { item: CLAMP, count: 1 },
      { item: NUTS, count: 0.03 },
    ],
  ),
  chandelier: device(
    'Chandelier',
    'electrical.light.chandelier-6',
    CEIL - 500,
    L(180, 120, 15, NM14),
    [
      { item: 'electrical.box.fan-rated', count: 1 },
      { item: CLAMP, count: 1 },
      { item: NUTS, count: 0.03 },
    ],
  ),
  sconce: device('Wall sconce', 'electrical.light.sconce', 1700, L(40, 120, 15, NM14), [
    { item: BOX1, count: 1 },
    { item: CLAMP, count: 1 },
    { item: NUTS, count: 0.03 },
  ]),
  floodLight: device(
    'Floodlight (exterior)',
    'electrical.light.flood-led',
    2700,
    L(60, 120, 15, NM14),
    [
      { item: BOX1, count: 1 },
      { item: CLAMP, count: 1 },
      { item: NUTS, count: 0.03 },
    ],
  ),
  trackLight: device(
    'Track light (4 ft)',
    'electrical.light.track-4ft',
    CEIL + 220,
    L(60, 120, 15, NM14),
    [
      { item: 'electrical.box.ceiling-4in', count: 1 },
      { item: CLAMP, count: 1 },
    ],
  ),
  underCabinetLight: device(
    'Under-cabinet light',
    'electrical.light.strip-undercab',
    1370,
    L(12, 120, 15, NM14),
    [
      { item: CLAMP, count: 1 },
      { item: NUTS, count: 0.02 },
    ],
  ),
  switch3way: wallDevice('3-way switch', 'electrical.switch.three-way', 1220, undefined),

  refrigerator: {
    group: 'Appliances',
    label: 'Refrigerator (French door)',
    item: 'appliance.fridge-french-36',
    dfu: 0,
    load: L(600, 120, 20, NM12),
    connections: [
      c('Power', 'power', '', 0, -300, 150),
      c('Ice maker water', 'cold', '1/2', 300, -300, 150, { optional: true }),
    ],
    hardware: [{ item: STOP, count: 1 }],
  },
  washerMachine: {
    group: 'Appliances',
    label: 'Washing machine',
    wsfu: 4,
    item: 'appliance.washer-front',
    dfu: 2,
    load: L(500, 120, 20, NM12),
    connections: [
      c('Cold', 'cold', '1/2', -200, -300, 900),
      c('Hot', 'hot', '1/2', -100, -300, 900),
      c('Drain', 'drain', '2', 100, -300, 700),
      c('Power', 'power', '', 250, -300, 100),
    ],
    hardware: [
      { item: STOP, count: 2 },
      { item: LINE, count: 2 },
      { item: 'plumbing.trap.p-trap-2in', count: 1 },
    ],
  },
  dryerElectric: {
    group: 'Appliances',
    label: 'Electric clothes dryer',
    item: 'appliance.dryer-electric',
    dfu: 0,
    load: L(5000, 240, 30, 'electrical.wire.nm-b-10-3'),
    connections: [
      c('Power', 'power', '', 0, -300, 150),
      c('Exhaust', 'exhaust', '4', 0, -300, 900, { cfm: 150 }),
    ],
    hardware: [{ item: 'hvac.vent.wall-cap-4in', count: 1 }],
  },
  electricRange: {
    group: 'Appliances',
    label: 'Electric range',
    item: 'appliance.range-electric',
    dfu: 0,
    load: L(12000, 240, 50, 'electrical.wire.nm-b-6-3'),
    connections: [c('Power', 'power', '', 0, -300, 150)],
    hardware: [],
  },
  microwave: {
    group: 'Appliances',
    label: 'Over-the-range microwave',
    item: 'appliance.microwave-otr-30',
    dfu: 0,
    mount: 1520,
    load: L(1500, 120, 20, NM12),
    connections: [c('Power', 'power', '', 0, -200, 100)],
    hardware: [],
  },

  furnace: {
    group: 'HVAC and gas',
    label: 'Gas furnace',
    item: 'hvac.furnace.gas-80k',
    dfu: 0,
    btu: 80_000,
    load: L(600, 120, 15, NM14),
    connections: [
      c('Supply', 'supply', '10', 0, 350, 1000, { cfm: 1200 }),
      c('Return', 'return', '12', 0, 350, 100, { cfm: 1200 }),
      c('Gas', 'gas', '1/2', 265, 350, 700),
      c('Power', 'power', '', -265, 100, 800),
      c('Thermostat', 'low', '', -265, 100, 600),
    ],
    hardware: [
      { item: 'plumbing.gas.flex-connector-1_2in', count: 1 },
      { item: 'plumbing.valve.gas-ball-1_2in', count: 1 },
      { item: 'plumbing.gas.sediment-trap-1_2in', count: 1 },
      { item: 'hvac.flue.b-vent-4in', count: 2 },
      { item: 'hvac.filter.20x20', count: 2 },
      { item: 'hvac.plenum.supply', count: 1 },
      { item: 'hvac.plenum.return', count: 1 },
      { item: 'hvac.condensate-pump', count: 1 },
    ],
  },
  airHandler: {
    group: 'HVAC and gas',
    label: 'Air handler (heat pump)',
    item: 'hvac.air-handler.3ton',
    dfu: 0,
    load: L(5000, 240, 40, 'electrical.wire.nm-b-6-3'),
    connections: [
      c('Supply', 'supply', '10', 0, 300, 1300, { cfm: 1200 }),
      c('Return', 'return', '12', 0, 300, 100, { cfm: 1200 }),
      c('Power', 'power', '', -265, 100, 800),
      c('Thermostat', 'low', '', -265, 100, 600),
    ],
    hardware: [
      { item: 'hvac.plenum.supply', count: 1 },
      { item: 'hvac.plenum.return', count: 1 },
      { item: 'hvac.filter.20x20', count: 2 },
      { item: 'hvac.condensate-pump', count: 1 },
    ],
  },
  condenser: {
    group: 'HVAC and gas',
    label: 'Condenser (air conditioner)',
    item: 'hvac.ac.condenser-3ton',
    dfu: 0,
    mount: 0,
    load: L(4000, 240, 40, 'electrical.wire.nm-b-6-3'),
    connections: [
      c('Power', 'power', '', 0, 0, 300),
      c('Thermostat', 'low', '', 100, 0, 300, { optional: true }),
    ],
    hardware: [
      { item: 'hvac.pad.condenser', count: 1 },
      { item: 'hvac.coil.evaporator-3ton', count: 1 },
      { item: 'hvac.lineset-3_4-3_8', count: 1 },
      { item: 'hvac.disconnect-60a', count: 1 },
    ],
  },
  supplyRegister: {
    group: 'HVAC and gas',
    label: 'Floor supply register',
    item: 'hvac.register.supply-4x10',
    dfu: 0,
    mount: 0,
    connections: [c('Supply', 'supply', '6', 0, 0, -150, { cfm: 80 })],
    hardware: [{ item: 'hvac.boot.floor-4x10-6', count: 1 }],
  },
  ceilingDiffuser: {
    group: 'HVAC and gas',
    label: 'Ceiling supply diffuser',
    item: 'hvac.register.supply-ceiling-6',
    dfu: 0,
    mount: CEIL,
    connections: [c('Supply', 'supply', '6', 0, 0, 150, { cfm: 80 })],
    hardware: [{ item: 'hvac.boot.ceiling-6', count: 1 }],
  },
  returnGrille: {
    group: 'HVAC and gas',
    label: 'Return air grille',
    item: 'hvac.grille.return-20x20',
    dfu: 0,
    mount: 300,
    connections: [c('Return', 'return', '12', 0, 0, 0, { cfm: 400 })],
    hardware: [{ item: 'hvac.filter.20x20', count: 1 }],
  },
  bathFan: {
    group: 'HVAC and gas',
    label: 'Bath exhaust fan',
    item: 'hvac.fan.bath-80cfm',
    dfu: 0,
    mount: CEIL,
    load: L(60, 120, 15, NM14),
    connections: [
      c('Exhaust', 'exhaust', '4', 0, 0, 150, { cfm: 80 }),
      c('Power', 'power', '', 100, 0, 0),
    ],
    hardware: [{ item: 'hvac.vent.wall-cap-4in', count: 1 }],
  },
  rangeHood: {
    group: 'HVAC and gas',
    label: 'Range hood',
    item: 'hvac.fan.range-hood',
    dfu: 0,
    mount: 1830,
    load: L(200, 120, 15, NM14),
    connections: [
      c('Exhaust', 'exhaust', '6', 0, 250, 300, { cfm: 300 }),
      c('Power', 'power', '', 200, 0, 0),
    ],
    hardware: [{ item: 'hvac.vent.wall-cap-4in', count: 1 }],
  },
  thermostat: {
    group: 'HVAC and gas',
    label: 'Thermostat',
    item: 'electrical.thermostat',
    dfu: 0,
    mount: 1450,
    connections: [c('Wire', 'low', '', 0, 0, 0)],
    hardware: [{ item: 'electrical.low-voltage.box-ring', count: 1 }],
  },
  gasRange: {
    group: 'HVAC and gas',
    label: 'Gas range',
    item: 'appliance.range-gas',
    dfu: 0,
    btu: 65_000,
    load: L(360, 120, 20, NM12),
    connections: [c('Gas', 'gas', '1/2', 300, 0, 100), c('Power', 'power', '', -300, 0, 100)],
    hardware: [
      { item: 'plumbing.gas.flex-connector-1_2in', count: 1 },
      { item: 'plumbing.valve.gas-ball-1_2in', count: 1 },
      { item: 'plumbing.gas.sediment-trap-1_2in', count: 1 },
    ],
  },
  gasDryer: {
    group: 'HVAC and gas',
    label: 'Gas dryer',
    item: 'appliance.dryer-gas',
    dfu: 0,
    btu: 22_000,
    load: L(400, 120, 20, NM12),
    connections: [
      c('Gas', 'gas', '1/2', 300, 0, 100),
      c('Power', 'power', '', -300, 0, 100),
      c('Exhaust', 'exhaust', '4', 0, 0, 450, { cfm: 150 }),
    ],
    hardware: [
      { item: 'plumbing.gas.flex-connector-1_2in', count: 1 },
      { item: 'plumbing.valve.gas-ball-1_2in', count: 1 },
      { item: 'plumbing.gas.sediment-trap-1_2in', count: 1 },
      { item: 'hvac.vent.wall-cap-4in', count: 1 },
    ],
  },
  fireplace: {
    group: 'HVAC and gas',
    label: 'Gas fireplace',
    item: 'appliance.fireplace-gas',
    dfu: 0,
    btu: 30_000,
    load: L(100, 120, 15, NM14),
    connections: [c('Gas', 'gas', '1/2', 200, 0, 100), c('Power', 'power', '', -200, 0, 100)],
    hardware: [
      { item: 'plumbing.gas.flex-connector-1_2in', count: 1 },
      { item: 'plumbing.valve.gas-ball-1_2in', count: 1 },
      { item: 'plumbing.gas.sediment-trap-1_2in', count: 1 },
      { item: 'hvac.flue.b-vent-4in', count: 3 },
    ],
  },

  gasMeter: {
    group: 'HVAC and gas',
    label: 'Gas meter set',
    item: 'plumbing.gas.regulator-meter-set',
    dfu: 0,
    mount: 600,
    connections: [c('Gas out', 'gas', '1', 0, 0, 300, { multi: true })],
    hardware: [{ item: 'plumbing.valve.gas-ball-3_4in', count: 1 }],
  },

  dataJack: {
    group: 'Low voltage',
    label: 'Data jack (Cat 6)',
    item: 'electrical.low-voltage.jack-cat6',
    dfu: 0,
    mount: 406,
    connections: [c('Data', 'low', '', 0, 0, 0)],
    hardware: [
      { item: 'electrical.low-voltage.box-ring', count: 1 },
      { item: PLATE, count: 1 },
    ],
  },
  coaxJack: {
    group: 'Low voltage',
    label: 'Coax jack (RG6)',
    item: 'electrical.low-voltage.coax-plate',
    dfu: 0,
    mount: 406,
    connections: [c('Coax', 'low', '', 0, 0, 0)],
    hardware: [{ item: 'electrical.low-voltage.box-ring', count: 1 }],
  },
  mediaPanel: {
    group: 'Low voltage',
    label: 'Structured media panel',
    item: 'electrical.low-voltage.panel',
    dfu: 0,
    mount: 1500,
    load: L(30, 120, 15, NM14),
    connections: [
      c('Runs', 'low', '', 0, 0, 0, { multi: true }),
      c('Power', 'power', '', 150, 0, 0),
    ],
    hardware: [],
  },
};

export const FIXTURES: Readonly<Record<FixtureKind, FixtureSpec>> = {
  ...PLUMBING_FIXTURES,
  ...UTILITY_FIXTURES,
};

export const PIPE_COLORS: Readonly<Record<UtilitySystem, number>> = {
  cold: 0x2f6fd6,
  hot: 0xcc3333,
  drain: 0x555555,
  vent: 0x9a9a9a,
  gas: 0xe0b020,
  power: 0xe07a30,
  low: 0x3aa860,
  conduit: 0x9aa0a6,
  supply: 0x4aa3d8,
  return: 0xa0522d,
  exhaust: 0x8a8a8a,
};

const SUFFIX: Readonly<Record<PipeSize, string>> = {
  '1/2': '1_2in',
  '3/4': '3_4in',
  '1': '1in',
  '1-1/4': '1_25in',
  '1-1/2': '1_5in',
  '2': '2in',
  '3': '3in',
  '4': '4in',
};

/** The catalog items that make up a pipe of this system and size, or what is missing. */
export function pipeItems(
  system: PipeSystem,
  size: PipeSize,
): { pipe: string; elbow: string; elbow45: string; tee: string; clamp: string | null } {
  const s = SUFFIX[size];
  if (system === 'gas')
    return {
      pipe: `plumbing.pipe.gas-black-${s}`,
      elbow: `plumbing.fitting.gas-elbow-${s}`,
      elbow45: `plumbing.fitting.gas-elbow-${s}`,
      tee: `plumbing.fitting.gas-tee-${s}`,
      clamp: null,
    };
  if (system === 'drain' || system === 'vent')
    return {
      pipe: `plumbing.pipe.abs-${s}`,
      elbow: `plumbing.fitting.dwv-elbow-${s}`,
      elbow45: `plumbing.fitting.dwv-elbow45-${s}`,
      tee: `plumbing.fitting.dwv-tee-${s}`,
      clamp: null,
    };
  const color = system === 'hot' ? 'red' : 'blue';
  return {
    pipe: size === '1' ? 'plumbing.pipe.pex-1in' : `plumbing.pipe.pex-${s}-${color}`,
    elbow: `plumbing.fitting.pex-elbow-${s}`,
    elbow45: `plumbing.fitting.pex-elbow-${s}`,
    tee: `plumbing.fitting.pex-tee-${s}`,
    clamp: `plumbing.fitting.pex-clamp-${s}`,
  };
}

/** Most drainage fixture units a horizontal drain of each size may carry (IPC table 710.1(1)). */
export const DRAIN_CAPACITY: Readonly<Partial<Record<PipeSize, number>>> = {
  '1-1/2': 3,
  '2': 6,
  '3': 20,
  '4': 160,
};

/** The least a drain from a toilet may be: 3 in. */
export const MIN_TOILET_DRAIN: PipeSize = '3';
/** The steepest-needed fall: a quarter inch a foot. */
export const DRAIN_SLOPE = 1 / 48;

/**
 * The most a gas pipe of each size carries, MBH (1,000 BTU/h), for natural gas at half a PSI and 0.5 in w.c. drop (IFGC table 402.4(2),
 * schedule 40 black iron), by length in feet.
 */
export const GAS_CAPACITY: Readonly<
  Partial<Record<PipeSize, ReadonlyArray<readonly [number, number]>>>
> = {
  '1/2': [
    [10, 175],
    [20, 120],
    [30, 97],
    [40, 82],
    [50, 73],
    [60, 66],
    [80, 57],
    [100, 50],
  ],
  '3/4': [
    [10, 360],
    [20, 250],
    [30, 200],
    [40, 170],
    [50, 151],
    [60, 138],
    [80, 118],
    [100, 103],
  ],
  '1': [
    [10, 680],
    [20, 465],
    [30, 375],
    [40, 320],
    [50, 285],
    [60, 260],
    [80, 220],
    [100, 195],
  ],
  '1-1/4': [
    [10, 1400],
    [20, 950],
    [30, 770],
    [40, 660],
    [50, 580],
    [60, 530],
    [80, 460],
    [100, 400],
  ],
};

/** MBH a gas pipe of this size and length (mm) can carry, or `null` for a size that is not a gas size. */
export function gasCapacity(size: PipeSize, lengthMm: number): number | null {
  const table = GAS_CAPACITY[size];
  if (!table) return null;
  const ft = lengthMm / 304.8;
  const row = table.find(([l]) => ft <= l) ?? table[table.length - 1]!;
  return row[1];
}

/** Round duct sizes in inches, and the airflow each carries at 0.1 in w.c. per 100 ft (metal; flex is derated). */
export const DUCT_SIZES = ['4', '6', '8', '10', '12'] as const;
export type DuctSize = (typeof DUCT_SIZES)[number];
export const DUCT_CAPACITY: Readonly<Record<DuctSize, number>> = {
  '4': 40,
  '6': 100,
  '8': 200,
  '10': 370,
  '12': 600,
};

/** Airflow a duct carries at 0.1 in w.c. per 100 ft: flex is derated for its ribs and sag. */
export const ductCapacity = (size: DuctSize, style: 'flex' | 'metal'): number =>
  DUCT_CAPACITY[size] * (style === 'flex' ? 0.85 : 1);

/** NM-B ampacity by gauge (NEC 334.80, 60 °C column), and resistance in ohms per 1,000 ft of copper. */
/** The jacket colour of NM-B cable by gauge (NEC 334.116 and the colour code makers use): 14 AWG white, 12 yellow, 10 orange, 8 and 6 black. */
export const NM_JACKET: Readonly<Record<string, string>> = {
  '14': 'white',
  '12': 'yellow',
  '10': 'orange',
  '8': 'black',
  '6': 'black',
};
/** Gauges from the lightest to the heaviest. */
export const GAUGE_ORDER: readonly string[] = ['14', '12', '10', '8', '6'];

/** What a cable item is: its gauge, the most amps it may carry (NEC 334.80, the 60 degree column) and the colour of its jacket; `null` for anything that is not NM-B. */
export function cableFacts(
  cableId: string,
): { gauge: string; amps: number; jacket: string; label: string } | null {
  const m = /nm-b-(\d+)-(\d)/.exec(cableId);
  const g = m?.[1];
  const w = g ? WIRE[g] : undefined;
  if (!m || !g || !w) return null;
  return {
    gauge: g,
    amps: w.amps,
    jacket: NM_JACKET[g] ?? 'black',
    label: `${g}/${m[2]} (${NM_JACKET[g] ?? 'black'} jacket)`,
  };
}

/** The lightest gauge that may carry a breaker of this size. */
export const gaugeFor = (breakerAmps: number): string | null =>
  GAUGE_ORDER.find((g) => (WIRE[g]?.amps ?? 0) >= breakerAmps) ?? null;

/** The rating of the receptacle each receptacle kind is: the breaker it may be on. */
export const RECEPTACLE_RATING: Readonly<Partial<Record<string, 15 | 20>>> = {
  receptacle: 20,
  gfciReceptacle: 20,
  outdoorReceptacle: 20,
};

export const WIRE: Readonly<Record<string, { amps: number; ohms: number }>> = {
  '14': { amps: 15, ohms: 3.07 },
  '12': { amps: 20, ohms: 1.93 },
  '10': { amps: 30, ohms: 1.21 },
  '8': { amps: 40, ohms: 0.764 },
  '6': { amps: 55, ohms: 0.491 },
};

/**
 * The most water supply fixture units a supply pipe of each size serves (a run at 40 psi, 100 ft, IPC appendix E, rounded down): a 1/2 in branch
 * feeds two or three fixtures, 3/4 in a bathroom group or two, and 1 in a small house.
 */
export const SUPPLY_CAPACITY: Readonly<Partial<Record<PipeSize, number>>> = {
  '1/2': 4,
  '3/4': 14,
  '1': 30,
  '1-1/4': 65,
};
