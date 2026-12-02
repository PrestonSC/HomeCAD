import type { Command, Part, Transform, Vec3 } from '@homecad/core';
import {
  add3,
  cross3,
  dot3,
  length3,
  normalize3,
  scale3,
  sub3,
  transformToMat4,
  type Assembly,
} from '@homecad/core';
import type { ResolvedPart } from '@homecad/geometry';
import { fromPlane, planeFrame, toPlane } from '@homecad/geometry';
import type { Entry, Expected } from './numeric-entry';
import { pointFrom, onPlane } from './place-tool';
import {
  assemblyBounds,
  copyAssemblyCommand,
  moveAssemblyCommand,
  rejoinWallCommands,
  nearestOnLine,
  projectOnLine,
} from './move3d';
import {
  err,
  NO_PREVIEW,
  type PointerInput,
  type Preview,
  type PreviewBox,
  type Tool,
  type ToolEnv,
  type ToolStep,
} from './tool';
import {
  layoutPoints,
  mirrorTransform,
  polarAngles,
  rotateAbout,
  snapAngle,
  translate,
  worldBox,
} from './transform-ops';

const IDENTITY_T: Transform = {
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0, w: 1 },
};
/** Moving or turning an assembly never looks at its bounds (only mirroring does, and assemblies are not mirrored). */
const ASSEMBLY_BOUNDS = {
  min: { x: 0, y: 0, z: 0 },
  max: { x: 0, y: 0, z: 0 },
} as unknown as ResolvedPart['localBounds'] as never;

export type TransformMode = 'move' | 'copy' | 'rotate' | 'mirror' | 'array' | 'layout' | 'polar';

export const TRANSFORM_NAMES: Readonly<Record<TransformMode, string>> = {
  move: 'Move',
  copy: 'Copy',
  rotate: 'Rotate',
  mirror: 'Mirror',
  array: 'Array',
  layout: 'Layout on center',
  polar: 'Polar array',
};

interface Target {
  readonly part: Part;
  readonly resolved: ResolvedPart;
}

/**
 * Move, copy, rotate, mirror, linear array, layout on centre and polar array, on whatever parts are selected. Each is a few
 * clicks (or typed values) on the working plane. Copies get new ids and are not tied to the assembly or group of the original.
 */
export class TransformTool implements Tool {
  readonly id: string;
  readonly name: string;
  private stage = 0;
  private first: Vec3 | null = null;
  private second: Vec3 | null = null;
  private cursor: Vec3 | null = null;
  private reference: number | null = null;
  private shiftHeld = false;
  private altHeld = false;
  private readonly targets: Target[];
  /** Assemblies that are moved or copied (a wall, an opening, a box…): parts only for the other operations. */
  private readonly assemblies: Assembly[] = [];
  /** The axis a move is held to: `x`, `y` or `z` (up). */
  private lock: 'x' | 'y' | 'z' | null = null;

  constructor(
    private readonly env: ToolEnv,
    readonly mode: TransformMode,
  ) {
    this.id = mode;
    this.name = TRANSFORM_NAMES[mode];
    this.targets = [];
    // a selected group stands for its parts
    const ids = env.selection.flatMap((item) =>
      item.kind === 'part'
        ? [item.id]
        : item.kind === 'group'
          ? (env.doc.groups[item.id]?.memberIds ?? [])
          : [],
    );
    for (const id of new Set(ids)) {
      const part = env.doc.parts[id];
      const resolved = env.parts.get(id);
      if (part && resolved) this.targets.push({ part, resolved });
    }
    if (mode !== 'mirror') {
      const chosen = new Set(env.selection.flatMap((i) => (i.kind === 'assembly' ? [i.id] : [])));
      for (const id of chosen) {
        const a = env.doc.assemblies[id];
        // what is built on a thing that is moved goes with it: do not move it twice
        const hostChosen = a?.host.kind === 'assembly' && chosen.has(a.host.assemblyId);
        // an opening or box on a wall only slides along it: it cannot be turned or repeated on its own
        const hosted = a?.host.kind === 'assembly' && mode !== 'move' && mode !== 'copy';
        if (a && !hostChosen && !hosted) this.assemblies.push(a);
      }
    }
  }

