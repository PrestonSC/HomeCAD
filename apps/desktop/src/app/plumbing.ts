import {
  DRAIN_CAPACITY,
  FIXTURES,
  PIPE_SIZES,
  worldTransformOf,
  type FixtureKind,
  type PipeSize,
  type RouteBox,
  type UtilitySystem,
} from '@homecad/assemblies';
import { transformPoint, type Assembly, type ProjectDocument, type Vec3 } from '@homecad/core';
import { CeilingFixtureParams, WallBoxParams, isLowVoltage } from '@homecad/assemblies';

/** A place on a fixture in the world where a pipe joins. */
export interface WorldConnection {
  readonly fixtureId: string;
  readonly fixtureKind: FixtureKind;
  readonly name: string;
  readonly system: UtilitySystem;
  readonly size: string;
  readonly pos: Vec3;
  readonly dfu: number;
  /** Water supply fixture units of the fixture. */
  readonly wsfu: number;
  readonly multi: boolean;
  readonly optional: boolean;
  readonly cfm: number;
  /** Heat the fixture burns, BTU/h (gas appliances). */
  readonly btu: number;
}

const kindOf = (a: Assembly): FixtureKind | null => {
  const k = (a.params as { kind?: string }).kind;
  return a.type === 'fixture' && k !== undefined && k in FIXTURES ? (k as FixtureKind) : null;
};

/** Every connection of every fixture, where it is in the world. */
export function connectionsOf(doc: ProjectDocument): WorldConnection[] {
  const out: WorldConnection[] = [];
  for (const a of Object.values(doc.assemblies)) {
    // a light on a ceiling is where a power cable ends too
    if (a.type === 'ceilingFixture') {
      const r = CeilingFixtureParams.safeParse(a.params);
      if (!r.success) continue;
      const as: FixtureKind =
        r.data.kind === 'flush'
          ? 'ceilingLight'
          : r.data.kind === 'pendant'
            ? 'pendantLight'
            : r.data.kind === 'chandelier'
              ? 'chandelier'
              : r.data.kind === 'fan'
                ? 'ceilingFan'
                : 'recessedLight';
      out.push({
        fixtureId: a.id,
        fixtureKind: as,
        name: 'Power',
        system: 'power',
        size: '',
        // above the drywall, in the joist bay, where the cable comes in
        pos: transformPoint(worldTransformOf(doc, a), { x: r.data.x, y: r.data.y, z: 30 }),
        dfu: 0,
        wsfu: 0,
        multi: false,
        optional: false,
        cfm: 0,
        btu: 0,
      });
      continue;
    }
    // a box with devices in it is a place a power cable ends: it behaves as the device in it (a receptacle, a GFCI, a switch)
    if (a.type === 'wallBox') {
      const r = WallBoxParams.safeParse(a.params);
      const devs = r.success ? r.data.devices.filter((d) => d.kind !== 'blank') : [];
      if (!r.success || devs.length === 0) continue;
      const world = worldTransformOf(doc, a);
      const at = transformPoint(world, { x: r.data.offset, y: 0, z: r.data.height });
      const mk = (as: FixtureKind, name: string, system: 'power' | 'low'): void => {
        out.push({
          fixtureId: a.id,
          fixtureKind: as,
          name,
          system,
          size: '',
          // behind the box, on the wall's centre line, where the cable comes in
          pos: at,
          dfu: 0,
          wsfu: 0,
          multi: false,
          optional: false,
          cfm: 0,
          btu: 0,
        });
      };
      const power = devs.filter((d) => !isLowVoltage(d.kind));
      if (power.length > 0)
        mk(
          power.some((d) => d.kind === 'gfci')
            ? 'gfciReceptacle'
            : power.some((d) => d.kind === 'duplex')
              ? 'receptacle'
              : power.some((d) => d.kind === 'dimmer')
                ? 'dimmer'
                : power.some((d) => d.kind === 'switch3way')
                  ? 'switch3way'
                  : 'switch',
          'Power',
          'power',
        );
      // data and coax jacks are low-voltage: Cat 6 and coax come to the box
      if (devs.some((d) => isLowVoltage(d.kind)))
        mk(
          devs.some((d) => d.kind === 'coax') && !devs.some((d) => d.kind !== 'coax')
            ? 'coaxJack'
            : 'dataJack',
          'Data',
          'low',
        );
      continue;
    }
    const kind = kindOf(a);
    if (!kind) continue;
    const world = worldTransformOf(doc, a);
    const raise = Number((a.params as { raise?: number }).raise ?? 0);
    const spec = FIXTURES[kind];
    for (const c of spec.connections)
      out.push({
        fixtureId: a.id,
        fixtureKind: kind,
        name: c.name,
        system: c.system,
        size: c.size,
        pos: transformPoint(world, { x: c.at.x, y: c.at.y, z: c.at.z + raise }),
        dfu: spec.dfu,
        wsfu: spec.wsfu ?? 0,
        multi: c.multi ?? false,
        optional: c.optional ?? false,
        cfm: c.cfm ?? 0,
        btu: spec.btu ?? 0,
      });
  }
  return out;
}

/** A pipe run as a list of points in the world. */
export function worldPoints(doc: ProjectDocument, run: Assembly): Vec3[] {
  const world = worldTransformOf(doc, run);
  const pts = (run.params as { points?: Vec3[] }).points ?? [];
  return pts.map((p) => transformPoint(world, p));
}

