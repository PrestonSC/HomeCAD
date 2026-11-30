import {
  createDefaultRegistry,
  joinWalls,
  worldTransformOf,
  type AssemblyDefinition,
  type WallLine,
} from '@homecad/assemblies';
import {
  invertTransform,
  parseGeneratedPartId,
  quatRotationZ,
  quatYaw,
  transformPoint,
  type Assembly,
  type Command,
  type Transform,
  type Vec3,
} from '@homecad/core';
import { fromPlane, toPlane } from '@homecad/geometry';
import type { Entry, Expected } from './numeric-entry';
import { onPlane } from './place-tool';
import {
  err,
  NO_PREVIEW,
  type PointerInput,
  type Preview,
  type Tool,
  type ToolEnv,
  type ToolStep,
} from './tool';

export type AssemblyKind =
  | 'deck'
  | 'slab'
  | 'patio'
  | 'fence'
  | 'railing'
  | 'stair'
  | 'footing'
  | 'tree'
  | 'yardZone'
  | 'groundPaint'
  | 'path'
  | 'wall'
  | 'floor'
  | 'foundation'
  | 'masonryWall'
  | 'retainingWall'
  | 'pool'
  | 'cabinetRun'
  | 'door'
  | 'window';

export const ASSEMBLY_KINDS: ReadonlyArray<{ kind: AssemblyKind; label: string }> = [
  { kind: 'deck', label: 'Deck' },
  { kind: 'stair', label: 'Stairs' },
  { kind: 'railing', label: 'Railing' },
  { kind: 'fence', label: 'Fence' },
  { kind: 'patio', label: 'Patio' },
  { kind: 'slab', label: 'Slab' },
  { kind: 'footing', label: 'Footing' },
  { kind: 'tree', label: 'Tree or shrub' },
  { kind: 'yardZone', label: 'Yard zone' },
  { kind: 'groundPaint', label: 'Ground paint' },
  { kind: 'path', label: 'Walkway' },
  { kind: 'wall', label: 'Wall' },
  { kind: 'door', label: 'Door' },
  { kind: 'window', label: 'Window' },
  { kind: 'floor', label: 'Floor' },
  { kind: 'foundation', label: 'Foundation' },
  { kind: 'masonryWall', label: 'Masonry wall' },
  { kind: 'retainingWall', label: 'Retaining wall' },
  { kind: 'pool', label: 'Pool' },
  { kind: 'cabinetRun', label: 'Cabinets' },
];

const labelOf = (k: AssemblyKind): string => ASSEMBLY_KINDS.find((x) => x.kind === k)?.label ?? k;

export const buildToolId = (k: AssemblyKind) => `build-${k}` as const;
export type BuildToolId = ReturnType<typeof buildToolId>;
export const isBuildTool = (id: string): id is BuildToolId => id.startsWith('build-');
export const kindOfBuildTool = (id: BuildToolId): AssemblyKind =>
  id.slice('build-'.length) as AssemblyKind;

const registry = createDefaultRegistry();
const MIN = 300; // mm: smaller than this is a click that did not move
const IN = 25.4;

type Mode = 'rect' | 'path' | 'walls' | 'host' | 'stair' | 'point' | 'line';
const MODE: Record<AssemblyKind, Mode> = {
  deck: 'rect',
  slab: 'rect',
  patio: 'rect',
  fence: 'path',
  railing: 'path',
  stair: 'stair',
  footing: 'point',
  tree: 'point',
  yardZone: 'rect',
  groundPaint: 'rect',
  path: 'path',
  wall: 'walls',
  floor: 'rect',
  foundation: 'rect',
  masonryWall: 'line',
  retainingWall: 'line',
  pool: 'rect',
  cabinetRun: 'line',
  door: 'host',
  window: 'host',
};

/** Doors and windows are both `opening` assemblies. */
const typeOf = (k: AssemblyKind): Assembly['type'] =>
  k === 'door' || k === 'window' ? 'opening' : k === 'groundPaint' ? 'yardZone' : k;