  private get count(): number {
    return this.targets.length + this.assemblies.length;
  }
  private get moving(): boolean {
    return this.mode === 'move' || this.mode === 'copy';
  }
  /** The direction of an axis lock: the working plane's x and y, and up from it. */
  private axisDir(axis: 'x' | 'y' | 'z'): Vec3 {
    const f = planeFrame(this.env.plane);
    return axis === 'x' ? f.x : axis === 'y' ? f.y : f.z;
  }
  /** Where the pointer means: a snap in 3D, else the working plane; held to the locked axis (following the mouse in 3D along it). */
  private pointOf(input: PointerInput): Vec3 {
    if (!this.moving) return onPlane(this.env, input.point);
    const free = input.snap ? input.point : onPlane(this.env, input.point);
    if (this.stage === 1 && this.first && this.lock) {
      const dir = this.axisDir(this.lock);
      const q = input.ray ? nearestOnLine(this.first, dir, input.ray) : null;
      return q ?? projectOnLine(this.first, dir, free);
    }
    return free;
  }

  key(k: string): boolean {
    const l = k.toLowerCase();
    if (!this.moving || this.stage !== 1 || (l !== 'x' && l !== 'y' && l !== 'z')) return false;
    this.lock = this.lock === l ? null : l;
    return true;
  }

  // ───────────────────────────── prompts ─────────────────────────────

  prompt(): string {
    if (this.count === 0)
      return `${this.name}: select what to ${this.mode} first${this.mode === 'mirror' ? ' (parts only: walls and other assemblies cannot be mirrored)' : ''}`;
    const n = this.count;
    const what =
      this.assemblies.length > 0 && this.targets.length === 0
        ? n === 1
          ? `the ${this.assemblies[0]!.type.replace(/([A-Z])/g, ' $1').toLowerCase()}`
          : `${n} things`
        : n === 1
          ? 'the part'
          : `${n} things`;
    switch (this.mode) {
      case 'move':
      case 'copy':
        return this.stage === 0
          ? `${this.name} ${what}: click a base point`
          : `Click where it goes (it follows snaps in 3D), or type a distance or @x,y,z. Press X, Y or Z to hold it to an axis${this.lock ? ` (locked to ${this.lock === 'z' ? 'up and down' : this.lock.toUpperCase()}: press ${this.lock.toUpperCase()} again to free it)` : ''}`;
      case 'rotate':
        return this.stage === 0
          ? `Rotate ${what}: click the centre`
          : this.stage === 1
            ? 'Click a reference direction, or type an angle'
            : 'Click the new direction, or type an angle';
      case 'mirror':
        return this.stage === 0
          ? `Mirror ${what}: click the first point of the mirror line`
          : 'Click the second point (hold Shift to replace the original)';
      case 'array':
        return this.stage === 0
          ? `Array ${what}: click a base point`
          : this.stage === 1
            ? 'Click the second point: the distance between copies'
            : 'Type how many in all';
      case 'layout':
        return this.stage === 0
          ? `Lay out ${what}: click the start of the line`
          : this.stage === 1
            ? 'Click the end of the line'
            : 'Type the spacing on centre, like 16"';
      case 'polar':
        return this.stage === 0 ? `Polar array ${what}: click the centre` : 'Type how many in all';
    }
  }

  expects(): Expected | null {
    if (this.count === 0) return null;
    switch (this.mode) {
      case 'move':
      case 'copy':
        return this.stage === 0 ? 'point' : 'length';
      case 'rotate':
        return this.stage === 0 ? 'point' : 'angle';
      case 'mirror':
        return 'point';
      case 'array':
        return this.stage < 2 ? 'point' : 'count';
      case 'layout':
        return this.stage < 2 ? 'point' : 'spacing';
      case 'polar':
        return this.stage === 0 ? 'point' : 'count';
    }
  }

  anchor(): Vec3 | null {
    return this.stage > 0 ? this.first : null;
  }

  // ───────────────────────────── input ─────────────────────────────

  pointerMove(input: PointerInput): void {
    this.cursor = this.pointOf(input);
    this.shiftHeld = input.shift;
    this.altHeld = input.alt;
  }

