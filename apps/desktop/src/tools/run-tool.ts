import {
  ductCapacity,
  DUCT_SIZES,
  FIXTURES,
  PIPE_COLORS,
  routePipe,
  worldTransformOf,
  joinRoutes,
  type DuctSize,
  type FixtureKind,
  type PipeSize,
  type UtilitySystem,
} from '@homecad/assemblies';
import {
  transformPoint,
  type Assembly,
  type Command,
  type ProjectDocument,
  type Vec3,
} from '@homecad/core';
import {
  connectionsOf,
  drainSizeFor,
  fixtureBoxes,
  worldPoints,
  type WorldConnection,
} from '../app/plumbing';
import { crossingsOf, RUN_OD } from '../app/penetrations';
import { travellersIn } from '../app/utilities';
import type { Entry, Expected } from './numeric-entry';
import {
  err,
  type PointerInput,
  type Preview,
  type Tool,
  type ToolEnv,
  type ToolStep,
} from './tool';

export type RunMode =
  | 'pipe-cold'
  | 'pipe-hot'
  | 'pipe-drain'
  | 'pipe-vent'
  | 'pipe-gas'
  | 'cable-power'
  | 'cable-low'
  | 'cable-conduit'
  | 'duct-supply'
  | 'duct-return'
  | 'duct-exhaust';
export const RUN_NAMES: Readonly<Record<RunMode, string>> = {
  'pipe-cold': 'Cold water pipe',
  'pipe-hot': 'Hot water pipe',
  'pipe-drain': 'Drain pipe',
  'pipe-vent': 'Vent pipe',
  'pipe-gas': 'Gas pipe',
  'cable-power': 'Electrical cable',
  'cable-low': 'Low-voltage cable',
  'cable-conduit': 'Conduit',
  'duct-supply': 'Supply duct',
  'duct-return': 'Return duct',
  'duct-exhaust': 'Exhaust duct',
};
export const isRunTool = (id: string): id is RunMode => id in RUN_NAMES;
const systemOf = (id: RunMode): UtilitySystem => id.slice(id.indexOf('-') + 1) as UtilitySystem;
const familyOf = (id: RunMode): 'pipe' | 'cable' | 'duct' =>
  id.slice(0, id.indexOf('-')) as 'pipe' | 'cable' | 'duct';

/** How close, in plan, a click must be to a connection or a pipe to join it. */
const SNAP = 450;
/** Outside diameters, mm, for drawing the proposed route. */
const OD: Readonly<Record<string, number>> = {
  '1/2': 16,
  '3/4': 22,
  '1': 28,
  '1-1/4': 35,
  '1-1/2': 48,
  '2': 60,
  '3': 89,
  '4': 114,
  '6': 152,
  '8': 203,
  '10': 254,
  '12': 305,
};
/** The low-voltage cable a kind of device takes. */
const LOW_CABLE: Partial<Record<FixtureKind, string>> = {
  dataJack: 'electrical.wire.cat6',
  coaxJack: 'electrical.wire.coax-rg6',
  thermostat: 'electrical.wire.thermostat-18-5',
  furnace: 'electrical.wire.thermostat-18-5',
  airHandler: 'electrical.wire.thermostat-18-5',
  condenser: 'electrical.wire.thermostat-18-5',
};
const NM_ORDER = [
  'electrical.wire.nm-b-14-2',
  'electrical.wire.nm-b-12-2',
  'electrical.wire.nm-b-10-3',
  'electrical.wire.nm-b-6-3',
];

interface Target {
  readonly pos: Vec3;
  readonly fixtureId: string | null;
  readonly conn: WorldConnection | null;
  /** Joined to the side of an existing pipe, not to a fixture. */
  readonly tee: { readonly runId: string } | null;
}

/**
 * Draws a pipe (P14-08). Click a fixture connection of the pipe's kind (they are marked), then click another connection, a stack, or
 * any point: the tool proposes a route, see-through, with square turns and the right fall for a drain. Clicking a connection or a pipe
 * finishes it; clicking anywhere else fixes the route to that point and carries on from there. Enter finishes where the route has got to,
 * Escape steps back a point (or cancels). The whole run is one undo step.
 */
