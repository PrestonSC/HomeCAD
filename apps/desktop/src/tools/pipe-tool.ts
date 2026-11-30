import {
  PIPE_COLORS,
  routePipe,
  joinRoutes,
  type PipeSize,
  type PipeSystem,
} from '@homecad/assemblies';
import type { Assembly, Vec3 } from '@homecad/core';
import {
  connectionsOf,
  drainSizeFor,
  fixtureBoxes,
  worldPoints,
  type WorldConnection,
} from '../app/plumbing';
import type { Entry, Expected } from './numeric-entry';
import {
  err,
  type PointerInput,
  type Preview,
  type Tool,
  type ToolEnv,
  type ToolStep,
} from './tool';

export type PipeMode = 'pipe-cold' | 'pipe-hot' | 'pipe-drain' | 'pipe-vent';
export const PIPE_NAMES: Readonly<Record<PipeMode, string>> = {
  'pipe-cold': 'Cold water pipe',
  'pipe-hot': 'Hot water pipe',
  'pipe-drain': 'Drain pipe',
  'pipe-vent': 'Vent pipe',
};
export const isPipeTool = (id: string): id is PipeMode => id in PIPE_NAMES;
const systemOf = (id: PipeMode): PipeSystem => id.slice('pipe-'.length) as PipeSystem;

/** How close, in plan, a click must be to a connection or a pipe to join it. */
const SNAP = 450;
const OD: Readonly<Record<PipeSize, number>> = {
  '1/2': 16,
  '3/4': 22,
  '1': 28,
  '1-1/2': 48,
  '2': 60,
  '3': 89,
  '4': 114,
};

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
export class PipeTool implements Tool {
  readonly id: PipeMode;
  readonly name: string;
  private readonly system: PipeSystem;
  /** Points fixed so far (the first is the connection it started at). */
  private path: Vec3[] = [];
  /** How long the path was before each waypoint was added, for stepping back. */
  private marks: number[] = [];
  private start: Target | null = null;
  private cursor: Vec3 | null = null;

  constructor(
    private readonly env: ToolEnv,
    id: PipeMode,
  ) {
    this.id = id;
    this.name = PIPE_NAMES[id];
    this.system = systemOf(id);
  }

  prompt(): string {
    if (this.path.length === 0)
      return `${this.name}: click a ${this.system === 'cold' ? 'cold water' : this.system === 'hot' ? 'hot water' : this.system} connection on a fixture`;
    return `${this.name}: click a connection or pipe to finish, or click anywhere to turn there and carry on (Enter to stop here, Esc to step back)`;
  }
  expects(): Expected | null {
    return null;
  }
  anchor(): Vec3 | null {
    return this.path.at(-1) ?? null;
  }

  // ── what is under the cursor ──
  private connections(): WorldConnection[] {
    return connectionsOf(this.env.doc).filter((c) => c.system === this.system);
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
      const d = Math.hypot(c.pos.x - p.x, c.pos.y - p.y);
      if (d < SNAP && (!best || d < best.d))
        best = { t: { pos: c.pos, fixtureId: c.fixtureId, conn: c, tee: null }, d };
    }
    if (best) return best.t;
    // the side of a pipe of the same kind, to branch from it
    for (const a of Object.values(this.env.doc.assemblies)) {
      if (a.type !== 'pipeRun' || (a.params as { system?: string }).system !== this.system)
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
  private routeTo(target: Target | null, p: Vec3): { points: Vec3[]; reachable: boolean } {
    const from = this.path.at(-1)!;
    const dest = target ? target.pos : { x: p.x, y: p.y };
    const r = routePipe(from, {
      system: this.system,
      to: target ? { x: dest.x, y: dest.y, z: target.pos.z } : { x: dest.x, y: dest.y },
      obstacles: this.obstacles(),
      continuing: this.path.length > 1,
    });
    return r;
  }

  pointerMove(input: PointerInput): void {
    this.cursor = input.point;
  }

  click(input: PointerInput): ToolStep | undefined {
    const p = input.point;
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
      // before the first click, mark where pipes of this kind can start
      return {
        boxes: [],
        lines: [],
        markers: this.connections().map((c) => c.pos),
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
      label = `${(len / 304.8).toFixed(1)} ft${target ? ' · click to join' : ''}${r.reachable ? '' : ' · the drain cannot fall that far'}`;
    }
    const size = this.sizeNow();
    return {
      boxes: [],
      lines: [],
      markers: [...this.connections().map((c) => c.pos), ...this.path],
      pipes: [{ points: pts, radius: OD[size] / 2 + 6, color: PIPE_COLORS[this.system] }],
      ...(label ? { label } : {}),
    };
  }

  private sizeNow(): PipeSize {
    const c = this.start?.conn;
    if (!c) return '1/2';
    if (this.system === 'drain') return drainSizeFor(c.dfu, c.size);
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
    if (!start || pts.length < 2) return err('That pipe has no length');
    // the run belongs to the level the fixture is on, in that level's frame
    const owner = start.fixtureId ? env.doc.assemblies[start.fixtureId] : undefined;
    const host: Assembly['host'] = owner?.host ?? { kind: 'site' };
    const level = host.kind === 'level' ? env.doc.levels[host.levelId] : undefined;
    const base = { x: 0, y: 0, z: level?.elevation ?? 0 };
    const local = pts.map((q) => ({ x: q.x - base.x, y: q.y - base.y, z: q.z - base.z }));
    const id = env.ids();
    const n = Object.values(env.doc.assemblies).filter((a) => a.type === 'pipeRun').length;
    const dfu = this.system === 'drain' ? (start.conn?.dfu ?? 1) : 0;
    const assembly = {
      id,
      type: 'pipeRun',
      name: `${PIPE_NAMES[this.id]} ${n + 1}`,
      typeVersion: 1,
      phaseCreatedId: env.doc.settings.currentPhaseId,
      host,
      placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      params: {
        system: this.system,
        size,
        points: local,
        fixtureUnits: dfu,
        joinsPipe: Boolean(end?.tee),
        insulate: this.system === 'hot',
        from: start.fixtureId,
        to: end?.fixtureId ?? end?.tee?.runId ?? null,
      },
      relations: [],
      overrides: {},
    } as unknown as Assembly;
    return {
      commands: [{ type: 'assembly.create', payload: { assembly } }],
      label: `Add ${this.system} pipe`,
      done: false,
      select: [{ kind: 'assembly', id }],
      message: reachable
        ? `${PIPE_NAMES[this.id]} added (${size}")`
        : 'The pipe was added, but the drain cannot fall far enough to reach that height: raise the start or lower the end',
    };
  }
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