  click(input: PointerInput): ToolStep | undefined {
    if (this.count === 0) return err(`Select what to ${this.mode} first`);
    const p = this.pointOf(input);
    this.shiftHeld = input.shift;
    this.altHeld = input.alt;
    switch (this.mode) {
      case 'move':
      case 'copy':
        if (this.stage === 0) return this.begin(p);
        return this.moveOrCopy(sub3(p, this.first!));
      case 'rotate':
        if (this.stage === 0) return this.begin(p);
        if (this.stage === 1) {
          if (length3(sub3(p, this.first!)) < 1) return err('Pick a point away from the centre');
          this.reference = this.angleOf(p);
          this.stage = 2;
          return undefined;
        }
        return this.rotateBy(this.angleOf(p) - (this.reference ?? 0), !this.altHeld);
      case 'mirror':
        if (this.stage === 0) return this.begin(p);
        return this.mirror(this.first!, p, input.shift);
      case 'array':
      case 'layout':
        if (this.stage === 0) return this.begin(p);
        if (this.stage === 1) {
          if (length3(sub3(p, this.first!)) < 1) return err('Pick a point away from the first');
          this.second = p;
          this.stage = 2;
        }
        return undefined;
      case 'polar':
        if (this.stage === 0) return this.begin(p);
        return undefined;
    }
  }

  numeric(entry: Entry, _input?: PointerInput | null): ToolStep | undefined {
    if (this.count === 0) return err(`Select what to ${this.mode} first`);
    switch (this.mode) {
      case 'move':
      case 'copy': {
        if (this.stage === 0)
          return entry.kind === 'point'
            ? this.begin(pointFrom(this.env, entry, null))
            : err('Type a point, like 0,0');
        if (entry.kind === 'point') {
          // x,y or x,y,z: where it goes, or (with @) how far from the base point; z is up from the working plane
          const [x = 0, y = 0, z = 0] = entry.values;
          const f = planeFrame(this.env.plane);
          const dest = entry.relative
            ? add3(this.first!, add3(add3(scale3(f.x, x), scale3(f.y, y)), scale3(f.z, z)))
            : fromPlane(this.env.plane, x, y, z);
          return this.moveOrCopy(sub3(dest, this.first!));
        }
        if (entry.kind !== 'length') return err('Type a distance or @x,y,z');
        const dir = this.lock
          ? this.axisDir(this.lock)
          : this.cursor && length3(sub3(this.cursor, this.first!)) > 1
            ? normalize3(sub3(this.cursor, this.first!))
            : planeFrame(this.env.plane).x;
        return this.moveOrCopy(scale3(dir, entry.mm));
      }
      case 'rotate':
        if (this.stage === 0)
          return entry.kind === 'point'
            ? this.begin(pointFrom(this.env, entry, null))
            : err('Type the centre as a point, like 0,0');
        return entry.kind === 'angle'
          ? this.rotateBy(entry.degrees * (Math.PI / 180), false)
          : err('Type an angle in degrees');
      case 'mirror':
        if (entry.kind !== 'point') return err('Type a point, like 0,0');
        if (this.stage === 0) return this.begin(pointFrom(this.env, entry, null));
        return this.mirror(this.first!, pointFrom(this.env, entry, this.first), false);
      case 'array':
      case 'layout':
        if (this.stage < 2) {
          if (entry.kind !== 'point') return err('Type a point, like 0,0');
          const p = pointFrom(this.env, entry, this.stage === 1 ? this.first : null);
          if (this.stage === 0) return this.begin(p);
          if (length3(sub3(p, this.first!)) < 1)
            return err('The second point is the same as the first');
          this.second = p;
          this.stage = 2;
          return undefined;
        }
        if (this.mode === 'array')
          return entry.kind === 'count' ? this.array(entry.n) : err('Type how many, like 5');
        return entry.kind === 'length' ? this.layout(entry.mm) : err('Type the spacing, like 16"');
      case 'polar':
        if (this.stage === 0)
          return entry.kind === 'point'
            ? this.begin(pointFrom(this.env, entry, null))
            : err('Type the centre as a point, like 0,0');
        return entry.kind === 'count' ? this.polar(entry.n) : err('Type how many, like 6');
    }
  }