export class RunTool implements Tool {
  readonly id: RunMode;
  readonly name: string;
  private readonly system: UtilitySystem;
  /** The connections a run of this system joins (conduit goes to power connections). */
  private readonly connectsTo: UtilitySystem;
  private readonly family: 'pipe' | 'cable' | 'duct';
  /** Points fixed so far (the first is the connection it started at). */
  private path: Vec3[] = [];
  /** How long the path was before each waypoint was added, for stepping back. */
  private marks: number[] = [];
  private start: Target | null = null;
  private cursor: Vec3 | null = null;

  constructor(
    private readonly env: ToolEnv,
    id: RunMode,
  ) {
    this.id = id;
    this.name = RUN_NAMES[id];
    this.system = systemOf(id);
    this.family = familyOf(id);
    // conduit joins the same boxes and panels a power cable does
    this.connectsTo = this.system === 'conduit' ? 'power' : this.system;
  }

  private what(): string {
    return {
      cold: 'cold water',
      hot: 'hot water',
      drain: 'drain',
      vent: 'vent',
      gas: 'gas',
      power: 'power',
      conduit: 'power (box or panel)',
      low: 'low-voltage',
      supply: 'supply air',
      return: 'return air',
      exhaust: 'exhaust',
    }[this.system];
  }
  prompt(): string {
    if (this.path.length === 0)
      return `${this.name}: click a ${this.what()} connection (they are marked; place a fixture or device first)`;
    return `${this.name}: click a connection${this.family === 'cable' ? '' : ' or run'} to finish, or click anywhere to turn there and carry on (Enter to stop here, Esc to step back)`;
  }
  expects(): Expected | null {
    return null;
  }
  anchor(): Vec3 | null {
    return this.path.at(-1) ?? null;
  }

