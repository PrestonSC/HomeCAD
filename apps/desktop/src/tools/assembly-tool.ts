import {
  createDefaultRegistry,
  worldTransformOf,
  type AssemblyDefinition,
} from '@homecad/assemblies';
import {
  invertTransform,
  quatRotationZ,
  transformPoint,
  type Assembly,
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
  'deck' | 'slab' | 'patio' | 'fence' | 'railing' | 'stair' | 'footing' | 'yardZone' | 'path';

export const ASSEMBLY_KINDS: ReadonlyArray<{ kind: AssemblyKind; label: string }> = [
  { kind: 'deck', label: 'Deck' },
  { kind: 'stair', label: 'Stairs' },
  { kind: 'railing', label: 'Railing' },
  { kind: 'fence', label: 'Fence' },
  { kind: 'patio', label: 'Patio' },
  { kind: 'slab', label: 'Slab' },
  { kind: 'footing', label: 'Footing' },
  { kind: 'yardZone', label: 'Yard zone' },
  { kind: 'path', label: 'Walkway' },
];

export const buildToolId = (k: AssemblyKind) => `build-${k}` as const;
export type BuildToolId = ReturnType<typeof buildToolId>;
export const isBuildTool = (id: string): id is BuildToolId => id.startsWith('build-');
export const kindOfBuildTool = (id: BuildToolId): AssemblyKind =>
  id.slice('build-'.length) as AssemblyKind;

const registry = createDefaultRegistry();
const MIN = 300; // mm: smaller than this is a click that did not move
const IN = 25.4;

type Mode = 'rect' | 'path' | 'stair' | 'point';
const MODE: Record<AssemblyKind, Mode> = {
  deck: 'rect',
  slab: 'rect',
  patio: 'rect',
  fence: 'path',
  railing: 'path',
  stair: 'stair',
  footing: 'point',
  yardZone: 'rect',
  path: 'path',
};

const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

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
    this.name = `Draw ${kind}`;
    this.mode = MODE[kind];
    this.def = registry.get(kind);
  }

  prompt(): string {
    const n = this.points.length;
    switch (this.mode) {
      case 'rect':
        return n === 0
          ? `${cap(this.kind)}: click a corner`
          : `${cap(this.kind)}: click the opposite corner, or type width,depth`;
      case 'path':
        return n === 0
          ? `${cap(this.kind)}: click the start`
          : `${cap(this.kind)}: click the next point, or type a length; Enter to finish`;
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
      case 'path':
        return this.points.length === 0 ? 'point' : 'length';
      case 'stair':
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
    }
  }

  private footingParams(): Record<string, unknown> {
    return { kind: 'pier' };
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
      },
      {},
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
    const n = Object.values(env.doc.assemblies).filter((a) => a.type === this.kind).length;
    const id = env.ids();
    const assembly: Assembly = {
      id,
      type: this.kind,
      name: `${cap(this.kind)} ${n + 1}`,
      typeVersion: def.version,
      phaseCreatedId: env.doc.settings.currentPhaseId,
      host: extra.host ?? { kind: 'site' },
      placement: { position, rotation: extra.rotation ?? { x: 0, y: 0, z: 0, w: 1 } },
      params,
      relations: [],
      overrides: {},
    } as Assembly;
    this.points = [];
    return {
      commands: [{ type: 'assembly.create', payload: { assembly } }],
      label: `Add ${this.kind}`,
      done: true,
      select: [{ kind: 'assembly', id }],
    };
  }
}