/** A wall as a line on the ground: where it starts, and where its centre line ends. */
function wallLine(a: Assembly): WallLine {
  const yaw = quatYaw(a.placement.rotation);
  const length = Number((a.params as { length?: number }).length ?? 0);
  const { x, y } = a.placement.position;
  return {
    id: a.id,
    start: { x, y },
    end: { x: x + Math.cos(yaw) * length, y: y + Math.sin(yaw) * length },
  };
}

/** What belongs to a floor of a building rather than to the site. */
const LEVEL_KINDS: ReadonlySet<AssemblyKind> = new Set(['wall', 'floor', 'foundation']);

const LINE_NAMES: Partial<Record<AssemblyKind, string>> = {
  masonryWall: 'Masonry wall',
  retainingWall: 'Retaining wall (the exposed face is on the right as you draw)',
  cabinetRun: 'Cabinets (the fronts face the right as you draw)',
};

/**
 * Draws a new assembly (ui-ux.md §2). A deck, slab or patio takes two corners (or a typed width and depth); a fence or railing
 * takes points along its path (Enter finishes); stairs take the foot and the direction they climb; a footing takes a click.
 * A railing drawn with a deck selected stands on that deck, and stairs take their rise from it.
 */
export class AssemblyTool implements Tool {
  readonly id: BuildToolId;
  readonly name: string;
  private readonly mode: Mode;
  private points: Vec3[] = [];
  private cursor: Vec3 | null = null;
  private readonly def: AssemblyDefinition | undefined;

  constructor(
    private readonly env: ToolEnv,
    readonly kind: AssemblyKind,
  ) {
    this.id = buildToolId(kind);
    this.name = `Draw ${labelOf(kind).toLowerCase()}`;
    this.mode = MODE[kind];
    this.def = registry.get(typeOf(kind));
  }

  prompt(): string {
    const n = this.points.length;
    switch (this.mode) {
      case 'rect':
        return n === 0
          ? `${labelOf(this.kind)}: click a corner`
          : `${labelOf(this.kind)}: click the opposite corner, or type width,depth`;
      case 'host':
        return `${labelOf(this.kind)}: click on a wall where it goes`;
      case 'walls':
        return n === 0
          ? 'Wall: click the start (draw counter-clockwise so the inside is on the left)'
          : 'Wall: click the next corner, or type a length; click the start again to close, Enter to finish';
      case 'path':
        return n === 0
          ? `${labelOf(this.kind)}: click the start`
          : `${labelOf(this.kind)}: click the next point, or type a length; Enter to finish`;
      case 'line':
        return n === 0
          ? `${LINE_NAMES[this.kind] ?? labelOf(this.kind)}: click the start`
          : `${LINE_NAMES[this.kind] ?? labelOf(this.kind)}: click the end, or type a length`;
      case 'stair':
        return n === 0
          ? 'Stairs: click the foot of the stairs'
          : 'Stairs: click the direction they climb';
      case 'point':
        return 'Footing: click where it goes';
    }
  }

  expects(): Expected | null {
    switch (this.mode) {
      case 'rect':
        return this.points.length === 0 ? 'point' : 'size';
      case 'host':
        return null;
      case 'walls':
      case 'path':
        return this.points.length === 0 ? 'point' : 'length';
      case 'stair':
      case 'line':
        return this.points.length === 0 ? 'point' : 'length';
      case 'point':
        return 'point';
    }
  }

  anchor(): Vec3 | null {
    return this.points.at(-1) ?? null;
  }

  pointerMove(input: PointerInput): void {
    this.cursor = onPlane(this.env, input.point);
  }

  click(input: PointerInput): ToolStep | undefined {
    if (this.mode === 'host') return this.openingAt(input);
    return this.add(onPlane(this.env, input.point));
  }