  // ── what is under the cursor ──
  private connections(): WorldConnection[] {
    return connectionsOf(this.env.doc).filter((c) => c.system === this.connectsTo);
  }
  /** The line of sight under the cursor, so a connection can be grabbed where it is on screen, whatever height it is at. */
  private hoverRay: { origin: Vec3; direction: Vec3 } | null = null;
  /** How far a connection is from the cursor: across the line of sight when there is one (nearer the camera, a wider reach), else in plan. */
  private reach(c: Vec3, p: Vec3): { d: number; limit: number } {
    const ray = this.hoverRay;
    if (!ray) return { d: Math.hypot(c.x - p.x, c.y - p.y), limit: SNAP };
    const w = { x: c.x - ray.origin.x, y: c.y - ray.origin.y, z: c.z - ray.origin.z };
    const t = w.x * ray.direction.x + w.y * ray.direction.y + w.z * ray.direction.z;
    if (t <= 0) return { d: Infinity, limit: 0 };
    const q = {
      x: ray.origin.x + ray.direction.x * t,
      y: ray.origin.y + ray.direction.y * t,
      z: ray.origin.z + ray.direction.z * t,
    };
    // about 28 px of the screen, at the connection's distance
    return { d: Math.hypot(c.x - q.x, c.y - q.y, c.z - q.z), limit: Math.max(120, t * 0.035) };
  }
  private nearTarget(p: Vec3): Target | null {
    let best: { t: Target; d: number } | null = null;
    for (const c of this.connections()) {
      if (
        this.start?.conn &&
        c.fixtureId === this.start.conn.fixtureId &&
        c.name === this.start.conn.name
      )
        continue;
      const { d, limit } = this.reach(c.pos, p);
      // the closest one wins, measured against how far each may reach
      if (d < limit && (!best || d < best.d))
        best = { t: { pos: c.pos, fixtureId: c.fixtureId, conn: c, tee: null }, d };
    }
    if (best) return best.t;
    // the side of a pipe of the same kind, to branch from it
    for (const a of Object.values(this.env.doc.assemblies)) {
      if (
        a.type !==
          (this.family === 'pipe' ? 'pipeRun' : this.family === 'duct' ? 'ductRun' : '-') ||
        (a.params as { system?: string }).system !== this.system
      )
        continue;
      const pts = worldPoints(this.env.doc, a);
      for (let i = 0; i + 1 < pts.length; i++) {
        const q = closest(pts[i]!, pts[i + 1]!, p);
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < SNAP / 2 && (!best || d < best.d))
          best = { t: { pos: q, fixtureId: null, conn: null, tee: { runId: a.id } }, d };
      }
    }
    return best?.t ?? null;
  }

  private obstacles() {
    const skip = new Set<string>();
    if (this.start?.fixtureId) skip.add(this.start.fixtureId);
    return fixtureBoxes(this.env.doc, (id) => this.env.resolver.get(id)?.unit?.size, skip);
  }

  /** The route from the last fixed point to where the cursor (or a target) is. */
  private routeTo(
    target: Target | null,
    p: Vec3,
  ): { points: Vec3[]; reachable: boolean; crossings: number } {
    const from = this.path.at(-1)!;
    const dest = target ? target.pos : { x: p.x, y: p.y };
    const r = routePipe(from, {
      system: this.system,
      to: target ? { x: dest.x, y: dest.y, z: target.pos.z } : { x: dest.x, y: dest.y },
      obstacles: this.obstacles(),
      walls: wallsIn(this.env.doc),
      penalty: (a, b) => this.framingCost(a, b),
      continuing: this.path.length > 1,
    });
    return r;
  }

  /**
   * What a stretch of the route costs in framing: nothing along a bay or through the open web of a floor truss, a little for a hole the code
   * allows (a joist or stud bored), and a lot for one it does not, so the route goes round, runs along the joists, or crosses where the hole fits.
   */
  private framingCost(a: Vec3, b: Vec3): number {
    const members = this.env.framing;
    if (!members || members.length === 0) return 0;
    const size = this.sizeNow();
    const hole =
      this.family === 'cable' ? 20 : (RUN_OD[size] ?? 20) + (this.family === 'duct' ? 0 : 8);
    let cost = 0;
    for (const c of crossingsOf(members, a, b, hole))
      cost += c.member.kind === 'truss' ? 0 : c.check.ok ? 700 : 60_000;
    return cost;
  }

  pointerMove(input: PointerInput): void {
    this.cursor = input.point;
    this.hoverRay = input.ray ?? null;
  }

  click(input: PointerInput): ToolStep | undefined {
    const p = input.point;
    this.hoverRay = input.ray ?? this.hoverRay;
    const target = this.nearTarget(p);
    if (this.path.length === 0) {
      const t = target?.conn ? target : null;
      if (!t)
        return err(
          `Click on a ${this.system === 'cold' || this.system === 'hot' ? this.system + ' water' : this.system} connection of a fixture (place a fixture first)`,
        );
      this.start = t;
      this.path = [t.pos];
      return undefined;
    }
    const r = this.routeTo(target, p);
    if (target) {
      this.path = joinRoutes(this.path, r.points);
      return this.finish(target, r.reachable);
    }
    if (r.points.length < 2) return undefined;
    this.marks.push(this.path.length);
    this.path = joinRoutes(this.path, r.points);
    return undefined;
  }

  numeric(_entry: Entry): ToolStep | undefined {
    return err('Click where the pipe goes');
  }

  confirm(): ToolStep | undefined {
    if (this.path.length < 2) return undefined;
    // finish where the route stands, going on to the cursor first if it has moved off
    return this.finish(null, true);
  }

  cancel(): boolean {
    const back = this.marks.pop();
    if (back !== undefined) {
      this.path = this.path.slice(0, back);
      return false;
    }
    if (this.path.length > 0) {
      this.path = [];
      this.start = null;
      return false;
    }
    return true;
  }

  preview(): Preview {
    if (this.path.length === 0) {
      // before the first click, mark where pipes of this kind can start, and say which one is under the cursor
      const under = this.cursor ? this.nearTarget(this.cursor) : null;
      const owner = under?.fixtureId ? this.env.doc.assemblies[under.fixtureId]?.name : undefined;
      return {
        boxes: [],
        lines: [],
        markers: [
          ...this.connections().map((c) => c.pos),
          ...(under ? [under.pos, under.pos] : []),
        ],
        ...(under?.conn
          ? { label: `${owner ? `${owner} · ` : ''}${under.conn.name} · click to start here` }
          : {}),
      };
    }
    const cursor = this.cursor;
    let pts = this.path;
    let label: string | undefined;
    if (cursor) {
      const target = this.nearTarget(cursor);
      const r = this.routeTo(target, cursor);
      pts = joinRoutes(this.path, r.points);
      const len = pts
        .slice(1)
        .reduce((s, q, i) => s + Math.hypot(q.x - pts[i]!.x, q.y - pts[i]!.y, q.z - pts[i]!.z), 0);
      label = `${(len / 304.8).toFixed(1)} ft${target ? ` · click to join${target.conn ? ` ${target.conn.name}` : ''}` : ''}${r.crossings ? ` · through ${r.crossings} wall${r.crossings === 1 ? '' : 's'}` : ''}${r.reachable ? '' : ' · the drain cannot fall that far'}`;
    }
    const size = this.sizeNow();
    const radius = this.family === 'cable' ? 8 : (OD[size] ?? 20) / 2 + 6;
    return {
      boxes: [],
      lines: [],
      markers: [...this.connections().map((c) => c.pos), ...this.path],
      pipes: [{ points: pts, radius, color: PIPE_COLORS[this.system] }],
      ...(label ? { label } : {}),
    };
  }

  private sizeNow(): string {
    const c = this.start?.conn;
    if (!c) return '1/2';
    if (this.family === 'cable') return '';
    if (this.family === 'duct') {
      if (this.system === 'exhaust') return c.size;
      const need = DUCT_SIZES.find((d) => ductCapacity(d as DuctSize, 'flex') >= c.cfm) ?? '12';
      return DUCT_SIZES.indexOf(need) > DUCT_SIZES.indexOf(c.size as DuctSize) ? need : c.size;
    }
    if (this.system === 'drain') return drainSizeFor(c.dfu, c.size as PipeSize);
    if (this.system === 'vent')
      return c.size === '2' || c.size === '3' || c.size === '4' ? c.size : '1-1/2';
    return c.size;
  }

  private finish(end: Target | null, reachable: boolean): ToolStep {
    const { env } = this;
    const start = this.start;
    const pts = this.path;
    const size = this.sizeNow();
    this.path = [];
    this.marks = [];
    this.start = null;
    if (!start || pts.length < 2) return err('That run has no length');
    // the run belongs to the level the fixture is on, in that level's frame
    const owner = start.fixtureId ? env.doc.assemblies[start.fixtureId] : undefined;
    const host: Assembly['host'] = owner?.host ?? { kind: 'site' };
    const level = host.kind === 'level' ? env.doc.levels[host.levelId] : undefined;
    const base = { x: 0, y: 0, z: level?.elevation ?? 0 };
    const local = pts.map((q) => ({ x: q.x - base.x, y: q.y - base.y, z: q.z - base.z }));
    const id = env.ids();
    const type = `${this.family}Run`;
    const n = Object.values(env.doc.assemblies).filter((a) => a.type === type).length;
    const commands: Command[] = [];
    const from = start.fixtureId;
    const to = end?.fixtureId ?? end?.tee?.runId ?? null;
    let params: Record<string, unknown>;
    let message = `${RUN_NAMES[this.id]} added`;
    if (this.family === 'pipe') {
      // fixture units carried: drainage units on a drain, water supply units on a hot or cold line
      const units =
        this.system === 'drain'
          ? (start.conn?.dfu ?? 1)
          : this.system === 'hot' || this.system === 'cold'
            ? // a run out of a manifold port, a meter or a filter carries what the fixture at its far end uses
              start.conn?.wsfu || end?.conn?.wsfu || 0
            : 0;
      params = {
        system: this.system,
        size,
        points: local,
        fixtureUnits: units,
        btu: this.system === 'gas' ? (start.conn?.btu ?? 0) : 0,
        joinsPipe: Boolean(end?.tee),
        insulate: this.system === 'hot',
        from,
        to,
      };
      // a pipe that joins another adds its fixture units to it: the one it joins has to take both
      if (end?.tee && units > 0 && this.system !== 'gas') {
        const other = env.doc.assemblies[end.tee.runId];
        const prev = Number(
          (other?.params as { fixtureUnits?: number } | undefined)?.fixtureUnits ?? 0,
        );
        commands.push({
          type: 'assembly.updateParams',
          payload: { id: end.tee.runId, patch: { fixtureUnits: prev + units } },
        } as Command);
      }
      // a gas pipe that joins another carries its load on: the one it joins has to take both
      if (this.system === 'gas' && end?.tee && (start.conn?.btu ?? 0) > 0) {
        const other = env.doc.assemblies[end.tee.runId];
        const btu = Number((other?.params as { btu?: number } | undefined)?.btu ?? 0);
        commands.push({
          type: 'assembly.updateParams',
          payload: { id: end.tee.runId, patch: { btu: btu + start.conn!.btu } },
        } as Command);
      }
      // water passes through the meter, valve, filter and manifold on its way: the lines before them carry what the lines after them do
      if (this.system === 'cold' || this.system === 'hot') {
        const THROUGH = new Set([
          'waterMeter',
          'pressureReducer',
          'waterFilter',
          'waterFilter2',
          'coldManifold6',
          'coldManifold8',
          'coldManifold10',
          'hotManifold8',
          'hotManifold10',
        ]);
        const throughKind = (fid: string | null): boolean => {
          const a = fid ? env.doc.assemblies[fid] : undefined;
          return THROUGH.has(String((a?.params as { kind?: string } | undefined)?.kind));
        };
        const runs = Object.values(env.doc.assemblies).filter(
          (a) => a.type === 'pipeRun' && (a.params as { system?: string }).system === this.system,
        );
        const units = Number(params['fixtureUnits'] ?? 0);
        if (units > 0 && throughKind(from)) {
          let at: string | null = from;
          for (let hop = 0; hop < 8 && at && throughKind(at); hop++) {
            const feeds = runs.filter((r) => (r.params as { to?: string }).to === at);
            let next: string | null = null;
            for (const r of feeds) {
              const prev = Number((r.params as { fixtureUnits?: number }).fixtureUnits ?? 0);
              commands.push({
                type: 'assembly.updateParams',
                payload: { id: r.id, patch: { fixtureUnits: prev + units } },
              } as Command);
              next = (r.params as { from?: string | null }).from ?? null;
            }
            at = next;
          }
        } else if (units === 0 && end?.fixtureId && throughKind(end.fixtureId)) {
          // the trunk drawn after its branches: it takes the units of the runs that leave from where it ends
          const total = runs
            .filter((r) => (r.params as { from?: string }).from === end.fixtureId)
            .reduce(
              (n, r) => n + Number((r.params as { fixtureUnits?: number }).fixtureUnits ?? 0),
              0,
            );
          if (total > 0) params['fixtureUnits'] = total;
        }
      }
      message = reachable
        ? `${RUN_NAMES[this.id]} added${size ? ` (${size}")` : ''}`
        : 'The pipe was added, but the drain cannot fall far enough to reach that height: raise the start or lower the end';
    } else if (this.family === 'duct') {
      const cfm = start.conn?.cfm ?? 100;
      params = {
        system: this.system,
        size,
        style: this.system === 'exhaust' ? 'metal' : 'flex',
        points: local,
        cfm,
        insulate: false,
        joinsDuct: Boolean(end?.tee),
        from,
        to,
      };
      if (end?.tee) {
        const other = env.doc.assemblies[end.tee.runId];
        const prev = Number((other?.params as { cfm?: number } | undefined)?.cfm ?? 0);
        commands.push({
          type: 'assembly.updateParams',
          payload: { id: end.tee.runId, patch: { cfm: prev + cfm } },
        } as Command);
      }
      message = `${RUN_NAMES[this.id]} added (${size}" ${this.system === 'exhaust' ? 'metal' : 'flex'}, ${Math.round(cfm)} CFM)`;
    } else {
      const kindOf = (fid: string | null): FixtureKind | null => {
        const a = fid ? env.doc.assemblies[fid] : undefined;
        const k = (a?.params as { kind?: string } | undefined)?.kind;
        return a?.type === 'fixture' && k && k in FIXTURES ? (k as FixtureKind) : null;
      };
      const kinds = [kindOf(from), kindOf(to)];
      if (this.system === 'conduit') {
        // the conduit chosen in the Catalog, else 3/4 in EMT
        const chosen = env.activeItemId ? env.resolver.get(env.activeItemId) : undefined;
        const cable =
          chosen?.tags?.includes('conduit') && chosen.kind === 'linear'
            ? chosen.id
            : 'electrical.conduit.emt-3_4in';
        params = { system: 'conduit', cable, points: local, from, to };
      } else if (this.system === 'low') {
        const cable =
          (kinds[0] && LOW_CABLE[kinds[0]]) ||
          (kinds[1] && LOW_CABLE[kinds[1]]) ||
          'electrical.wire.cat6';
        params = { system: 'low', cable, points: local, from, to };
      } else {
        const touchesPanel = Boolean(start.conn?.multi || end?.conn?.multi);
        const loads = kinds.flatMap((k) => (k && FIXTURES[k].load ? [FIXTURES[k].load!] : []));
        const amps = Math.max(0, ...loads.map((l) => l.amps));
        const volts = loads.find((l) => l.volts === 240) ? 240 : 120;
        const bySize = (a: number): string =>
          a <= 15 ? NM_ORDER[0]! : a <= 20 ? NM_ORDER[1]! : a <= 30 ? NM_ORDER[2]! : NM_ORDER[3]!;
        // a run that carries on from a device uses the cable that fed that device
        const feeder = Object.values(env.doc.assemblies).find(
          (a) => a.type === 'cableRun' && (a.params as { to?: string }).to === from,
        );
        // devices with no load of their own (a switch) take the lightest circuit
        const need = kinds.every((k) => k && !FIXTURES[k].load) ? 15 : amps || 20;
        const baseCable =
          !touchesPanel && feeder
            ? String((feeder.params as { cable?: string }).cable)
            : bySize(need);
        // a cable between two 3-way or 4-way switches carries the travellers: three conductors. Out to the light or in from the source two
        const travelling = (fid: string | null): boolean =>
          travellersIn(fid ? env.doc.assemblies[fid] : undefined).length > 0;
        const wanted = baseCable.replace(
          /-[23]$/,
          travelling(from) && travelling(to) ? '-3' : '-2',
        );
        const cable =
          (travelling(from) || travelling(to)) && env.resolver.get(wanted) ? wanted : baseCable;
        // the service: cable from the pole or meter is service-entrance cable, not NM
        const service =
          kinds.some(
            (k) => k && ['utilityPole', 'servicePole', 'meter', 'transformer'].includes(k),
          ) || Boolean(end?.conn?.name.startsWith('Feed') || start.conn?.name.startsWith('Feed'));
        const afciKinds = kinds.some(
          (k) =>
            k &&
            [
              'receptacle',
              'ceilingLight',
              'ceilingFan',
              'pendantLight',
              'chandelier',
              'recessedLight',
              'sconce',
              'switch',
              'dimmer',
              'smokeAlarm',
              'switch3way',
            ].includes(k),
        );
        const wet = [from, to].some(
          (fid) => (env.doc.assemblies[fid ?? '']?.params as { wet?: boolean } | undefined)?.wet,
        );
        const va = loads.reduce((s, l) => s + l.va, 0);
        // a new circuit from a panel gets the maker the panel's other breakers are
        const sibling = Object.values(env.doc.assemblies).find(
          (a) =>
            a.type === 'cableRun' &&
            (a.params as { from?: string | null }).from === from &&
            (a.params as { breakerAmps?: number }).breakerAmps,
        );
        const breakerBrand = (sibling?.params as { breakerBrand?: string } | undefined)
          ?.breakerBrand;
        params = {
          system: 'power',
          ...(breakerBrand ? { breakerBrand } : {}),
          cable: service ? 'electrical.wire.se-4-0' : cable,
          points: local,
          breakerAmps: touchesPanel && !service ? need : 0,
          breaker: wet ? 'gfci' : afciKinds && need <= 20 ? 'afci' : 'standard',
          loadAmps: Math.round((va / volts) * 10) / 10,
          volts,
          from,
          to,
        };
      }
      message = `${RUN_NAMES[this.id]} added`;
    }
    const assembly = {
      id,
      type,
      name: `${RUN_NAMES[this.id]} ${n + 1}`,
      typeVersion: 1,
      phaseCreatedId: env.doc.settings.currentPhaseId,
      host,
      placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      params,
      relations: [],
      overrides: {},
    } as unknown as Assembly;
    commands.unshift({ type: 'assembly.create', payload: { assembly } });
    return {
      commands,
      label: `Add ${this.what()} ${this.family}`,
      done: false,
      select: [{ kind: 'assembly', id }],
      message,
    };
  }
}

/** Every wall as a line in the plan (world coordinates), for a route to count what it goes through. */
function wallsIn(
  doc: ProjectDocument,
): Array<{ a: { x: number; y: number }; b: { x: number; y: number } }> {
  const out: Array<{ a: { x: number; y: number }; b: { x: number; y: number } }> = [];
  for (const w of Object.values(doc.assemblies)) {
    if (w.type !== 'wall') continue;
    const len = Number((w.params as { length?: number }).length ?? 0);
    if (len <= 0) continue;
    const t = worldTransformOf(doc, w);
    const a = transformPoint(t, { x: 0, y: 0, z: 0 });
    const b = transformPoint(t, { x: len, y: 0, z: 0 });
    out.push({ a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } });
  }
  return out;
}

/** The point of the segment a–b nearest to p (in plan, with its height). */
function closest(a: Vec3, b: Vec3, p: Vec3): Vec3 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
  );
  return { x: a.x + dx * t, y: a.y + dy * t, z: a.z + (b.z - a.z) * t };
}