/** Boxes round the fixtures, for a route to keep clear of (all but the ones it starts or ends at). */
export function fixtureBoxes(
  doc: ProjectDocument,
  sizeOf: (itemId: string) => { x: number; y: number; z: number } | undefined,
  skip: ReadonlySet<string> = new Set(),
): RouteBox[] {
  const out: RouteBox[] = [];
  for (const a of Object.values(doc.assemblies)) {
    const kind = kindOf(a);
    if (!kind || skip.has(a.id)) continue;
    const size = sizeOf(FIXTURES[kind].item);
    if (!size) continue;
    const world = worldTransformOf(doc, a);
    const raise = Number((a.params as { raise?: number }).raise ?? 0);
    const corners: Vec3[] = [];
    for (const x of [-size.x / 2, size.x / 2])
      for (const y of [0, size.y])
        for (const z of [raise, raise + size.z]) corners.push(transformPoint(world, { x, y, z }));
    out.push({
      min: {
        x: Math.min(...corners.map((c) => c.x)),
        y: Math.min(...corners.map((c) => c.y)),
        z: Math.min(...corners.map((c) => c.z)),
      },
      max: {
        x: Math.max(...corners.map((c) => c.x)),
        y: Math.max(...corners.map((c) => c.y)),
        z: Math.max(...corners.map((c) => c.z)),
      },
    });
  }
  return out;
}

/** The smallest drain size that carries `dfu` fixture units and is at least `least`. */
export function drainSizeFor(dfu: number, least: PipeSize): PipeSize {
  const from = Math.max(PIPE_SIZES.indexOf(least), PIPE_SIZES.indexOf('1-1/2'));
  for (const s of PIPE_SIZES.slice(from)) {
    const cap = DRAIN_CAPACITY[s];
    if (cap !== undefined && cap >= dfu) return s;
  }
  return '4';
}

const WORDS: Readonly<Record<UtilitySystem, string>> = {
  drain: 'a drain',
  vent: 'a vent',
  hot: 'hot water',
  cold: 'cold water',
  gas: 'gas',
  power: 'power (a cable)',
  low: 'a low-voltage cable',
  conduit: 'conduit',
  supply: 'supply air (a duct)',
  return: 'return air (a duct)',
  exhaust: 'an exhaust duct',
};

const NEAR = 200; // mm: a pipe end this close to a connection is joined to it

/**
 * Checks across the plumbing: a fixture with no supply, drain or vent joined to it. A connection is joined when the end of a pipe run of
 * its system is within 8 in of it (or any point of the run, for a vent that joins a stack part way).
 */
export function plumbingProblems(doc: ProjectDocument): Array<{
  severity: 'warning';
  code: string;
  message: string;
  entityId: string;
}> {
  const conns = connectionsOf(doc);
  if (conns.length === 0) return [];
  const runs = Object.values(doc.assemblies)
    .filter((a) => a.type === 'pipeRun' || a.type === 'cableRun' || a.type === 'ductRun')
    .map((a) => ({
      system: (a.params as { system?: UtilitySystem }).system,
      pts: worldPoints(doc, a),
    }));
  const out: ReturnType<typeof plumbingProblems> = [];
  for (const c of conns) {
    if (c.multi || c.optional) continue;
    const joined = runs.some(
      (r) =>
        r.system === c.system &&
        r.pts.some((p) => Math.hypot(p.x - c.pos.x, p.y - c.pos.y, p.z - c.pos.z) < NEAR),
    );
    if (joined) continue;
    const word = WORDS[c.system];
    const fixture = doc.assemblies[c.fixtureId];
    out.push({
      severity: 'warning',
      code: c.system === 'vent' ? 'FIXTURE_NO_VENT' : 'FIXTURE_UNCONNECTED',
      message: `${fixture?.name ?? FIXTURES[c.fixtureKind].label} has no pipe for ${word} (${c.name})`,
      entityId: c.fixtureId,
    });
  }
  return out;
}

const inches = (size: string): number => {
  const [a, b] = size.split('-');
  const frac = (t: string): number => {
    const [n, d] = t.split('/');
    return d ? Number(n) / Number(d) : Number(n);
  };
  return b ? frac(a!) + frac(b) : frac(a!);
};

/** A vent must be at least half the diameter of the drain it serves (IPC 916.2), and not under 1-1/4 in. */
export function ventSizeProblems(doc: ProjectDocument): Array<{
  severity: 'warning';
  code: string;
  message: string;
  entityId: string;
}> {
  const runs = Object.values(doc.assemblies).filter((a) => a.type === 'pipeRun');
  const out: ReturnType<typeof ventSizeProblems> = [];
  for (const v of runs) {
    const vp = v.params as { system?: string; size?: string; from?: string | null };
    if (vp.system !== 'vent' || !vp.from || !vp.size) continue;
    const drain = runs.find((d) => {
      const dp = d.params as { system?: string; from?: string | null };
      return dp.system === 'drain' && dp.from === vp.from;
    });
    const dsize = (drain?.params as { size?: string } | undefined)?.size;
    if (dsize && inches(vp.size) < inches(dsize) / 2 - 1e-6)
      out.push({
        severity: 'warning',
        code: 'PIPE_VENT_SMALL_FOR_DRAIN',
        message: `${v.name} is ${vp.size}" and the ${dsize}" drain it serves needs a vent of at least ${(inches(dsize) / 2).toFixed(2).replace(/\.?0+$/, '')}" (half its size)`,
        entityId: v.id,
      });
  }
  return out;
}
