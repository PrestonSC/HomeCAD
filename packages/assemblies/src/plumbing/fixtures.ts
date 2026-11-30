export const PIPE_SYSTEMS = ['cold', 'hot', 'drain', 'vent'] as const;
export type PipeSystem = (typeof PIPE_SYSTEMS)[number];

/** Nominal pipe sizes, as people say them. */
export const PIPE_SIZES = ['1/2', '3/4', '1', '1-1/2', '2', '3', '4'] as const;
export type PipeSize = (typeof PIPE_SIZES)[number];

export const FIXTURE_KINDS = [
  'toilet',
  'lavatory',
  'kitchenSink',
  'tub',
  'shower',
  'washer',
  'dishwasher',
  'waterHeater',
] as const;
export type FixtureKind = (typeof FIXTURE_KINDS)[number];

/** A place on a fixture where a pipe joins, in the fixture's frame (x across, y out from the wall, z up from the floor), mm. */
export interface Connection {
  readonly name: string;
  readonly system: PipeSystem;
  readonly size: PipeSize;
  readonly at: { readonly x: number; readonly y: number; readonly z: number };
}

export interface FixtureSpec {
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
  system: PipeSystem,
  size: PipeSize,
  x: number,
  y: number,
  z: number,
): Connection => ({ name, system, size, at: { x, y, z } });

const STOP = 'plumbing.valve.stop-quarter-turn';
const LINE = 'plumbing.supply.braided-3_8in';

/**
 * Every fixture starts at the middle of its back, against the wall (y = 0) and reaches into the room along +y; the assembly's
 * rotation turns it to face. Drains through the floor are at z = 0 (the pipe goes down from there); drains through the wall are
 * at their rough-in height.
 */
export const FIXTURES: Readonly<Record<FixtureKind, FixtureSpec>> = {
  toilet: {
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
    label: 'Kitchen sink',
    item: 'plumbing.fixture.kitchen-sink',
    dfu: 2,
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
    label: 'Water heater',
    item: 'plumbing.fixture.water-heater',
    dfu: 0,
    connections: [
      c('Cold in', 'cold', '3/4', -100, 280, 1520),
      c('Hot out', 'hot', '3/4', 100, 280, 1520),
    ],
    hardware: [
      { item: 'plumbing.expansion-tank', count: 1 },
      { item: 'plumbing.valve.ball-3_4in', count: 2 },
      { item: LINE, count: 2 },
    ],
  },
};

export const PIPE_COLORS: Readonly<Record<PipeSystem, number>> = {
  cold: 0x2f6fd6,
  hot: 0xcc3333,
  drain: 0x555555,
  vent: 0x9a9a9a,
};

const SUFFIX: Readonly<Record<PipeSize, string>> = {
  '1/2': '1_2in',
  '3/4': '3_4in',
  '1': '1in',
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
