import {
  createDefaultRegistry,
  FIXTURE_KINDS,
  FIXTURES,
  stairCalc,
  joinWalls,
  wallPreset,
  worldTransformOf,
  type AssemblyDefinition,
  type FixtureKind,
  type WallLine,
  finishedFace,
  profileSize,
  CEILING_KINDS,
  type CeilingKind,
} from '@homecad/assemblies';
import {
  add3,
  scale3,
  invertTransform,
  parseGeneratedPartId,
  quatRotationZ,
  quatYaw,
  transformPoint,
  type Assembly,
  type Command,
  type Transform,
  type Vec3,
  composeTransforms,
  transformToMat4,
} from '@homecad/core';
import {
  joistExtentsOf,
  wallBayAt,
  snapBoxBesideJoist,
  snapBoxToStud,
  snapHeight,
  snapRecessedOffJoists,
  studExtentsOf,
} from './stud-snap';
import {
  fromPlane,
  offsetPolygons,
  planeFrame,
  pointInPolygon,
  rotationOnPlane,
  toPlane,
} from '@homecad/geometry';
import type { Entry, Expected } from './numeric-entry';
import { onPlane } from './place-tool';
import {
  err,
  NO_PREVIEW,
  type PointerInput,
  type PreviewBox,
  type Preview,
  type Tool,
  type ToolEnv,
  type ToolStep,
  lengthLabel,
  lengthText,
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
  | 'interiorWall'
  | 'floor'
  | 'foundation'
  | 'masonryWall'
  | 'retainingWall'
  | 'pool'
  | 'cabinetRun'
  | FixtureKind
  | 'door'
  | 'window'
  | 'wallBox'
  | 'cased'
  | 'closet'
  | 'rack'
  | 'ceilingMount'
  | 'ceilingRecessed';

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
  { kind: 'interiorWall', label: 'Interior wall' },
  { kind: 'door', label: 'Door' },
  { kind: 'window', label: 'Window' },
  { kind: 'cased', label: 'Open doorway (cased opening)' },
  { kind: 'closet', label: 'Closet shelves and rod' },
  { kind: 'wallBox', label: 'Outlet or switch box' },
  { kind: 'rack', label: 'Equipment rack' },
  { kind: 'ceilingMount', label: 'Ceiling light (on a box)' },
  { kind: 'ceilingRecessed', label: 'Recessed light (no box)' },
  { kind: 'floor', label: 'Floor' },
  { kind: 'foundation', label: 'Foundation' },
  { kind: 'masonryWall', label: 'Masonry wall' },
  { kind: 'retainingWall', label: 'Retaining wall' },
  { kind: 'pool', label: 'Pool' },
  { kind: 'cabinetRun', label: 'Cabinets' },
  ...FIXTURE_KINDS.map((k) => ({ kind: k, label: FIXTURES[k].label })),
];

const labelOf = (k: AssemblyKind): string => ASSEMBLY_KINDS.find((x) => x.kind === k)?.label ?? k;

export const buildToolId = (k: AssemblyKind) => `build-${k}` as const;
export type BuildToolId = ReturnType<typeof buildToolId>;
export const isBuildTool = (id: string): id is BuildToolId => id.startsWith('build-');
export const kindOfBuildTool = (id: BuildToolId): AssemblyKind =>
  id.slice('build-'.length) as AssemblyKind;

const registry = createDefaultRegistry();

/** The nearest point on a closed ring to `p`, and how far away it is. */
function nearestOnRing(
  ring: ReadonlyArray<{ x: number; y: number }>,
  p: { x: number; y: number },
): { point: { x: number; y: number }; d: number } {
  let best = { point: ring[0]!, d: Infinity };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const sx = b.x - a.x;
    const sy = b.y - a.y;
    const t = Math.max(
      0,
      Math.min(1, ((p.x - a.x) * sx + (p.y - a.y) * sy) / (sx * sx + sy * sy || 1)),
    );
    const q = { x: a.x + sx * t, y: a.y + sy * t };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < best.d) best = { point: q, d };
  }
  return best;
}
/** Highest the operating handle of a breaker may be: 6 ft 7 in (NEC 240.24(A)). */
const MAX_BREAKER = 79 * 25.4;
/** The top breaker sits this far below the top of the can. */
const PANEL_TOP_MARGIN = 90;
/** The bottom of a panel so that its top breaker is a comfortable 6 ft up at most: 4 ft for a 30 in can, lower for a taller one. */
const panelMount = (can: number): number =>
  Math.min(1200, MAX_BREAKER + PANEL_TOP_MARGIN - can - 120);
/** The electrical fixtures that are fixed to a wall: they snap to it and to a stud, at the height they are usually mounted. */
const WALL_FIXTURES = [
  'panel',
  'subpanel',
  'disconnect',
  'meter',
  'mediaPanel',
  'receptacle',
  'gfciReceptacle',
  'outdoorReceptacle',
  'rangeOutlet',
  'dryerOutlet',
  'switch',
  'switch3way',
  'dimmer',
  'vanityLight',
  'exteriorLight',
  'sconce',
  'floodLight',
  'dataJack',
  'coaxJack',
] as FixtureKind[];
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
  rack: 'point',
  yardZone: 'rect',
  groundPaint: 'rect',
  path: 'path',
  wall: 'walls',
  interiorWall: 'walls',
  floor: 'rect',
  foundation: 'rect',
  masonryWall: 'line',
  retainingWall: 'line',
  pool: 'rect',
  cabinetRun: 'line',
  ...(Object.fromEntries(FIXTURE_KINDS.map((k) => [k, 'line'])) as Record<FixtureKind, Mode>),
  // a panel goes on a wall, in a stud bay (it can still be put down anywhere else)
  panel: 'host',
  subpanel: 'host',
  door: 'host',
  window: 'host',
  wallBox: 'host',
  cased: 'host',
  closet: 'host',
  ceilingMount: 'host',
  ceilingRecessed: 'host',
};
// everything that is fixed to a wall goes on one: panels in a stud bay, devices beside a stud, at their usual height (each can still be put down anywhere else)
for (const k of WALL_FIXTURES) MODE[k] = 'host';

/** Doors and windows are both `opening` assemblies. */
const typeOf = (k: AssemblyKind): Assembly['type'] =>
  k === 'door' || k === 'window' || k === 'cased'
    ? 'opening'
    : k === 'ceilingMount' || k === 'ceilingRecessed'
      ? 'ceilingFixture'
      : k === 'groundPaint'
        ? 'yardZone'
        : isFixtureKind(k)
          ? 'fixture'
          : k === 'interiorWall'
            ? 'wall'
            : k;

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

const IN_MM = 25.4;
/**
 * A new masonry wall starts as the usual block wall: 8 inch block with its half blocks and lintels, a #4 bar every 32 inches standing
 * in the cores (the cores with a bar are filled), on a 16 by 8 inch footing. Brick, other block sizes, and any of the rest are set in
 * Properties afterward.
 */
const STANDARD_BLOCK_WALL = {
  unitItem: 'masonry.cmu.8x8x16',
  halfItem: 'masonry.cmu.8x8x8-half',
  lintelItem: 'masonry.cmu.8x8x16-lintel',
  hollow: true,
  reinforcement: {
    verticalItem: 'concrete.rebar.4',
    verticalSpacing: 32 * IN_MM,
    embed: 24 * IN_MM,
    groutItem: 'masonry.grout.coarse',
    groutFill: 'reinforcedCells',
  },
  footing: {
    width: 16 * IN_MM,
    depth: 8 * IN_MM,
    item: 'concrete.mix.general',
    barItem: 'concrete.rebar.4',
    bars: 2,
    cover: 3 * IN_MM,
  },
};

/** What belongs to a floor of a building rather than to the site. */
const LEVEL_KINDS: ReadonlySet<AssemblyKind> = new Set([
  'wall',
  'interiorWall',
  'floor',
  'foundation',
  ...FIXTURE_KINDS,
]);