  numeric(entry: Entry): ToolStep | undefined {
    const plane = this.env.plane;
    const last = this.points.at(-1);
    if (!last || this.mode === 'point') {
      if (entry.kind !== 'point') return err("Type a point, like 3',4'");
      const [x = 0, y = 0] = entry.values;
      return this.add(fromPlane(plane, x, y, 0));
    }
    if (this.mode === 'rect') {
      if (entry.kind !== 'point' || entry.values.length < 2 || entry.relative)
        return err("Type a width and a depth, like 12',16'");
      const o = toPlane(plane, last);
      return this.add(fromPlane(plane, o.x + entry.values[0]!, o.y + entry.values[1]!, 0));
    }
    // path and stairs: a length along where the cursor points, or a point
    if (entry.kind === 'point') {
      const [x = 0, y = 0] = entry.values;
      if (entry.relative) {
        const f = toPlane(plane, last);
        return this.add(fromPlane(plane, f.x + x, f.y + y, 0));
      }
      return this.add(fromPlane(plane, x, y, 0));
    }
    if (entry.kind !== 'length') return err("Type a length, like 8' or 2.4m");
    const from = toPlane(plane, last);
    const to = this.cursor ? toPlane(plane, this.cursor) : { x: from.x + 1, y: from.y };
    const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return this.add(
      fromPlane(
        plane,
        from.x + ((to.x - from.x) / d) * entry.mm,
        from.y + ((to.y - from.y) / d) * entry.mm,
        0,
      ),
    );
  }

  confirm(): ToolStep | undefined {
    if (this.mode === 'path' && this.points.length >= 2) return this.finishPath();
    if (this.mode === 'walls' && this.points.length >= 2) return this.finishWalls(false);
    return undefined;
  }

  cancel(): boolean {
    if (this.points.length > 0) {
      this.points = [];
      return false;
    }
    return true;
  }

  preview(): Preview {
    const pts = this.cursor ? [...this.points, this.cursor] : this.points;
    if (pts.length === 0) return NO_PREVIEW;
    if (this.mode === 'rect' && this.points.length === 1 && this.cursor) {
      const a = this.points[0]!;
      const [p0, p1] = [toPlane(this.env.plane, a), toPlane(this.env.plane, this.cursor)];
      const c = (x: number, y: number) => fromPlane(this.env.plane, x, y, 0);
      const corners = [c(p0.x, p0.y), c(p1.x, p0.y), c(p1.x, p1.y), c(p0.x, p1.y)];
      return {
        boxes: [],
        lines: corners.map((q, i) => [q, corners[(i + 1) % 4]!] as const),
        markers: [a],
        label: `${Math.round(Math.abs(p1.x - p0.x))} × ${Math.round(Math.abs(p1.y - p0.y))} mm`,
      };
    }
    return {
      boxes: [],
      lines: pts.slice(1).map((q, i) => [pts[i]!, q] as const),
      markers: this.points,
    };
  }

  // ───────────────────────────── building the assembly ─────────────────────────────

  private add(p: Vec3): ToolStep | undefined {
    switch (this.mode) {
      case 'point':
        return this.create(p, {}, this.footingParams());
      case 'rect': {
        if (this.points.length === 0) {
          this.points = [p];
          return undefined;
        }
        return this.finishRect(this.points[0]!, p);
      }
      case 'host':
        return err('Click on a wall');
      case 'walls': {
        const first = this.points[0];
        const last = this.points.at(-1);
        if (first && this.points.length >= 3 && Math.hypot(p.x - first.x, p.y - first.y) < MIN)
          return this.finishWalls(true);
        if (last && Math.hypot(p.x - last.x, p.y - last.y) < MIN) return undefined;
        this.points.push(p);
        return undefined;
      }
      case 'path': {
        const last = this.points.at(-1);
        if (last && Math.hypot(p.x - last.x, p.y - last.y) < MIN) return undefined;
        this.points.push(p);
        return undefined;
      }
      case 'stair': {
        if (this.points.length === 0) {
          this.points = [p];
          return undefined;
        }
        return this.finishStair(this.points[0]!, p);
      }
      case 'line': {
        if (this.points.length === 0) {
          this.points = [p];
          return undefined;
        }
        return this.finishLine(this.points[0]!, p);
      }
    }
  }

  private footingParams(): Record<string, unknown> {
    return this.kind === 'tree' ? { kind: 'shade' } : { kind: 'pier' };
  }