  confirm(): ToolStep | undefined {
    return undefined;
  }

  cancel(): boolean {
    if (this.stage > 0) {
      this.stage = 0;
      this.first = this.second = this.reference = null;
      this.lock = null;
      return false;
    }
    return true;
  }

  private begin(p: Vec3): undefined {
    this.first = p;
    this.stage = 1;
    return undefined;
  }

  // ───────────────────────────── the operations ─────────────────────────────

  private angleOf(p: Vec3): number {
    const c = toPlane(this.env.plane, this.first!);
    const q = toPlane(this.env.plane, p);
    return Math.atan2(q.y - c.y, q.x - c.x);
  }

  /**
   * With "keep on floor" on, a move comes down (or up) so the lowest point of what moves lies on the floor. A wall's box or opening only
   * slides along its wall, so a selection with one of those is left as it is.
   */
  private floorAdjusted(delta: Vec3): Vec3 {
    if (!this.env.floorSnap || !this.moving) return delta;
    if (this.assemblies.some((a) => a.host.kind === 'assembly')) return delta;
    let low = Infinity;
    for (const t of this.targets) low = Math.min(low, t.resolved.bbox.min.z);
    for (const a of this.assemblies) {
      const b = assemblyBounds(this.env.parts, a.id);
      if (b) low = Math.min(low, b.min.z);
    }
    return Number.isFinite(low) ? { ...delta, z: (this.env.floorZ ?? 0) - low } : delta;
  }

  /** Moves everything selected by `delta` (what the move handles in the view do), as one undo step. */
  moveBy(delta: Vec3): ToolStep {
    if (this.mode !== 'move') return err('Not a move');
    if (this.count === 0) return err('Select something to move first');
    return { ...this.moveOrCopy(this.floorAdjusted(delta)), done: false };
  }

  private moveOrCopy(delta0: Vec3): ToolStep {
    const delta = this.floorAdjusted(delta0);
    if (length3(delta) < 1e-6) return err('That is where it already is');
    const moving = this.mode === 'move';
    const parts = moving
      ? this.placeAll((t) => translate(t, delta), 'Move', false)
      : this.copies([(t) => translate(t, delta)], 'Copy', false);
    const commands: Command[] = [...(parts.commands ?? [])];
    for (const a of this.assemblies) {
      const c = moving
        ? moveAssemblyCommand(this.env.doc, a, delta)
        : copyAssemblyCommand(this.env.doc, a, delta, this.env.ids());
      if (c) commands.push(c);
    }
    // moved walls meet differently now
    if (moving)
      commands.push(
        ...rejoinWallCommands(
          this.env.doc,
          this.assemblies.map((asm) => ({ asm, delta })),
        ),
      );
    if (commands.length === 0) return err('Nothing to move that way');
    const n = this.count;
    // Copy keeps going so you can drop several; Move is done
    return {
      commands,
      label: `${moving ? 'Move' : 'Copy'} ${n === 1 ? (this.assemblies[0]?.name ?? 'part') : `${n} things`}`,
      done: moving,
    };
  }

  private rotateBy(angle: number, snap: boolean): ToolStep {
    const a = snap ? (snapAngle((angle * 180) / Math.PI) * Math.PI) / 180 : angle;
    if (Math.abs(a) < 1e-9) return err('That is no rotation');
    const axis = planeFrame(this.env.plane).z;
    return { ...this.placeAll((t) => rotateAbout(t, this.first!, axis, a), 'Rotate'), done: true };
  }

  private mirror(a: Vec3, b: Vec3, replace: boolean): ToolStep {
    const dir = sub3(b, a);
    if (length3(dir) < 1) return err('The two points are the same');
    const z = planeFrame(this.env.plane).z;
    const n = normalize3(cross3(z, dir));
    const make = (t: Transform, resolved: ResolvedPart): Transform =>
      mirrorTransform(t, resolved.localBounds, a, n);
    const step = replace ? this.placeAll(make, 'Mirror') : this.copies([make], 'Mirror');
    return { ...step, done: true };
  }

  private array(count: number): ToolStep {
    if (count < 2) return err('An array needs at least 2');
    const v = sub3(this.second!, this.first!);
    const makers = Array.from(
      { length: count - 1 },
      (_, i) => (t: Transform) => translate(t, scale3(v, i + 1)),
    );
    return { ...this.copies(makers, 'Array'), done: true };
  }