const LINE_NAMES: Partial<Record<AssemblyKind, string>> = {
  masonryWall: 'Masonry wall',
  retainingWall: 'Retaining wall (the exposed face is on the right as you draw)',
  cabinetRun: 'Cabinets (the fronts face the right as you draw)',
  ...(Object.fromEntries(
    FIXTURE_KINDS.map((k) => [
      k,
      FIXTURES[k].label + ' (click its back at the wall, then the way it faces)',
    ]),
  ) as Partial<Record<AssemblyKind, string>>),
};
export const isFixtureKind = (k: string): k is FixtureKind =>
  (FIXTURE_KINDS as readonly string[]).includes(k);

/**
 * Draws a new assembly (ui-ux.md §2). A deck, slab or patio takes two corners (or a typed width and depth); a fence or railing
 * takes points along its path (Enter finishes); stairs take the middle of the top step and the direction they go down; a footing takes a click.
 * A railing drawn with a deck selected stands on that deck, and stairs take their rise from it.
 */
export class AssemblyTool implements Tool {
  readonly id: BuildToolId;
  readonly name: string;
  private readonly mode: Mode;
  private points: Vec3[] = [];
  private cursor: Vec3 | null = null;
  /** The last pointer position over the view, for the box ghost. */
  private hoverInput: PointerInput | null = null;
  private readonly def: AssemblyDefinition | undefined;