  private finishRect(a: Vec3, b: Vec3): ToolStep {
    const pa = toPlane(this.env.plane, a);
    const pb = toPlane(this.env.plane, b);
    const w = Math.abs(pb.x - pa.x);
    const h = Math.abs(pb.y - pa.y);
    if (w < MIN || h < MIN) {
      this.points = [];
      return err('Too small: draw it at least a foot across');
    }
    const origin = fromPlane(this.env.plane, Math.min(pa.x, pb.x), Math.min(pa.y, pb.y), 0);
    // a pool is a shape and a depth, not an outline
    if (this.kind === 'pool')
      return this.create(
        origin,
        { shape: { kind: 'rectangle', length: w, width: h, cornerRadius: 0 } },
        {},
      );
    return this.create(
      origin,
      {
        outline: {
          outer: [
            { x: 0, y: 0 },
            { x: w, y: 0 },
            { x: w, y: h },
            { x: 0, y: h },
          ],
        },
        ...(this.kind === 'deck' ? { attachment: this.deckAttachment(origin, w, h) } : {}),
      },
      this.kind === 'groundPaint' ? { kind: 'groundPaint' } : {},
    );
  }

  /** A deck hangs from a ledger on a wall it touches; with no wall beside it, it stands on its own beams. */
  private deckAttachment(origin: Vec3, w: number, h: number): Record<string, unknown> {
    const corners = [
      { x: origin.x, y: origin.y },
      { x: origin.x + w, y: origin.y },
      { x: origin.x + w, y: origin.y + h },
      { x: origin.x, y: origin.y + h },
    ];
    let best: { edge: number; d: number } | null = null;
    for (const a of Object.values(this.env.doc.assemblies)) {
      if (a.type !== 'wall') continue;
      const wl = wallLine(a);
      const sx = wl.end.x - wl.start.x;
      const sy = wl.end.y - wl.start.y;
      const len2 = sx * sx + sy * sy || 1;
      corners.forEach((c, i) => {
        const e = corners[(i + 1) % 4]!;
        const mid = { x: (c.x + e.x) / 2, y: (c.y + e.y) / 2 };
        const t = Math.max(
          0,
          Math.min(1, ((mid.x - wl.start.x) * sx + (mid.y - wl.start.y) * sy) / len2),
        );
        const d = Math.hypot(mid.x - (wl.start.x + sx * t), mid.y - (wl.start.y + sy * t));
        if (d < 450 && (!best || d < best.d)) best = { edge: i, d };
      });
    }
    return best
      ? { kind: 'ledger', edgeIndex: (best as { edge: number }).edge }
      : { kind: 'freestanding', joistAngle: Math.PI / 2 };
  }