  private layout(spacing: number): ToolStep {
    if (!(spacing > 0)) return err('The spacing must be more than zero');
    const marks = layoutPoints(this.first!, this.second!, spacing);
    const c = this.centre();
    // the first part lands on the first mark, copies go on the others
    const moveFirst = this.placeAll((t) => translate(t, sub3(marks[0]!, c)), 'Layout');
    const rest = this.copies(
      marks.slice(1).map((m) => (t: Transform) => translate(t, sub3(m, c))),
      'Layout',
    );
    return {
      commands: [...(moveFirst.commands ?? []), ...(rest.commands ?? [])],
      label: `Layout ${marks.length} on center`,
      done: true,
    };
  }

  private polar(count: number): ToolStep {
    if (count < 2) return err('A polar array needs at least 2');
    const axis = planeFrame(this.env.plane).z;
    const makers = polarAngles(count)
      .slice(1)
      .map((deg) => (t: Transform) => rotateAbout(t, this.first!, axis, (deg * Math.PI) / 180));
    return { ...this.copies(makers, 'Polar array'), done: true };
  }

  /** The middle of everything selected, projected onto the working plane: what "layout on centre" spaces. */
  private centre(): Vec3 {
    const boxes = this.targets.map((t) => worldBox(t.resolved.localBounds, t.part.transform));
    for (const a of this.assemblies) {
      const b = assemblyBounds(this.env.parts, a.id);
      if (b) boxes.push(b);
    }
    const lo = {
      x: Math.min(...boxes.map((b) => b.min.x)),
      y: Math.min(...boxes.map((b) => b.min.y)),
      z: Math.min(...boxes.map((b) => b.min.z)),
    };
    const hi = {
      x: Math.max(...boxes.map((b) => b.max.x)),
      y: Math.max(...boxes.map((b) => b.max.y)),
      z: Math.max(...boxes.map((b) => b.max.z)),
    };
    return onPlane(this.env, { x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2, z: (lo.z + hi.z) / 2 });
  }

  private placeAll(
    next: (t: Transform, r: ResolvedPart) => Transform,
    label: string,
    withAssemblies = true,
  ): ToolStep {
    const commands: Command[] = this.targets.map(({ part, resolved }) => ({
      type: 'part.place',
      payload: { id: part.id, transform: next(part.transform, resolved) },
    }));
    if (withAssemblies)
      for (const a of this.assemblies)
        commands.push({
          type: 'assembly.place',
          payload: { id: a.id, placement: next(a.placement, ASSEMBLY_BOUNDS) },
        });
    const n = commands.length;
    return { commands, label: `${label} ${n === 1 ? 'one' : n} ${n === 1 ? 'thing' : 'things'}` };
  }

  private copies(
    makers: ReadonlyArray<(t: Transform, r: ResolvedPart) => Transform>,
    label: string,
    withAssemblies = true,
  ): ToolStep {
    const commands: Command[] = [];
    for (const make of makers) {
      if (withAssemblies)
        for (const a of this.assemblies)
          commands.push({
            type: 'assembly.create',
            payload: {
              assembly: {
                ...a,
                id: this.env.ids(),
                name: `${a.name} copy`,
                phaseCreatedId: this.env.doc.settings.currentPhaseId,
                placement: make(a.placement, ASSEMBLY_BOUNDS),
              },
            },
          });
      for (const { part, resolved } of this.targets) {
        const { ownerAssemblyId: _o, groupId: _g, ...rest } = part;
        commands.push({
          type: 'part.create',
          payload: {
            part: {
              ...rest,
              id: this.env.ids(),
              phaseCreatedId: this.env.doc.settings.currentPhaseId,
              transform: make(part.transform, resolved),
            },
          },
        });
      }
    }
    return {
      commands,
      label: `${label}: ${commands.length} ${commands.length === 1 ? 'thing' : 'things'}`,
    };
  }

  // ───────────────────────────── preview ─────────────────────────────