  /** Settings that replace the defaults of what is built (a deeper stud, another block), set by whoever asked for it. */
  overrides: Record<string, unknown> = {};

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
        return this.kind === 'wallBox'
          ? 'Box: click the face of a wall where it goes. It lands beside the nearest stud; Alt keeps it where you click'
          : this.kind === 'ceilingMount'
            ? 'Ceiling light: click the ceiling where it goes. Its box lands beside the nearest joist; Alt keeps it where you click'
            : this.kind === 'ceilingRecessed'
              ? 'Recessed light: click the ceiling where it goes. It moves into the bay if it is on a joist; Alt keeps it where you click'
              : this.kind === 'closet'
                ? 'Closet: click the wall at the middle of the closet. It goes on the side you click and is 6 ft wide by 2 ft deep; change it in Properties'
                : this.kind === 'cased'
                  ? 'Open doorway: click on a wall where it goes. It is framed and cased with no door in it; change its size in Properties'
                  : `${labelOf(this.kind)}: click on a wall where it goes`;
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
          ? 'Stairs: click the middle of the top step, where they meet the deck or floor'
          : 'Stairs: click the way they go down (they reach as far as their rise needs)';
      case 'point':
        return this.kind === 'rack'
          ? 'Equipment rack: click the floor where it stands'
          : 'Footing: click where it goes';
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
    this.altHeld = input.alt;
    this.cursor = this.railSnap(onPlane(this.env, input.point));
    this.hoverInput =
      this.kind === 'wallBox' ||
      this.isCeilingKind ||
      this.isOpeningKind ||
      this.kind === 'closet' ||
      this.isPanelKind
        ? input
        : null;
  }

  click(input: PointerInput): ToolStep | undefined {
    this.altHeld = input.alt;
    if (this.mode === 'host')
      return this.kind === 'wallBox'
        ? this.boxAt(input)
        : this.isCeilingKind
          ? this.ceilingAt(input)
          : this.kind === 'closet'
            ? this.closetAt(input)
            : this.isPanelKind
              ? this.panelAt(input)
              : this.openingAt(input);
    return this.add(this.railSnap(onPlane(this.env, input.point)));
  }

  /** A railing as it is drawn: a post at each point and at the cursor, with rails and balusters filling in between. */
  private railingGhost(): Preview {
    const cursor = this.cursor!;
    const pts = [...this.points];
    const last = pts.at(-1);
    if (!last || Math.hypot(cursor.x - last.x, cursor.y - last.y) > 1) pts.push(cursor);
    const post = 89;
    const height = 1067;
    const boxes: PreviewBox[] = pts.map((q) => ({
      matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, q.x, q.y, q.z, 1],
      min: { x: -post / 2, y: -post / 2, z: 0 },
      max: { x: post / 2, y: post / 2, z: height },
    }));
    const lines: Array<readonly [Vec3, Vec3]> = [];
    let run = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      run += len;
      const at = (t: number, z: number): Vec3 => ({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t + z,
      });
      for (const z of [height, 90]) lines.push([at(0, z), at(1, z)]);
      const n = Math.floor(len / 100);
      for (let k = 1; k < n; k++) lines.push([at(k / n, 90), at(k / n, height)]);
    }
    return {
      boxes,
      lines,
      markers: [cursor],
      label:
        pts.length > 1
          ? `${(run / IN / 12).toFixed(1)} ft of railing · click for the next post · Enter to finish · Alt: no snapping`
          : 'click to put the first post down (it snaps to a deck’s corners and edges)',
    };
  }

  /** Drawing a railing near a deck: the point jumps to the deck's corner or edge (Alt: free). */
  private railSnap(p: Vec3): Vec3 {
    if (this.kind !== 'railing' || this.mode !== 'path' || this.altHeld) return p;
    let best: { d: number; at: Vec3 } | null = null;
    for (const deck of Object.values(this.env.doc.assemblies)) {
      if (deck.type !== 'deck') continue;
      const ring = (
        deck.params['outline'] as { outer?: Array<{ x: number; y: number }> } | undefined
      )?.outer;
      if (!ring || ring.length < 3) continue;
      const world = worldTransformOf(this.env.doc, deck);
      const l = transformPoint(invertTransform(world), p);
      const corner = ring.find((c) => Math.hypot(c.x - l.x, c.y - l.y) < 500);
      const on = corner ? { point: corner, d: 0 } : nearestOnRing(ring, l);
      if (on.d > 600 || (best && on.d >= best.d)) continue;
      const w = transformPoint(world, { x: on.point.x, y: on.point.y, z: 0 });
      best = { d: on.d, at: { x: w.x, y: w.y, z: w.z + Number(deck.params['height'] ?? 0) } };
    }
    return best ? best.at : p;
  }

  numeric(entry: Entry): ToolStep | undefined {
    // typed numbers are exact: no snapping to a deck's edge
    const was = this.altHeld;
    this.altHeld = true;
    try {
      return this.numericEntry(entry);
    } finally {
      this.altHeld = was;
    }
  }

  private numericEntry(entry: Entry): ToolStep | undefined {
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
    if (this.kind === 'wallBox') return this.boxGhost() ?? NO_PREVIEW;
    if (this.isOpeningKind) return this.openingGhost() ?? NO_PREVIEW;
    if (this.kind === 'closet') return this.closetGhost() ?? NO_PREVIEW;
    if (this.isPanelKind) return this.panelGhost() ?? NO_PREVIEW;
    if (this.isCeilingKind) return this.ceilingGhost() ?? NO_PREVIEW;
    const pts = this.cursor ? [...this.points, this.cursor] : this.points;
    if (this.points.length === 0) {
      const ghost = this.pointGhost();
      if (ghost) return ghost;
    }
    if (pts.length === 0) return NO_PREVIEW;
    if (this.kind === 'railing' && this.mode === 'path' && this.cursor) return this.railingGhost();
    if (this.mode === 'rect' && this.points.length === 1 && this.cursor) {
      const a = this.points[0]!;
      const [p0, p1] = [toPlane(this.env.plane, a), toPlane(this.env.plane, this.cursor)];
      const c = (x: number, y: number) => fromPlane(this.env.plane, x, y, 0);
      const corners = [c(p0.x, p0.y), c(p1.x, p0.y), c(p1.x, p1.y), c(p0.x, p1.y)];
      return {
        boxes: [],
        lines: corners.map((q, i) => [q, corners[(i + 1) % 4]!] as const),
        markers: [a],
        label: `${lengthText(Math.abs(p1.x - p0.x), this.env.units)} × ${lengthText(Math.abs(p1.y - p0.y), this.env.units)}`,
      };
    }
    if (this.mode === 'stair' && this.points.length === 0 && this.cursor && !this.altHeld) {
      const snap = this.deckEdgeAt(this.cursor);
      if (snap) {
        this.stairDeck = snap.deck;
        const lay = this.stairLayout(snap.top, add3(snap.top, scale3(snap.out, 1000)));
        this.stairDeck = null;
        if (lay)
          return {
            boxes: [],
            lines: lay.corners.map((q, i) => [q, lay.corners[(i + 1) % 4]!] as const),
            markers: [snap.top],
            label: `Stairs on the deck: ${lay.calc.risers} risers of ${(lay.calc.riser / IN).toFixed(2)}" · reaches ${(lay.calc.totalRun / IN).toFixed(0)}" out · Alt to draw them by hand`,
          };
      }
    }
    if (this.mode === 'stair' && this.points.length === 1 && this.cursor) {
      const lay = this.stairLayout(this.points[0]!, this.cursor);
      if (lay)
        return {
          boxes: [],
          lines: lay.corners.map((q, i) => [q, lay.corners[(i + 1) % 4]!] as const),
          markers: [this.points[0]!],
          label: `${lay.calc.risers} risers of ${(lay.calc.riser / IN).toFixed(2)}" · ${(lay.calc.tread / IN).toFixed(0)}" treads · reaches ${(lay.calc.totalRun / IN).toFixed(0)}" out`,
        };
    }
    const last =
      pts.length >= 2 ? lengthLabel(pts.at(-2)!, pts.at(-1)!, this.env.units) : undefined;
    return {
      boxes: [],
      lines: pts.slice(1).map((q, i) => [pts[i]!, q] as const),
      markers: this.points,
      ...(last ? { label: last } : {}),
    };
  }

  /**
   * A shadow of what a click would place, where the cursor is, before the first click: a fixture's own size, or the footprint of a
   * rack, tree or footing as it is made by default. `null` for tools that are drawn out with several points (they show their lines).
   */
  private pointGhost(): Preview | null {
    const c = this.cursor;
    if (!c || !this.def) return null;
    const { env } = this;
    let min: Vec3 | null = null;
    let max: Vec3 | null = null;
    if (isFixtureKind(this.kind)) {
      const size = env.resolver.get(FIXTURES[this.kind].item)?.unit?.size;
      if (size) {
        min = { x: -size.x / 2, y: -size.y / 2, z: 0 };
        max = { x: size.x / 2, y: size.y / 2, z: size.z };
      }
    } else if (MODE[this.kind] === 'point') {
      const params = this.def.defaults({ settings: env.doc.settings, catalog: env.resolver });
      // a rack is its frame; anything else, its footprint
      const frame = env.resolver.get(String((params as { frame?: string }).frame ?? ''))?.unit
        ?.size;
      const fp = this.def.footprint?.(params as never);
      if (frame) {
        min = { x: -frame.x / 2, y: -frame.y / 2, z: 0 };
        max = { x: frame.x / 2, y: frame.y / 2, z: frame.z };
      } else if (fp) {
        const xs = fp.outer.map((q) => q.x);
        const ys = fp.outer.map((q) => q.y);
        min = { x: Math.min(...xs), y: Math.min(...ys), z: 0 };
        max = { x: Math.max(...xs), y: Math.max(...ys), z: this.kind === 'rack' ? 2000 : 300 };
      }
    }
    if (!min || !max) return null;
    return {
      boxes: [
        {
          matrix: [
            ...transformToMat4({
              position: c,
              rotation: rotationOnPlane(env.plane, planeFrame(env.plane).x),
            }),
          ],
          min,
          max,
        },
      ],
      lines: [],
      markers: [c],
    };
  }

  /**
   * Where stairs go: the first click is the middle of the top step, at the deck or floor, and the second says which way they go
   * down. They reach out as far as their rise needs, so the person never has to guess the length.
   */
  private stairLayout(top: Vec3, toward: Vec3) {
    const dx = toward.x - top.x;
    const dy = toward.y - top.y;
    const l = Math.hypot(dx, dy);
    if (l < 1 || !this.def) return null;
    const deck = this.stairDeck ?? this.selectedDeck();
    const rise = deck ? Number(deck.params['height'] ?? 30 * IN) : (this.riseOverride ?? undefined);
    const base = this.def.defaults({
      settings: this.env.doc.settings,
      catalog: this.env.resolver,
    }) as Record<string, number>;
    const totalRise = rise ?? base['totalRise']!;
    const width = base['width']!;
    const calc = stairCalc(totalRise, base['maxRiser']!, base['minTread']!);
    // the stair's own x axis climbs from the foot to the top, so it points back toward the click point's side
    const ux = -dx / l;
    const uy = -dy / l;
    const yx = -uy;
    const yy = ux;
    const origin = {
      x: top.x - calc.totalRun * ux - (width / 2) * yx,
      y: top.y - calc.totalRun * uy - (width / 2) * yy,
      z: top.z,
    };
    const at = (x: number, y: number): Vec3 => ({
      x: origin.x + x * ux + y * yx,
      y: origin.y + x * uy + y * yy,
      z: top.z,
    });
    const corners = [at(0, 0), at(calc.totalRun, 0), at(calc.totalRun, width), at(0, width)];
    return { origin, ux, uy, totalRise, calc, corners, rise };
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
          // near the open edge of a deck, one click puts stairs there, square to the edge, down from the deck (Alt: draw them by hand)
          const snap = this.altHeld ? null : this.deckEdgeAt(p);
          if (snap) {
            this.stairDeck = snap.deck;
            const step = this.finishStair(snap.top, add3(snap.top, scale3(snap.out, 1000)));
            this.stairDeck = null;
            return step;
          }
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

  /** Set while stairs are being put on a deck: the deck they take their rise from. */
  private stairDeck: Assembly | null = null;
  /** Alt is held: no snapping to a deck's edge. */
  private altHeld = false;

  /**
   * The open edge of a deck near `p`: where stairs would go (their top at the rim's outer face, centred on the click, or on the middle
   * of the edge when that is near), and which way is out. The side against the house is not an edge stairs go on.
   */
  private deckEdgeAt(p: Vec3): { deck: Assembly; top: Vec3; out: Vec3; width: number } | null {
    const { env } = this;
    let best: { deck: Assembly; top: Vec3; out: Vec3; width: number; d: number } | null = null;
    for (const deck of Object.values(env.doc.assemblies)) {
      if (deck.type !== 'deck') continue;
      const ring = (
        deck.params['outline'] as { outer?: Array<{ x: number; y: number }> } | undefined
      )?.outer;
      if (!ring || ring.length < 3) continue;
      const world = worldTransformOf(env.doc, deck);
      const inv = invertTransform(world);
      const n = ring.length;
      const att = deck.params['attachment'] as { kind?: string; edgeIndex?: number } | undefined;
      const ledger = att?.kind === 'ledger' ? (att.edgeIndex ?? 0) % n : -1;
      let area = 0;
      ring.forEach((q, i) => {
        const o = ring[(i + 1) % n]!;
        area += q.x * o.y - o.x * q.y;
      });
      const ccw = area > 0;
      const overhang = Number(
        (deck.params['decking'] as { overhang?: number } | undefined)?.overhang ?? 19.05,
      );
      const width =
        Number(
          registry.get('stair')?.defaults({ settings: env.doc.settings, catalog: env.resolver }) &&
            (
              registry
                .get('stair')!
                .defaults({ settings: env.doc.settings, catalog: env.resolver }) as {
                width?: number;
              }
            ).width,
        ) || 36 * IN;
      const local = transformPoint(inv, p);
      for (let i = 0; i < n; i++) {
        if (i === ledger) continue;
        const a = ring[i]!;
        const b = ring[(i + 1) % n]!;
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < width + 100) continue;
        const dx = (b.x - a.x) / len;
        const dy = (b.y - a.y) / len;
        const t = Math.max(0, Math.min(len, (local.x - a.x) * dx + (local.y - a.y) * dy));
        const d = Math.hypot(a.x + dx * t - local.x, a.y + dy * t - local.y);
        if (d > 700 || (best && d >= best.d)) continue;
        const out = ccw ? { x: dy, y: -dx } : { x: -dy, y: dx };
        // centred where you clicked, kept on the edge, and drawn to the middle when that is near
        let s = Math.max(width / 2, Math.min(len - width / 2, t));
        if (Math.abs(s - len / 2) < 300) s = len / 2;
        const top = transformPoint(world, {
          x: a.x + dx * s - out.x * overhang,
          y: a.y + dy * s - out.y * overhang,
          z: 0,
        });
        const o = transformPoint(world, { x: a.x + dx * s + out.x, y: a.y + dy * s + out.y, z: 0 });
        const o0 = transformPoint(world, { x: a.x + dx * s, y: a.y + dy * s, z: 0 });
        const ow = { x: o.x - o0.x, y: o.y - o0.y, z: 0 };
        const ol = Math.hypot(ow.x, ow.y) || 1;
        best = {
          deck,
          top: { x: top.x, y: top.y, z: p.z },
          out: { x: ow.x / ol, y: ow.y / ol, z: 0 },
          width,
          d,
        };
      }
    }
    return best;
  }

  private footingParams(): Record<string, unknown> {
    return this.kind === 'tree' ? { kind: 'shade' } : this.kind === 'rack' ? {} : { kind: 'pier' };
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
    if (isFixtureKind(this.kind))
      // the fixture reaches along its +y, so turn it a quarter back from the way it faces
      return this.create(
        a,
        { kind: this.kind, raise: FIXTURES[this.kind].mount ?? 0 },
        {},
        { rotation: quatRotationZ(Math.atan2(dy, dx) - Math.PI / 2) },
      );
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

  /** For scripts that make stairs without a deck: the rise to use instead of the default. */
  riseOverride: number | null = null;

  private selectedDeck(): Assembly | undefined {
    for (const s of this.env.selection)
      if (s.kind === 'assembly' && this.env.doc.assemblies[s.id]?.type === 'deck')
        return this.env.doc.assemblies[s.id];
    return undefined;
  }

  /** The deck a railing is for: the one selected, or the one whose edge all of its points lie along. */
  /**
   * A guard round a deck's open sides in one go: along every edge but the one against the house (a freestanding deck is railed all
   * round), bolted to the outer joists like one drawn by hand. Gaps for the stairs are left to be cut by editing the path.
   */
  railingRound(deckId: string): ToolStep {
    const deck = this.env.doc.assemblies[deckId];
    const ring = (
      deck?.params['outline'] as { outer?: Array<{ x: number; y: number }> } | undefined
    )?.outer;
    if (!deck || deck.type !== 'deck' || !ring || ring.length < 3)
      return err('Select a deck first');
    const n = ring.length;
    const att = deck.params['attachment'] as { kind?: string; edgeIndex?: number } | undefined;
    const ledger = att?.kind === 'ledger' ? (att.edgeIndex ?? 0) % n : -1;
    const order =
      ledger >= 0
        ? Array.from({ length: n }, (_, k) => (ledger + 1 + k) % n)
        : [...Array.from({ length: n }, (_, k) => k), 0];
    const world = worldTransformOf(this.env.doc, deck);
    const pts = order.map((i) => {
      const w = transformPoint(world, { x: ring[i]!.x, y: ring[i]!.y, z: 0 });
      return { x: w.x, y: w.y, z: w.z };
    });
    // the guard stops where stairs arrive: cut every side at the stairs' width (a few inches of clear space at each end)
    const stairs = this.stairBoxes(deck);
    const runs: Vec3[][] = [];
    let cur: Vec3[] = [];
    const flush = (): void => {
      if (cur.length >= 2) runs.push(cur);
      cur = [];
    };
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      // the parts of this side the stairs cover, along it
      const cuts: Array<[number, number]> = [];
      for (const bx of stairs) {
        const near = [
          [bx.x0, bx.y0],
          [bx.x1, bx.y0],
          [bx.x1, bx.y1],
          [bx.x0, bx.y1],
        ].map(([x, y]) => ({
          d: Math.abs((x! - a.x) * -uy + (y! - a.y) * ux),
          t: (x! - a.x) * ux + (y! - a.y) * uy,
        }));
        // the stairs meet this side when some corner of their box is on it
        if (!near.some((q) => q.d < 400)) continue;
        const ts = near.filter((q) => q.d < 400).map((q) => q.t);
        cuts.push([Math.min(...ts), Math.max(...ts)]);
      }
      cuts.sort((p, q) => p[0] - q[0]);
      if (cur.length === 0) cur.push(a);
      let at = 0;
      for (const [c0, c1] of cuts) {
        if (c1 <= 0 || c0 >= len) continue;
        if (c0 > at + 1) cur.push({ x: a.x + ux * c0, y: a.y + uy * c0, z: a.z });
        flush();
        at = Math.max(at, c1);
        if (at < len - 1) cur.push({ x: a.x + ux * at, y: a.y + uy * at, z: a.z });
      }
      if (at < len - 1 || cuts.length === 0) cur.push(b);
      else flush();
    }
    flush();
    if (runs.length === 0) return err('The stairs take up every open side of the deck');
    const steps = runs.map((r) => {
      this.points = r;
      return this.deckRailing(deck, r.length > 0 && stairs.length === 0);
    });
    const bad = steps.find((x) => x.error);
    if (bad) return bad;
    return {
      commands: steps.flatMap((x) => x.commands ?? []),
      label: 'Add railing',
      done: true,
      select: steps.flatMap((x) => x.select ?? []),
    };
  }

  /** The footprints (x0, y0, x1, y1, in the world) of the stairs standing against a deck. */
  private stairBoxes(deck: Assembly): Array<{ x0: number; y0: number; x1: number; y1: number }> {
    const ring = (deck.params['outline'] as { outer: Array<{ x: number; y: number }> }).outer;
    const inv = invertTransform(worldTransformOf(this.env.doc, deck));
    const out: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
    for (const a of Object.values(this.env.doc.assemblies)) {
      if (a.type !== 'stair') continue;
      const ps = [...this.env.parts.values()].filter((p) => p.assemblyId === a.id && p.drawn);
      if (ps.length === 0) continue;
      const box = {
        x0: Math.min(...ps.map((p) => p.bbox.min.x)),
        y0: Math.min(...ps.map((p) => p.bbox.min.y)),
        x1: Math.max(...ps.map((p) => p.bbox.max.x)),
        y1: Math.max(...ps.map((p) => p.bbox.max.y)),
      };
      // against this deck: some corner of the stairs is within the rim's reach of its outline
      const corners = [
        [box.x0, box.y0],
        [box.x1, box.y0],
        [box.x1, box.y1],
        [box.x0, box.y1],
      ];
      if (
        corners.some(([x, y]) => {
          const l = transformPoint(inv, { x: x!, y: y!, z: 0 });
          return nearestOnRing(ring, l).d < 400;
        })
      )
        out.push(box);
    }
    return out;
  }

  private deckForPath(): Assembly | undefined {
    const chosen = this.selectedDeck();
    if (chosen) return chosen;
    for (const a of Object.values(this.env.doc.assemblies)) {
      if (a.type !== 'deck') continue;
      const ring = (a.params['outline'] as { outer?: Array<{ x: number; y: number }> } | undefined)
        ?.outer;
      if (!ring || ring.length < 3) continue;
      const inv = invertTransform(worldTransformOf(this.env.doc, a));
      const near = this.points.every((q) => {
        const l = transformPoint(inv, q);
        return nearestOnRing(ring, l).d < 450;
      });
      if (near) return a;
    }
    return undefined;
  }

  /**
   * A guard on a deck is bolted to the inside face of the outermost joist (the rim or end joist) with two through-bolts at each
   * post, the post reaching down alongside the joist. The path is moved onto that face (the deck's edge, less the decking's
   * overhang and the joist's thickness) and the posts go inside it.
   */
  private deckRailing(deck: Assembly, corners = true): ToolStep {
    const ring = (deck.params['outline'] as { outer: Array<{ x: number; y: number }> }).outer;
    const inv = invertTransform(worldTransformOf(this.env.doc, deck));
    const joist = this.env.resolver.get(
      String((deck.params['joists'] as { item?: string })?.item ?? ''),
    );
    const decking = this.env.resolver.get(
      String((deck.params['decking'] as { item?: string })?.item ?? ''),
    );
    const sizeOf = (i: typeof joist): [number, number] =>
      i?.profile?.type === 'rect' ? [i.profile.width, i.profile.thickness] : [184.15, 38.1];
    const [jw, jt] = sizeOf(joist);
    const dt = sizeOf(decking)[1];
    const overhang = Number((deck.params['decking'] as { overhang?: number })?.overhang ?? 19.05);
    const height = Number(deck.params['height'] ?? 914.4);
    const inner = offsetPolygons([{ outer: ring }], -(overhang + jt))[0]?.outer ?? ring;
    const path: Array<{ x: number; y: number; z: number }> = [];
    for (const q of this.points) {
      const l = transformPoint(inv, q);
      const onInner = nearestOnRing(inner, l);
      // a click near a corner of the deck goes to the corner
      const corner = corners
        ? inner.find((c) => Math.hypot(c.x - l.x, c.y - l.y) < 500)
        : undefined;
      const at = corner ?? onInner.point;
      if (!path.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < 1))
        path.push({ x: at.x, y: at.y, z: height });
    }
    if (path.length < 2)
      return err('Click at least two different points along the edge of the deck');
    const a = path[0]!;
    const b = path[1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const left = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
    const probe = { x: (a.x + b.x) / 2 + left.x * 60, y: (a.y + b.y) / 2 + left.y * 60 };
    const side = pointInPolygon(probe, { outer: ring }) ? 'left' : 'right';
    const mount = {
      kind: 'bolted',
      side,
      memberThickness: jt,
      postBottom: -(dt + jw),
      boltZ: [-dt - jt, -dt - jw + jt],
    };
    return this.create(
      { x: 0, y: 0, z: 0 },
      { path, mount },
      {},
      { host: { kind: 'assembly', assemblyId: deck.id } },
    );
  }

  private finishPath(): ToolStep {
    const origin = this.points[0]!;
    const deck = this.kind === 'railing' ? this.deckForPath() : undefined;
    if (deck) return this.deckRailing(deck);
    const path = this.points.map((q) =>
      this.kind === 'railing'
        ? { x: q.x - origin.x, y: q.y - origin.y, z: 0 }
        : { x: q.x - origin.x, y: q.y - origin.y },
    );
    return this.create(origin, this.kind === 'path' ? { centerline: path } : { path }, {});
  }

  private finishStair(a: Vec3, b: Vec3): ToolStep {
    const lay = this.stairLayout(a, b);
    if (!lay) {
      this.points = [];
      return err('Click a second point to show which way the stairs go down');
    }
    const step = this.create(
      lay.origin,
      lay.rise ? { totalRise: lay.rise } : {},
      {},
      { rotation: quatRotationZ(Math.atan2(lay.uy, lay.ux)) },
    );
    return this.withStairRails(step);
  }

  /** Stairs with four or more risers need a handrail, and open sides over 30" a guard: both are a railing bolted to each outer stringer. */
  private withStairRails(step: ToolStep): ToolStep {
    const create = step.commands?.[0] as { payload: { assembly: Assembly } } | undefined;
    const stair = create?.payload.assembly;
    const railDef = registry.get('railing');
    if (!stair || !railDef || step.error) return step;
    const p = stair.params as {
      totalRise: number;
      width: number;
      maxRiser: number;
      minTread: number;
    };
    const calc = stairCalc(p.totalRise, p.maxRiser, p.minTread);
    if (calc.risers < 4) return step;
    const stringer = this.env.resolver.get(
      String((stair.params['stringer'] as { item?: string })?.item ?? ''),
    );
    const sw = stringer?.profile?.type === 'rect' ? stringer.profile.width : 11.25 * IN;
    const st = stringer?.profile?.type === 'rect' ? stringer.profile.thickness : 1.5 * IN;
    const cos = Math.cos(calc.angle);
    const drop = sw / cos; // the stringer's depth, straight down from the nose line
    // under the notches the board is solid from this depth down (the notch is a right triangle: riser by tread)
    const notchDown = (calc.riser * calc.tread) / Math.hypot(calc.riser, calc.tread) / cos;
    const solid = drop - notchDown;
    // posts stand over solid board: not at the very foot (the stringer's tip) or the very top
    const x0 = sw * Math.sin(calc.angle) + 3.5 * IN;
    const x1 = Math.max(x0 + 1, calc.totalRun - 6 * IN);
    const zOn = (x: number): number => calc.riser * (1 + x / calc.tread);
    const base = railDef.defaults({
      settings: this.env.doc.settings,
      catalog: this.env.resolver,
    }) as Record<string, unknown>;
    const rails: Command[] = [];
    for (const side of ['right', 'left'] as const) {
      const y = side === 'right' ? 0 : p.width;
      const id = this.env.ids();
      const railing = {
        id,
        type: 'railing',
        name: `Stair ${side === 'right' ? 'right' : 'left'} rail`,
        typeVersion: railDef.version,
        phaseCreatedId: stair.phaseCreatedId,
        host: { kind: 'assembly', assemblyId: stair.id },
        placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
        params: {
          ...base,
          path: [
            { x: x0, y, z: zOn(x0) },
            { x: x1, y, z: zOn(x1) },
          ],
          // a graspable handrail (a 2x2: 6" round the edge) at 36" over the noses; the posts are bolted to the outside of the
          // outer stringers, two bolts each, both through solid board under the notches
          topRail: 'pt-lumber.gc.2x2',
          mount: {
            kind: 'bolted',
            side,
            memberThickness: st,
            postBottom: -(drop - 12.7),
            boltZ: [-(notchDown + 0.3 * solid), -(notchDown + 0.75 * solid)],
          },
        },
        relations: [],
        overrides: {},
      } as Assembly;
      rails.push({ type: 'assembly.create', payload: { assembly: railing } } as Command);
    }
    return { ...step, commands: [...(step.commands ?? []), ...rails] };
  }

  /**
   * Builds this kind of thing along a sketch: walls along its lines (a closed shape is a closed room), a masonry wall along its path,
   * or an outlined thing (slab, foundation, floor, patio, deck, pool…) over a closed shape. The sketch itself stays where it is.
   */
  fromSketch(points: readonly Vec3[], closed: boolean): ToolStep {
    if (points.length < 2) return err('That sketch has no lines to build along');
    this.points = points.map((p) => ({ ...p }));
    const origin = this.points[0]!;
    const rel = this.points.map((q) => ({ x: q.x - origin.x, y: q.y - origin.y }));
    switch (this.mode) {
      case 'walls':
        return this.finishWalls(closed);
      case 'rect': {
        if (!closed || points.length < 3) {
          this.points = [];
          return err(
            'This needs a closed shape: sketch a rectangle, or click the first point again to close it',
          );
        }
        const minX = Math.min(...this.points.map((q) => q.x));
        const minY = Math.min(...this.points.map((q) => q.y));
        const at = { x: minX, y: minY, z: origin.z };
        const outer = this.points.map((q) => ({ x: q.x - minX, y: q.y - minY }));
        if (this.kind === 'pool')
          return this.create(at, { shape: { kind: 'freeform', outline: outer } }, {});
        return this.create(
          at,
          { outline: { outer } },
          this.kind === 'groundPaint' ? { kind: 'groundPaint' } : {},
        );
      }
      case 'path':
        return this.finishPath();
      case 'line':
        if (this.kind === 'masonryWall' || this.kind === 'retainingWall')
          return this.create(origin, { path: rel, ...(closed ? { closed: true } : {}) }, {});
        this.points = [];
        return err('This cannot be built from a sketch');
      default:
        this.points = [];
        return err('This cannot be built from a sketch');
    }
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
    // an interior wall is clad with drywall on both faces and has no sheathing
    if (this.kind === 'interiorWall') base['layers'] = wallPreset('interior');
    Object.assign(base, this.overrides);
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
  /** An electrical box on the face of a wall, beside the nearest stud at a standard height (Alt: exactly where clicked). */
  /** Where a box would go for this pointer position, or why not: the same answer for the ghost and for the click. */
  private planBox(input: PointerInput):
    | {
        wall: Assembly;
        item: NonNullable<ReturnType<ToolEnv['resolver']['get']>>;
        size: Vec3;
        spot: {
          offset: number;
          height: number;
          stud: string | null;
          studSide: 'left' | 'right' | 'none';
        };
        side: 'interior' | 'exterior';
      }
    | { error: string } {
    const { env } = this;
    const hit = input.hit;
    const g = hit ? parseGeneratedPartId(hit.part.id) : null;
    const wall = g ? env.doc.assemblies[g.assemblyId] : undefined;
    if (!hit || !wall || wall.type !== 'wall')
      return { error: 'Click on the face of a wall to put it there' };
    const inv = invertTransform(worldTransformOf(env.doc, wall));
    const local = transformPoint(inv, hit.point);
    const n = transformPoint(inv, add3(hit.point, hit.normal));
    const ny = n.y - local.y;
    if (Math.abs(ny) < 0.5) return { error: 'Click on the flat face of the wall, not its edge' };
    const chosen = env.activeItemId ? env.resolver.get(env.activeItemId) : undefined;
    const item =
      chosen && chosen.tags?.includes('box') && chosen.unit && chosen.category === 'electrical'
        ? chosen
        : env.resolver.get('electrical.box.new-work-1gang');
    const size = item?.unit?.size;
    if (!item || !size) return { error: 'There is no box in the catalog' };
    const length = Number((wall.params as { length?: number }).length ?? 0);
    const spot = input.alt
      ? {
          offset: Math.round(local.x),
          height: snapHeight(local.z),
          stud: null,
          studSide: 'none' as const,
        }
      : snapBoxToStud(
          studExtentsOf(env.parts.values(), wall.id, inv),
          { x: local.x, z: local.z },
          size.x,
          length,
        );
    // never on top of another box on the same face
    const side = ny > 0 ? 'interior' : 'exterior';
    for (const other of Object.values(env.doc.assemblies)) {
      if (
        other.type !== 'wallBox' ||
        other.host.kind !== 'assembly' ||
        other.host.assemblyId !== wall.id
      )
        continue;
      const o = other.params as { offset?: number; height?: number; side?: string; item?: string };
      if ((o.side ?? 'interior') !== side) continue;
      const os = env.resolver.get(o.item ?? '')?.unit?.size ?? size;
      if (
        Math.abs((o.offset ?? 0) - spot.offset) < (os.x + size.x) / 2 &&
        Math.abs((o.height ?? 0) - spot.height) < (os.z + size.z) / 2
      )
        return { error: 'There is already a box there: pick a spot beside it' };
    }
    return { wall, item, size, spot, side };
  }

  /** A see-through box where the next click would put it, as the cursor moves over a wall. */
  private boxGhost(): Preview | null {
    const input = this.hoverInput;
    if (!input) return null;
    const plan = this.planBox(input);
    if ('error' in plan) return null;
    const { env } = this;
    const { wall, size, spot, side } = plan;
    const host = wall.params as {
      studItem?: string;
      layers?: Array<{ kind?: string; item?: string; side?: string }>;
    };
    const depthOf = (id: string): number =>
      id.startsWith('sheet:')
        ? (env.resolver.get(id.slice(6))?.sheet?.thickness ?? 0)
        : profileSize(env.resolver.get(id))[0];
    const face = finishedFace(host, side, depthOf);
    const sign = side === 'interior' ? 1 : -1;
    const yaw = side === 'interior' ? 0 : Math.PI;
    const local: Transform = {
      position: { x: spot.offset, y: sign * (face - size.y / 2), z: spot.height - size.z / 2 },
      rotation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
    };
    const world = composeTransforms(worldTransformOf(env.doc, wall), local);
    const inches = Math.round((spot.height / IN) * 2) / 2;
    return {
      boxes: [
        {
          matrix: [...transformToMat4(world)],
          min: { x: -size.x / 2, y: -size.y / 2, z: 0 },
          max: { x: size.x / 2, y: size.y / 2, z: size.z },
        },
      ],
      lines: [],
      markers: [],
      label: `${spot.stud ? 'Beside a stud' : 'No stud near'}, ${inches} in up`,
    };
  }

  /** The box tool wants to know what is under the cursor as it moves, to show where the box would land. */
  wantsHit(): boolean {
    return (
      this.kind === 'wallBox' ||
      this.isCeilingKind ||
      this.isOpeningKind ||
      this.kind === 'closet' ||
      this.isPanelKind
    );
  }

  /** A fixture that is fixed to a wall (panels, receptacles, switches, disconnects…). */
  private get isPanelKind(): boolean {
    return WALL_FIXTURES.includes(this.kind as FixtureKind);
  }

  private get isPanelCan(): boolean {
    return this.kind === 'panel' || this.kind === 'subpanel';
  }

  private get isOpeningKind(): boolean {
    return this.kind === 'door' || this.kind === 'window' || this.kind === 'cased';
  }

  private get isCeilingKind(): boolean {
    return this.kind === 'ceilingMount' || this.kind === 'ceilingRecessed';
  }

  /** Where a light would go for this pointer position on a ceiling, or why not. */
  private planCeiling(input: PointerInput):
    | {
        ceiling: Assembly;
        kind: CeilingKind;
        spot: {
          x: number;
          y: number;
          joist: 'none' | '+x' | '-x' | '+y' | '-y';
          joistId: string | null;
        };
      }
    | { error: string } {
    const { env } = this;
    const hit = input.hit;
    const g = hit ? parseGeneratedPartId(hit.part.id) : null;
    const ceiling = g ? env.doc.assemblies[g.assemblyId] : undefined;
    if (!hit || !ceiling || ceiling.type !== 'ceiling')
      return { error: 'Click on the underside of a ceiling to put it there' };
    const inv = invertTransform(worldTransformOf(env.doc, ceiling));
    const local = transformPoint(inv, hit.point);
    const n = transformPoint(inv, add3(hit.point, hit.normal));
    if (n.z - local.z > -0.5)
      return { error: 'Click on the underside of the ceiling, not its top or edge' };
    // which light: the one chosen in the Catalog, when it is one of these, else the usual one
    const boxed = this.kind === 'ceilingMount';
    const ids = (Object.keys(CEILING_KINDS) as CeilingKind[]).filter(
      (k) => (CEILING_KINDS[k].box !== null) === boxed,
    );
    const chosen = ids.find((k) => CEILING_KINDS[k].light === env.activeItemId);
    const kind: CeilingKind = chosen ?? (boxed ? 'flush' : 'recessed');
    const joists = joistExtentsOf(env.parts.values(), inv);
    const at = { x: local.x, y: local.y };
    const spec = CEILING_KINDS[kind];
    const spot = input.alt
      ? { x: Math.round(at.x), y: Math.round(at.y), joist: 'none' as const, joistId: null }
      : spec.box !== null
        ? snapBoxBesideJoist(joists, at, env.resolver.get(spec.box)?.unit?.size.x ?? 100)
        : snapRecessedOffJoists(joists, at, spec.hole);
    return { ceiling, kind, spot };
  }

  /** A see-through light where the next click would put it. */
  private ceilingGhost(): Preview | null {
    const input = this.hoverInput;
    if (!input) return null;
    const plan = this.planCeiling(input);
    if ('error' in plan) return null;
    const { env } = this;
    const { ceiling, kind, spot } = plan;
    const spec = CEILING_KINDS[kind];
    const size = env.resolver.get(spec.light)?.unit?.size;
    if (!size) return null;
    const host = ceiling.params as { drywall?: { item?: string } };
    const t =
      env.resolver.get(host.drywall?.item ?? 'drywall.regular.5_8')?.sheet?.thickness ?? 15.9;
    const hanging = spec.box !== null;
    const local: Transform = {
      position: { x: spot.x, y: spot.y, z: -t - (hanging ? size.z : 0) },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
    };
    const world = composeTransforms(worldTransformOf(env.doc, ceiling), local);
    return {
      boxes: [
        {
          matrix: [...transformToMat4(world)],
          min: { x: -size.x / 2, y: -size.y / 2, z: 0 },
          max: { x: size.x / 2, y: size.y / 2, z: size.z },
        },
      ],
      lines: [],
      markers: [],
      label: `${spec.label}${spot.joistId ? ', beside a joist' : spec.box === null ? '' : ', no joist near'}`,
    };
  }

  private ceilingAt(input: PointerInput): ToolStep {
    const { env, def } = this;
    if (!def) return err('There is no generator for ceiling lights');
    const plan = this.planCeiling(input);
    if ('error' in plan) return err(plan.error);
    const { ceiling, kind, spot } = plan;
    const base = def.defaults({ settings: env.doc.settings, catalog: env.resolver }) as Record<
      string,
      unknown
    >;
    const count = Object.values(env.doc.assemblies).filter(
      (a) => a.type === 'ceilingFixture',
    ).length;
    const id = env.ids();
    const assembly: Assembly = {
      id,
      type: 'ceilingFixture',
      name: `${CEILING_KINDS[kind].label.replace(/ \(.*\)$/, '')} ${count + 1}`,
      typeVersion: def.version,
      phaseCreatedId: env.doc.settings.currentPhaseId,
      host: { kind: 'assembly', assemblyId: ceiling.id },
      placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      params: { ...base, kind, x: spot.x, y: spot.y, joist: spot.joist },
      relations: [],
      overrides: {},
    } as Assembly;
    return {
      commands: [{ type: 'assembly.create', payload: { assembly } }],
      label: `Add ${CEILING_KINDS[kind].label.toLowerCase()}`,
      ...(spot.joistId
        ? { message: 'Beside a joist' }
        : spot.joist === 'none' && CEILING_KINDS[kind].box
          ? { message: 'No joist near: the box is where you clicked' }
          : {}),
      done: false,
      select: [{ kind: 'assembly', id }],
    };
  }

  private boxAt(input: PointerInput): ToolStep {
    const { env, def } = this;
    if (!def) return err('There is no generator for boxes');
    const plan = this.planBox(input);
    if ('error' in plan) return err(plan.error);
    const { wall, item, spot, side } = plan;
    const base = def.defaults({ settings: env.doc.settings, catalog: env.resolver }) as Record<
      string,
      unknown
    >;
    const count = Object.values(env.doc.assemblies).filter((a) => a.type === 'wallBox').length;
    const id = env.ids();
    const assembly: Assembly = {
      id,
      type: 'wallBox',
      name: `Box ${count + 1}`,
      typeVersion: def.version,
      phaseCreatedId: env.doc.settings.currentPhaseId,
      host: { kind: 'assembly', assemblyId: wall.id },
      placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      params: {
        ...base,
        item: item.id,
        offset: spot.offset,
        height: spot.height,
        side,
        studSide: spot.studSide,
      },
      relations: [],
      overrides: {},
    } as Assembly;
    return {
      commands: [{ type: 'assembly.create', payload: { assembly } }],
      label: 'Add box',
      message: spot.stud ? 'Box beside the stud' : 'No stud near: the box is where you clicked',
      done: false,
      select: [{ kind: 'assembly', id }],
    };
  }

  /**
   * Where a panel goes for this pointer position: on the face of the wall, centred in the stud bay under the cursor (a panel is
   * 14 in wide and 16 in on centre studs leave 14-1/2 in), with its bottom at a height that keeps the top breaker under the code's
   * 6 ft 7 in (NEC 240.24(A)). Alt: where it was clicked. `free` when the cursor is not over a wall.
   */
  private planPanel(input: PointerInput):
    | {
        free: true;
      }
    | {
        free: false;
        wall: Assembly;
        side: 'interior' | 'exterior';
        x: number;
        y: number;
        size: Vec3;
        mount: number;
        topBreaker: number;
        inBay: boolean;
        can: boolean;
      }
    | { error: string } {
    const { env } = this;
    const hit = input.hit;
    const g = hit ? parseGeneratedPartId(hit.part.id) : null;
    const wall = g ? env.doc.assemblies[g.assemblyId] : undefined;
    if (!hit || !wall || wall.type !== 'wall') return { free: true };
    const spec = FIXTURES[this.kind as 'panel' | 'subpanel'];
    const size = env.resolver.get(spec.item)?.unit?.size;
    if (!size) return { error: 'The panel is not in the catalog' };
    const inv = invertTransform(worldTransformOf(env.doc, wall));
    const local = transformPoint(inv, hit.point);
    const n = transformPoint(inv, add3(hit.point, hit.normal));
    const ny = n.y - local.y;
    if (Math.abs(ny) < 0.5) return { error: 'Click on the flat face of the wall, not its edge' };
    const side = ny > 0 ? 'interior' : 'exterior';
    const mount = spec.mount ?? panelMount(size.z);
    const host = wall.params as {
      studItem?: string;
      layers?: Array<{ kind?: string; item?: string; side?: string }>;
    };
    const depthOf = (id: string): number =>
      id.startsWith('sheet:')
        ? (env.resolver.get(id.slice(6))?.sheet?.thickness ?? 0)
        : profileSize(env.resolver.get(id))[0];
    const face = finishedFace(host, side, depthOf);
    const length = Number((wall.params as { length?: number }).length ?? 0);
    const studs = studExtentsOf(env.parts.values(), wall.id, inv);
    const bay =
      input.alt || !this.isPanelCan
        ? null
        : wallBayAt(studs, { x: local.x, z: mount + size.z / 2 });
    const fits = this.isPanelCan ? bay !== null && bay.a1 - bay.a0 >= size.x - 1 : true;
    // a panel is centred in its bay; a device goes against the side of the nearest stud, like a box
    const x = this.isPanelCan
      ? fits
        ? (bay!.a0 + bay!.a1) / 2
        : Math.min(Math.max(local.x, size.x / 2), Math.max(size.x / 2, length - size.x / 2))
      : input.alt
        ? local.x
        : snapBoxToStud(studs, { x: local.x, z: mount + size.z / 2 }, size.x, length).offset;
    return {
      free: false,
      wall,
      side,
      x,
      y: (side === 'interior' ? 1 : -1) * face,
      size,
      mount,
      topBreaker: mount + size.z - PANEL_TOP_MARGIN,
      can: this.isPanelCan,
      inBay: fits,
    };
  }

  /** A see-through panel where a click would put it on the wall, with the height of its top breaker. */
  private panelGhost(): Preview | null {
    const input = this.hoverInput;
    if (!input) return null;
    const plan = this.planPanel(input);
    if ('error' in plan || plan.free) return null;
    const { env } = this;
    const yaw = plan.side === 'interior' ? 0 : Math.PI;
    const local: Transform = {
      position: { x: plan.x, y: plan.y, z: plan.mount },
      rotation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
    };
    const world = composeTransforms(worldTransformOf(env.doc, plan.wall), local);
    const inches = Math.round(plan.topBreaker / IN);
    return {
      boxes: [
        {
          matrix: [...transformToMat4(world)],
          min: { x: -plan.size.x / 2, y: 0, z: 0 },
          max: { x: plan.size.x / 2, y: plan.size.y, z: plan.size.z },
        },
      ],
      lines: [],
      markers: [],
      label: plan.can
        ? `${plan.inBay ? 'In the stud bay' : 'No bay that fits'} · top breaker ${inches} in up${plan.topBreaker > MAX_BREAKER ? ' (over the 79 in limit)' : ' (limit 79 in)'}`
        : `${Math.round(plan.mount / IN)} in to the middle · beside a stud`,
    };
  }

  private panelAt(input: PointerInput): ToolStep {
    const plan = this.planPanel(input);
    if ('error' in plan) return err(plan.error);
    const spec = FIXTURES[this.kind as 'panel' | 'subpanel'];
    if (plan.free)
      // not over a wall: down where it was clicked, facing the way the plane's x runs
      return this.create(
        onPlane(this.env, input.point),
        { kind: this.kind, raise: spec.mount ?? 0 },
        {},
        {},
      );
    const yaw = plan.side === 'interior' ? 0 : Math.PI;
    const world = composeTransforms(worldTransformOf(this.env.doc, plan.wall), {
      position: { x: plan.x, y: plan.y, z: 0 },
      rotation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
    });
    const step = this.create(
      world.position,
      { kind: this.kind, raise: plan.mount },
      {},
      { rotation: world.rotation },
    );
    return {
      ...step,
      message: plan.can
        ? `Panel on the wall: top breaker ${Math.round(plan.topBreaker / IN)} in up (limit 79 in)`
        : `On the wall, ${Math.round(plan.mount / IN)} in up`,
      done: false,
    };
  }

  /** Where a closet would go for this pointer position, or why not: the same answer for the ghost and the click. */
  private planCloset(
    input: PointerInput,
  ):
    | { wall: Assembly; offset: number; width: number; side: 'interior' | 'exterior' }
    | { error: string } {
    const { env } = this;
    const hit = input.hit;
    const g = hit ? parseGeneratedPartId(hit.part.id) : null;
    const wall = g ? env.doc.assemblies[g.assemblyId] : undefined;
    if (!hit || !wall || wall.type !== 'wall')
      return { error: 'Click on a wall where the closet goes' };
    const local = transformPoint(invertTransform(worldTransformOf(env.doc, wall)), hit.point);
    const length = Number((wall.params as { length?: number }).length ?? 0);
    const width = Math.min(72 * IN, Math.max(24 * IN, length - 4 * IN));
    const offset = Math.round(Math.max(width / 2, Math.min(length - width / 2, local.x)));
    return { wall, offset, width, side: local.y >= 0 ? 'interior' : 'exterior' };
  }

  private closetGhost(): Preview | null {
    const input = this.hoverInput;
    if (!input) return null;
    const plan = this.planCloset(input);
    if ('error' in plan) return null;
    const { wall, offset, width, side } = plan;
    const sign = side === 'interior' ? 1 : -1;
    const depth = 24 * IN;
    const world = composeTransforms(worldTransformOf(this.env.doc, wall), {
      position: { x: offset, y: sign * 100, z: 0 },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
    });
    return {
      boxes: [
        {
          matrix: [...transformToMat4(world)],
          min: { x: -width / 2, y: sign > 0 ? 0 : -depth, z: 0 },
          max: { x: width / 2, y: sign > 0 ? depth : 0, z: 96 * IN },
        },
      ],
      lines: [],
      markers: [],
      label: `Closet ${Math.round(width / IN)} x ${Math.round(depth / IN)} in, ${side === 'interior' ? 'room side' : 'other side'}`,
    };
  }

  /** A closet fitted behind a wall opening: where the wall was clicked, on the side clicked, 6 ft wide and 2 ft deep. */
  private closetAt(input: PointerInput): ToolStep {
    const { env, def } = this;
    if (!def) return err('There is no generator for closets');
    const plan = this.planCloset(input);
    if ('error' in plan) return err(plan.error);
    const { wall, offset, width, side } = plan;
    const base = def.defaults({ settings: env.doc.settings, catalog: env.resolver }) as Record<
      string,
      unknown
    >;
    const n = Object.values(env.doc.assemblies).filter((a) => a.type === 'closet').length;
    const id = env.ids();
    const assembly: Assembly = {
      id,
      type: 'closet',
      name: `Closet ${n + 1}`,
      typeVersion: def.version,
      phaseCreatedId: env.doc.settings.currentPhaseId,
      host: { kind: 'assembly', assemblyId: wall.id },
      placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      params: { ...base, offset, width, side },
      relations: [],
      overrides: {},
    } as Assembly;
    return {
      commands: [{ type: 'assembly.create', payload: { assembly } }],
      label: 'Add closet',
      done: false,
      select: [{ kind: 'assembly', id }],
    };
  }

  /** Where a door, window or open doorway would go for this pointer position, or why not: the same answer for the ghost and the click. */
  private planOpening(input: PointerInput):
    | {
        wall: Assembly;
        offset: number;
        width: number;
        rough: number;
        sill: number;
        pick: NonNullable<ReturnType<ToolEnv['resolver']['get']>> | undefined;
      }
    | { error: string } {
    const { env } = this;
    const hit = input.hit;
    const g = hit ? parseGeneratedPartId(hit.part.id) : null;
    const wall = g ? env.doc.assemblies[g.assemblyId] : undefined;
    if (!hit || !wall || wall.type !== 'wall') return { error: 'Click on a wall to put it there' };
    const local = transformPoint(invertTransform(worldTransformOf(env.doc, wall)), hit.point);
    const door = this.kind === 'door' || this.kind === 'cased';
    const cased = this.kind === 'cased';
    // a door or window chosen in the Catalog sets the unit and the rough opening round it
    const chosen = env.activeItemId ? env.resolver.get(env.activeItemId) : undefined;
    const pick =
      !cased &&
      chosen?.category === (door ? 'door' : 'window') &&
      chosen.unit &&
      chosen.unit.size.z > 300
        ? chosen
        : undefined;
    const width = pick
      ? pick.unit!.size.x + 0.5 * IN
      : cased
        ? 72 * IN
        : door
          ? 38 * IN
          : 36.5 * IN;
    const rough = pick ? pick.unit!.size.z + 0.5 * IN : door ? 82 * IN : 36.5 * IN;
    // a window's head is at 80 in, like the doors'; low windows keep a 36 in sill
    const sill = door ? 0 : pick ? Math.max(12 * IN, Math.min(36 * IN, 80 * IN - rough)) : 36 * IN;
    const length = Number((wall.params as { length?: number }).length ?? 0);
    const offset = Math.round(local.x);
    if (offset - width / 2 - 2 * 38.1 < 0 || offset + width / 2 + 2 * 38.1 > length)
      return { error: 'Too close to the end of the wall: click further along it' };
    return { wall, offset, width, rough, sill, pick };
  }

  /** A see-through box where the opening would be cut, across the wall's thickness. */
  private openingGhost(): Preview | null {
    const input = this.hoverInput;
    if (!input) return null;
    const plan = this.planOpening(input);
    if ('error' in plan) return null;
    const { wall, offset, width, rough, sill } = plan;
    const depth = profileSize(
      this.env.resolver.get(
        String((wall.params as { studItem?: string }).studItem ?? 'lumber.spf.2x4'),
      ),
    )[0];
    const world = composeTransforms(worldTransformOf(this.env.doc, wall), {
      position: { x: offset, y: 0, z: sill },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
    });
    return {
      boxes: [
        {
          matrix: [...transformToMat4(world)],
          min: { x: -width / 2, y: -depth / 2 - 20, z: 0 },
          max: { x: width / 2, y: depth / 2 + 20, z: rough },
        },
      ],
      lines: [],
      markers: [],
      label: `${labelOf(this.kind)}, ${Math.round(width / IN)} x ${Math.round(rough / IN)} in${sill > 1 ? `, sill ${Math.round(sill / IN)} in` : ''}`,
    };
  }

  private openingAt(input: PointerInput): ToolStep {
    const { env, def } = this;
    if (!def) return err('There is no generator for openings');
    const plan = this.planOpening(input);
    if ('error' in plan) return err(plan.error);
    const { wall, offset, width, rough, sill, pick } = plan;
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
        sillHeight: sill,
        roughWidth: width,
        roughHeight: rough,
        ...(pick ? { fixtureItemId: pick.id } : {}),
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
    if (level.defaultWallHeight && (this.kind === 'wall' || this.kind === 'interiorWall'))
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
    const params = {
      ...base,
      ...(this.kind === 'masonryWall' ? STANDARD_BLOCK_WALL : {}),
      ...patch,
      ...more,
      ...this.overrides,
    };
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