  /** A masonry or retaining wall: a straight run from the first click to the second, built along its own x axis. */
  private finishLine(a: Vec3, b: Vec3): ToolStep {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < MIN) {
      this.points = [];
      return err('Too short: draw it at least a foot long');
    }
    return this.create(
      a,
      this.kind === 'cabinetRun'
        ? { length: len }
        : {
            path: [
              { x: 0, y: 0 },
              { x: len, y: 0 },
            ],
          },
      {},
      { rotation: quatRotationZ(Math.atan2(dy, dx)) },
    );
  }

  private selectedDeck(): Assembly | undefined {
    for (const s of this.env.selection)
      if (s.kind === 'assembly' && this.env.doc.assemblies[s.id]?.type === 'deck')
        return this.env.doc.assemblies[s.id];
    return undefined;
  }

  private finishPath(): ToolStep {
    const origin = this.points[0]!;
    const deck = this.kind === 'railing' ? this.selectedDeck() : undefined;
    if (deck) {
      // the railing stands on the deck: its points are in the deck's own frame, at the deck surface
      const inv = invertTransform(worldTransformOf(this.env.doc, deck));
      const height = Number(deck.params['height'] ?? 914.4);
      const path = this.points.map((q) => {
        const l = transformPoint(inv, q);
        return { x: l.x, y: l.y, z: height };
      });
      return this.create(
        { x: 0, y: 0, z: 0 },
        { path },
        {},
        { host: { kind: 'assembly', assemblyId: deck.id } },
      );
    }
    const path = this.points.map((q) =>
      this.kind === 'railing'
        ? { x: q.x - origin.x, y: q.y - origin.y, z: 0 }
        : { x: q.x - origin.x, y: q.y - origin.y },
    );
    return this.create(origin, this.kind === 'path' ? { centerline: path } : { path }, {});
  }

  private finishStair(a: Vec3, b: Vec3): ToolStep {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (Math.hypot(dx, dy) < 1) {
      this.points = [];
      return err('Click a second point to show which way the stairs climb');
    }
    const deck = this.selectedDeck();
    const rise = deck ? Number(deck.params['height'] ?? 30 * IN) : undefined;
    return this.create(
      a,
      rise ? { totalRise: rise } : {},
      {},
      { rotation: quatRotationZ(Math.atan2(dy, dx)) },
    );
  }

  /** Walls from the clicked points, one per stretch, joined to each other and to walls already there. */
  private finishWalls(closed: boolean): ToolStep {
    const { env, def } = this;
    if (!def) return err('There is no generator for walls');
    const pts = this.points;
    const base = def.defaults({ settings: env.doc.settings, catalog: env.resolver }) as Record<
      string,
      unknown
    >;
    const stretches = pts.slice(0, -1).map((a, i) => [a, pts[i + 1]!] as const);
    if (closed) stretches.push([pts[pts.length - 1]!, pts[0]!]);
    const lines: WallLine[] = [];
    // only walls on the same level can join (the floors above and below stand over the same ground)
    const levelId =
      env.activeLevelId && env.doc.levels[env.activeLevelId] ? env.activeLevelId : null;
    const sameLevel = (a: Assembly): boolean =>
      levelId ? a.host.kind === 'level' && a.host.levelId === levelId : a.host.kind === 'site';
    const existing = Object.values(env.doc.assemblies).filter(
      (a) => a.type === 'wall' && sameLevel(a),
    );
    for (const a of existing) lines.push(wallLine(a));
    const made = stretches
      .filter(([a, b]) => Math.hypot(b.x - a.x, b.y - a.y) >= MIN)
      .map(([a, b]) => ({ id: env.ids(), a, b }));
    for (const m of made)
      lines.push({ id: m.id, start: { x: m.a.x, y: m.a.y }, end: { x: m.b.x, y: m.b.y } });
    const joins = joinWalls(lines);
    const n = existing.length;
    const commands: Command[] = [];
    made.forEach((m, i) => {
      const j = joins.get(m.id)!;
      const length = Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y);
      commands.push({
        type: 'assembly.create',
        payload: {
          assembly: {
            id: m.id,
            type: 'wall',
            name: `Wall ${n + i + 1}`,
            typeVersion: def.version,
            phaseCreatedId: env.doc.settings.currentPhaseId,
            host: { kind: 'site' },
            placement: {
              position: m.a,
              rotation: quatRotationZ(Math.atan2(m.b.y - m.a.y, m.b.x - m.a.x)),
            },
            params: { ...base, length, ends: j.ends, tees: j.tees },
            relations: [],
            overrides: {},
          } as Assembly,
        },
      });
    });
    // relations are added once every wall exists; walls that were already there get their ends and tees brought up to date
    for (const [id, j] of joins) {
      const old = env.doc.assemblies[id];
      if (old) {
        const op = old.params as { ends?: unknown; tees?: unknown };
        if (
          JSON.stringify(op.ends) !== JSON.stringify(j.ends) ||
          JSON.stringify(op.tees ?? []) !== JSON.stringify(j.tees)
        )
          commands.push({
            type: 'assembly.updateParams',
            payload: { id, patch: { ends: j.ends, tees: j.tees } },
          });
      }
      if (j.relations.length > 0 || old?.relations.length)
        commands.push({
          type: 'assembly.setRelations',
          payload: { id, relations: [...j.relations] },
        });
    }
    this.points = [];
    if (made.length === 0) return err('Too short: draw each wall at least a foot long');
    for (const c of commands)
      if (c.type === 'assembly.create')
        this.putOnLevel((c.payload as { assembly: Assembly }).assembly);
    return {
      commands,
      label: made.length === 1 ? 'Add wall' : `Add ${made.length} walls`,
      done: true,
      select: made.map((m) => ({ kind: 'assembly' as const, id: m.id })),
    };
  }

  /** A door or window where the cursor is on a wall. */
  private openingAt(input: PointerInput): ToolStep {
    const { env, def } = this;
    if (!def) return err('There is no generator for openings');
    const hit = input.hit;
    const g = hit ? parseGeneratedPartId(hit.part.id) : null;
    const wall = g ? env.doc.assemblies[g.assemblyId] : undefined;
    if (!hit || !wall || wall.type !== 'wall') return err('Click on a wall to put it there');
    const local = transformPoint(invertTransform(worldTransformOf(env.doc, wall)), hit.point);
    const door = this.kind === 'door';
    const width = door ? 38 * IN : 36.5 * IN;
    const length = Number((wall.params as { length?: number }).length ?? 0);
    const offset = Math.round(local.x);
    if (offset - width / 2 - 2 * 38.1 < 0 || offset + width / 2 + 2 * 38.1 > length)
      return err('Too close to the end of the wall: click further along it');
    const base = def.defaults({ settings: env.doc.settings, catalog: env.resolver }) as Record<
      string,
      unknown
    >;
    const n = Object.values(env.doc.assemblies).filter((a) => a.type === 'opening').length;
    const id = env.ids();
    const assembly: Assembly = {
      id,
      type: 'opening',
      name: `${labelOf(this.kind)} ${n + 1}`,
      typeVersion: def.version,
      phaseCreatedId: env.doc.settings.currentPhaseId,
      host: { kind: 'assembly', assemblyId: wall.id },
      placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      params: {
        ...base,
        kind: this.kind,
        offset,
        sillHeight: door ? 0 : 36 * IN,
        roughWidth: width,
        roughHeight: door ? 82 * IN : 36.5 * IN,
      },
      relations: [],
      overrides: {},
    } as Assembly;
    return {
      commands: [{ type: 'assembly.create', payload: { assembly } }],
      label: `Add ${this.kind}`,
      done: false,
      select: [{ kind: 'assembly', id }],
    };
  }

  /** With a level chosen, a structure's assembly is built on that level: its height above the floor is then the level's. */
  private putOnLevel(a: Assembly): void {
    const id = this.env.activeLevelId;
    const level = id ? this.env.doc.levels[id] : undefined;
    if (!level || a.host.kind !== 'site' || !LEVEL_KINDS.has(this.kind)) return;
    const mutable = a as { host: Assembly['host']; placement: Transform };
    mutable.host = { kind: 'level', levelId: level.id };
    mutable.placement = {
      ...a.placement,
      position: { ...a.placement.position, z: a.placement.position.z - level.elevation },
    };
    if (level.defaultWallHeight && this.kind === 'wall')
      (a.params as Record<string, unknown>)['height'] = level.defaultWallHeight;
  }

  private create(
    position: Vec3,
    patch: Record<string, unknown>,
    more: Record<string, unknown>,
    extra: { host?: Assembly['host']; rotation?: Transform['rotation'] } = {},
  ): ToolStep {
    const { env, def } = this;
    if (!def) return err(`There is no generator for ${this.kind}`);
    const base = def.defaults({ settings: env.doc.settings, catalog: env.resolver }) as Record<
      string,
      unknown
    >;
    const params = { ...base, ...patch, ...more };
    const type = typeOf(this.kind);
    const n = Object.values(env.doc.assemblies).filter((a) => a.type === type).length;
    const id = env.ids();
    const assembly: Assembly = {
      id,
      type,
      name: `${labelOf(this.kind)} ${n + 1}`,
      typeVersion: def.version,
      phaseCreatedId: env.doc.settings.currentPhaseId,
      host: extra.host ?? { kind: 'site' },
      placement: { position, rotation: extra.rotation ?? { x: 0, y: 0, z: 0, w: 1 } },
      params,
      relations: [],
      overrides: {},
    } as Assembly;
    this.points = [];
    this.putOnLevel(assembly);
    return {
      commands: [{ type: 'assembly.create', payload: { assembly } }],
      label: `Add ${this.kind}`,
      done: true,
      select: [{ kind: 'assembly', id }],
    };
  }
}