  preview(): Preview {
    if (this.count === 0 || !this.first)
      return this.cursor ? { boxes: [], lines: [], markers: [this.cursor] } : NO_PREVIEW;
    const cur = this.cursor;
    const ghosts = (
      makers: ReadonlyArray<(t: Transform, r: ResolvedPart) => Transform>,
    ): PreviewBox[] =>
      makers.flatMap((make) => [
        ...this.targets.map(({ part, resolved }) => ({
          matrix: [...transformToMat4(make(part.transform, resolved))],
          min: resolved.localBounds.min,
          max: resolved.localBounds.max,
        })),
        // an assembly is the box round what it makes (in the world), carried by the same turn or step
        ...this.assemblies.flatMap((a) => {
          const b = assemblyBounds(this.env.parts, a.id);
          return b
            ? [
                {
                  matrix: [...transformToMat4(make(IDENTITY_T, ASSEMBLY_BOUNDS))],
                  min: b.min,
                  max: b.max,
                },
              ]
            : [];
        }),
      ]);
    const base: Preview = { boxes: [], lines: [], markers: [this.first] };
    if (!cur) return base;
    switch (this.mode) {
      case 'move':
      case 'copy': {
        const delta = this.floorAdjusted(sub3(cur, this.first));
        const f = planeFrame(this.env.plane);
        const boxes = ghosts([(t) => translate(t, delta)]);
        // an assembly is shown as the box round what it makes, carried by the same step
        for (const a of this.assemblies) {
          const b = assemblyBounds(this.env.parts, a.id);
          if (b)
            boxes.push({
              matrix: [
                ...transformToMat4({ position: delta, rotation: { x: 0, y: 0, z: 0, w: 1 } }),
              ],
              min: b.min,
              max: b.max,
            });
        }
        const lines: Array<readonly [Vec3, Vec3]> = [[this.first, cur]];
        if (this.lock) {
          const d = this.axisDir(this.lock);
          lines.push([add3(this.first, scale3(d, -20000)), add3(this.first, scale3(d, 20000))]);
        }
        const dx = Math.round(dot3(delta, f.x));
        const dy = Math.round(dot3(delta, f.y));
        const dz = Math.round(dot3(delta, f.z));
        return {
          boxes,
          lines,
          markers: [this.first],
          label: `${this.lock ? `${this.lock === 'z' ? 'up/down' : this.lock.toUpperCase()}: ` : ''}${dx}, ${dy}, ${dz} mm`,
        };
      }
      case 'rotate': {
        if (this.stage === 1) return { ...base, lines: [[this.first, cur]] };
        const raw = ((this.angleOf(cur) - (this.reference ?? 0)) * 180) / Math.PI;
        const deg = this.altHeld ? raw : snapAngle(raw);
        const rad = (deg * Math.PI) / 180;
        const axis = planeFrame(this.env.plane).z;
        return {
          boxes: ghosts([(t) => rotateAbout(t, this.first!, axis, rad)]),
          lines: [[this.first, cur]],
          markers: [this.first],
          label: `${deg.toFixed(deg % 1 ? 1 : 0)}°`,
        };
      }
      case 'mirror': {
        const n = normalize3(cross3(planeFrame(this.env.plane).z, sub3(cur, this.first)));
        if (length3(sub3(cur, this.first)) < 1) return base;
        return {
          boxes: ghosts([(t, r) => mirrorTransform(t, r.localBounds, this.first!, n)]),
          lines: [[this.first, cur]],
          markers: [this.first],
        };
      }
      case 'array': {
        if (this.stage === 1)
          return {
            boxes: ghosts([(t) => translate(t, sub3(cur, this.first!))]),
            lines: [[this.first, cur]],
            markers: [this.first],
          };
        const v = sub3(this.second!, this.first);
        return {
          boxes: ghosts([2, 3].map((k) => (t: Transform) => translate(t, scale3(v, k - 1)))),
          lines: [[this.first, this.second!]],
          markers: [this.first, this.second!],
        };
      }
      case 'layout': {
        const end = this.stage === 1 ? cur : this.second!;
        return { boxes: [], lines: [[this.first, end]], markers: [this.first, end] };
      }
      case 'polar':
        return { boxes: [], lines: [[this.first, cur]], markers: [this.first] };
    }
  }
}
