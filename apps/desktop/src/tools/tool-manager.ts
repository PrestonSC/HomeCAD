import { quatRotate } from '@homecad/core';
import { resolverForProject } from '@homecad/catalog';
import type { Command, ProjectDocument } from '@homecad/core';
import {
  levelPlane,
  planeFromFace,
  type ResolvedPart,
  type SnapKind,
  type WorkingPlane,
  ALL_SNAPS,
} from '@homecad/geometry';
import type { AppController } from '../app/app-controller';
import { appIds } from '../app/project-session';
import { inOption } from '../app/options';
import { FastenerTool } from './fastener-tool';
import { getClip, pasteStep, setClip, takeClip } from './clipboard';
import { parseEntry, type Expected } from './numeric-entry';
import { PlaceTool } from './place-tool';
import {
  err,
  NO_PREVIEW,
  type PointerInput,
  type Preview,
  type Tool,
  type ToolEnv,
  type ToolStep,
} from './tool';
import { framingMembers, type Member } from '../app/penetrations';
import { FIXTURE_KINDS, FIXTURES, type FixtureKind } from '@homecad/assemblies';
import { RUN_NAMES, RunTool, isRunTool, type RunMode } from './run-tool';
import { AssemblyTool, isBuildTool, kindOfBuildTool, type BuildToolId } from './assembly-tool';
import { ComponentTool } from './component-tool';
import { SpotTool } from './spot-tool';
import { CalibrateTool } from './calibrate-tool';
import { SPEAKER_LAYOUTS, SpeakerLayoutTool } from './speaker-layout-tool';
import { DRAFT_NAMES, DraftTool, type DraftMode } from './draft-tool';
import { sketchSnapPoints } from '../app/sketch';
import { SKETCH_NAMES, SketchTool, type SketchMode } from './sketch-tool';
import { OP_NAMES, PartOpTool, type OpMode } from './part-op-tool';
import { StretchWallTool } from './stretch-wall-tool';
import { TransformTool, TRANSFORM_NAMES, type TransformMode } from './transform-tool';

export type ToolId =
  | 'place'
  | 'fastener'
  | 'plane'
  | 'component'
  | 'spot'
  | 'calibrate'
  | 'stretch-wall'
  | 'speakers-5.1'
  | 'speakers-7.1'
  | 'speakers-5.1.2'
  | 'speakers-7.1.4'
  | DraftMode
  | SketchMode
  | RunMode
  | BuildToolId
  | TransformMode
  | OpMode;

export const TOOL_NAMES: Readonly<Record<ToolId, string>> = {
  place: 'Place part',
  fastener: 'Place fastener',
  plane: 'Working plane from a face',
  component: 'Insert component',
  spot: 'Spot elevations',
  calibrate: 'Calibrate underlay',
  'build-deck': 'Draw deck',
  'build-stair': 'Draw stairs',
  'build-railing': 'Draw railing',
  'build-fence': 'Draw fence',
  'build-patio': 'Draw patio',
  'build-slab': 'Draw slab',
  'build-footing': 'Draw footing',
  'build-groundPaint': 'Paint a driveway or other area onto the ground',
  'build-tree': 'Place a tree or shrub',
  'build-yardZone': 'Draw yard zone',
  'build-path': 'Draw walkway',
  'build-wall': 'Draw walls',
  'build-interiorWall': 'Draw interior walls (drywall both sides, no sheathing)',
  'build-door': 'Put in a door',
  'build-cased': 'Put in an open doorway (no door)',
  'build-closet': 'Fit out a closet with a rod and shelves',
  'build-rack': 'Place an equipment rack',
  'build-wallBox': 'Place an outlet or switch box',
  'build-ceilingMount': 'Place a ceiling light on a box',
  'build-ceilingRecessed': 'Place a recessed light',
  'build-window': 'Put in a window',
  'build-floor': 'Draw floor',
  'build-foundation': 'Draw foundation',
  'build-masonryWall': 'Draw masonry wall',
  'build-retainingWall': 'Draw retaining wall',
  'build-pool': 'Draw pool',
  'build-cabinetRun': 'Place a cabinet run',
  ...(Object.fromEntries(
    FIXTURE_KINDS.map((k) => [`build-${k}`, `Place ${FIXTURES[k].label.toLowerCase()}`]),
  ) as Record<`build-${FixtureKind}`, string>),
  ...RUN_NAMES,
  ...Object.fromEntries(
    FIXTURE_KINDS.map((k) => [`build-${k}`, `Place ${FIXTURES[k].label.toLowerCase()}`]),
  ),
  ...RUN_NAMES,
  ...DRAFT_NAMES,
  ...SKETCH_NAMES,
  ...TRANSFORM_NAMES,
  ...OP_NAMES,
  'stretch-wall': 'Stretch wall end',
  'speakers-5.1': 'Speaker layout 5.1',
  'speakers-7.1': 'Speaker layout 7.1',
  'speakers-5.1.2': 'Speaker layout 5.1.2 (two height speakers)',
  'speakers-7.1.4': 'Speaker layout 7.1.4 (four height speakers)',
};

export interface ToolState {
  readonly toolId: ToolId | null;
  readonly name: string;
  readonly prompt: string;
  readonly expects: Expected | null;
  /// the last problem, until the next action
  readonly error: string | null;
  readonly message: string | null;
  readonly planeLabel: string;
  readonly snaps: ReadonlySet<SnapKind>;
  /** Grid spacing in mm; `null` for none. */
  readonly gridSize: number | null;
  /** The grid follows the lines you can see (finer as you zoom in), rather than a fixed size. */
  readonly gridAuto: boolean;
  /** Lock every drawn point to the x or y direction from the last one (as holding Shift does). */
  readonly ortho: boolean;
  /** Moving keeps things on the floor (the lowest point of what is moved goes to the level's floor, or 0). */
  readonly floorSnap: boolean;
}

export const DEFAULT_GRID_MM = 100;

export interface SnapPoint {
  readonly p: { x: number; y: number; z: number };
  readonly kind: 'endpoint' | 'midpoint';
  readonly name?: string;
}

/** A tool that only reads the click: it picks the plane tools draw on. */
class PlaneTool implements Tool {
  readonly id = 'plane';
  readonly name = TOOL_NAMES.plane;
  constructor(private readonly pick: (p: WorkingPlane, label: string) => void) {}
  prompt = (): string => 'Click a face to draw on it';
  expects = (): null => null;
  anchor = (): null => null;
  pointerMove(): void {}
  click(input: PointerInput): ToolStep {
    if (!input.hit) return err('Click on a part: the plane comes from one of its faces');
    this.pick(planeFromFace(input.hit.part, input.hit.face), `${input.hit.face} face`);
    return { done: true, message: `Working plane: ${input.hit.face} face` };
  }
  numeric = (): ToolStep => err('Click on a face');
  confirm = (): undefined => undefined;
  cancel = (): boolean => true;
  preview = (): Preview => NO_PREVIEW;
}

/**
 * Owns the active tool and the working plane. The viewport feeds it pointer input; it hands the tool the current document and
 * selection, runs the commands a finished step returns as one undo step, and publishes what the toolbar shows. The tool itself
 * never touches the document.
 */
export class ToolManager {
  private tool: Tool | null = null;
  private toolId: ToolId | null = null;
  private plane: WorkingPlane = levelPlane(0);
  private planeLabel = 'Level floor';
  private error: string | null = null;
  private message: string | null = null;
  private snaps: ReadonlySet<SnapKind> = ALL_SNAPS;
  private gridSize: number | null = DEFAULT_GRID_MM;
  private ortho = false;
  private floorSnap = false;
  private gridAuto = true;
  private last: PointerInput | null = null;
  /** What a tool was started for: the component to insert. */
  private argument: string | null = null;
  private snapshot: ToolState;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly app: AppController,
    private readonly partsById: () => ReadonlyMap<string, ResolvedPart>,
    private readonly ids: () => string = appIds,
  ) {
    this.snapshot = this.compute();
    app.railingRoundDeckHook = (id) => this.railingRoundDeck(id);
    // the working plane follows the level being drawn on
    let level = app.getSnapshot().activeLevelId;
    let item = app.getSnapshot().activeCatalogItemId;
    app.subscribe(() => {
      // a tool that places the chosen catalog item takes the new choice at once, even if it was started first
      const chosen = app.getSnapshot().activeCatalogItemId;
      if (chosen !== item) {
        item = chosen;
        // choosing something in the Catalog starts placing it, when nothing else is under way
        const chosenItem = chosen ? resolverForProject(app.store.getDoc()).get(chosen) : undefined;
        if (
          chosenItem &&
          this.toolId === null &&
          (chosenItem.kind === 'unit' ||
            chosenItem.kind === 'linear' ||
            chosenItem.kind === 'sheet')
        ) {
          this.activate('place');
          return;
        }
        if (this.toolId === 'place') {
          this.tool = this.make('place');
          this.error = null;
          this.publish();
        }
      }
      const next = app.getSnapshot().activeLevelId;
      if (next === level) return;
      level = next;
      const l = next ? app.store.getDoc().levels[next] : undefined;
      this.resetPlane(l?.elevation ?? 0);
      if (l) this.message = `Drawing on ${l.name || 'the level'}`;
      this.publish();
    });
  }

  // ───────────────────────────── state ─────────────────────────────

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getState = (): ToolState => this.snapshot;

  private compute(): ToolState {
    return {
      toolId: this.toolId,
      name: this.tool?.name ?? '',
      prompt: this.tool?.prompt() ?? '',
      expects: this.tool?.expects() ?? null,
      error: this.error,
      message: this.message,
      planeLabel: this.planeLabel,
      snaps: this.snaps,
      gridSize: this.gridSize,
      gridAuto: this.gridAuto,
      ortho: this.ortho,
      floorSnap: this.floorSnap,
    };
  }

  private publish(): void {
    const next = this.compute();
    const prev = this.snapshot;
    if ((Object.keys(next) as Array<keyof ToolState>).every((k) => next[k] === prev[k])) return;
    this.snapshot = next;
    for (const l of [...this.listeners]) l();
  }

  get active(): boolean {
    return this.tool !== null;
  }
  get currentPlane(): WorkingPlane {
    return this.plane;
  }
  get anchor(): ReturnType<Tool['anchor']> {
    return this.tool?.anchor() ?? null;
  }
  preview(): Preview {
    return this.tool?.preview() ?? NO_PREVIEW;
  }

  // ───────────────────────────── environment ─────────────────────────────

  private framingMemo: { parts: unknown; members: readonly Member[] } | undefined;
  /** The framing the document's floors and walls made, worked out once per edit. */
  private framing(doc: ReturnType<AppController['store']['getDoc']>): readonly Member[] {
    const result = this.app.parts();
    if (this.framingMemo?.parts !== result) {
      const r = resolverForProject(doc);
      this.framingMemo = { parts: result, members: framingMembers(doc, result, (id) => r.get(id)) };
    }
    return this.framingMemo.members;
  }

  /** The floor of the level being drawn on, or 0. */
  private floorZ(doc: ProjectDocument): number {
    const id = this.app.getSnapshot().activeLevelId;
    return (id ? doc.levels[id]?.elevation : undefined) ?? 0;
  }

  private env(): ToolEnv {
    const doc = this.app.store.getDoc();
    return {
      doc,
      resolver: resolverForProject(doc),
      plane: this.plane,
      ids: this.ids,
      units: { unitSystem: doc.settings.unitSystem },
      selection: this.app.selection.selection.items,
      parts: this.partsById(),
      activeItemId: this.app.getSnapshot().activeCatalogItemId,
      activeLevelId: this.app.getSnapshot().activeLevelId,
      framing: this.framing(doc),
      floorSnap: this.floorSnap,
      floorZ: this.floorZ(doc),
    };
  }

  // ───────────────────────────── choosing tools ─────────────────────────────

  activate(id: ToolId | null, argument?: string): void {
    this.error = this.message = null;
    this.last = null;
    this.toolId = id;
    this.argument = argument ?? null;
    this.tool = id === null ? null : this.make(id);
    this.publish();
  }

  /** The selection is moved by `delta` (mm): what dragging the move handles in the view does. Does nothing while a tool is active. */
  moveSelectionBy(delta: { x: number; y: number; z: number }): void {
    if (this.toolId) return;
    const tool = new TransformTool(this.env(), 'move');
    this.finish(tool.moveBy(delta));
  }

  private make(id: ToolId): Tool {
    const env = this.env();
    switch (id) {
      case 'place':
        return new PlaceTool(env, { whole: true });
      case 'fastener':
        return new FastenerTool(env);
      case 'plane':
        return new PlaneTool((p, label) => {
          this.plane = p;
          this.planeLabel = label;
        });
      case 'spot':
        return new SpotTool(env);
      case 'calibrate':
        return new CalibrateTool(env, this.argument ?? '');
      case 'stretch-wall':
        return new StretchWallTool(env);
      case 'speakers-5.1':
      case 'speakers-7.1':
      case 'speakers-5.1.2':
      case 'speakers-7.1.4':
        return new SpeakerLayoutTool(env, SPEAKER_LAYOUTS[id]!);
      case 'draft-line':
      case 'draft-region':
      case 'draft-text':
        return new DraftTool(env, id);
      case 'sketch-line':
      case 'sketch-rect':
        return new SketchTool(env, id);
      case 'component':
        return new ComponentTool(env, this.argument ?? '');
      case 'miter':
      case 'bevel':
      case 'hole':
      case 'notch':
      case 'trim':
      case 'extend':
        return new PartOpTool(env, id);
      default:
        if (isRunTool(id)) return new RunTool(env, id);
        if (isBuildTool(id)) return new AssemblyTool(env, kindOfBuildTool(id));
        return new TransformTool(env, id);
    }
  }

  resetPlane(elevation = 0): void {
    this.plane = levelPlane(elevation);
    this.planeLabel = 'Level floor';
    this.message = 'Working plane: level floor';
    this.publish();
  }

  setSnaps(snaps: ReadonlySet<SnapKind>): void {
    this.snaps = snaps;
    this.publish();
  }
  setGrid(mm: number | null): void {
    this.gridSize = mm;
    this.publish();
  }
  setGridAuto(on: boolean): void {
    this.gridAuto = on;
    this.publish();
  }
  /** A railing round the open sides of this deck (the Properties button). */
  railingRoundDeck(deckId: string): void {
    if (this.toolId) return;
    this.finish(new AssemblyTool(this.env(), 'railing').railingRound(deckId));
  }

  setFloorSnap(on: boolean): void {
    this.floorSnap = on;
    // a tool already under way sees the new setting
    if (this.toolId) this.rebuild();
    this.publish();
  }
  /** Puts the selection down on the floor now: the lowest point of it goes to the level's floor (or 0). */
  dropToFloor(): void {
    if (this.toolId) return;
    const tool = new TransformTool({ ...this.env(), floorSnap: true }, 'move');
    this.finish(tool.moveBy({ x: 0, y: 0, z: 0 }));
  }
  setOrtho(on: boolean): void {
    this.ortho = on;
    this.publish();
  }

  private snapMemo: { parts: unknown; annotations: unknown; points: SnapPoint[] } | undefined;
  /** The ends and corners a person wants to line things up with that are not parts: the ends of every wall's centre line, the corners of every slab, deck or foundation. */
  snapPoints(): readonly SnapPoint[] {
    const result = this.app.parts();
    const doc = this.app.store.getDoc();
    if (this.snapMemo?.parts === result && this.snapMemo.annotations === doc.annotations)
      return this.snapMemo.points;
    const points: SnapPoint[] = [...sketchSnapPoints(doc)];
    for (const [id, out] of result.outputs) {
      const a = doc.assemblies[id];
      if (!a) continue;
      const at = (x: number, y: number, z = 0): { x: number; y: number; z: number } => {
        const v = quatRotate(out.world.rotation, { x, y, z });
        return {
          x: out.world.position.x + v.x,
          y: out.world.position.y + v.y,
          z: out.world.position.z + v.z,
        };
      };
      const name = a.name || a.type;
      if (a.type === 'wall') {
        const length = Number((a.params as { length?: number }).length ?? 0);
        points.push({ p: at(0, 0), kind: 'endpoint', name });
        points.push({ p: at(length, 0), kind: 'endpoint', name });
        points.push({ p: at(length / 2, 0), kind: 'midpoint', name });
      } else if (out.footprint) {
        const ring = out.footprint.outer;
        const z = out.world.position.z;
        ring.forEach((q, i) => {
          points.push({ p: { x: q.x, y: q.y, z }, kind: 'endpoint', name });
          const n = ring[(i + 1) % ring.length]!;
          points.push({ p: { x: (q.x + n.x) / 2, y: (q.y + n.y) / 2, z }, kind: 'midpoint', name });
        });
      }
    }
    this.snapMemo = { parts: result, annotations: doc.annotations, points };
    return points;
  }

  // ───────────────────────────── input ─────────────────────────────

  pointer(input: PointerInput): void {
    this.last = input;
    this.tool?.pointerMove(input);
  }

  click(input: PointerInput): void {
    if (!this.tool) return;
    this.last = input;
    this.finish(this.tool.click(input));
  }

  /** Text from the command line. Returns the problem to show, or `null`. */
  numeric(text: string): string | null {
    if (!this.tool) return 'No tool is active';
    const expects = this.tool.expects();
    if (!expects) return this.fail('This tool does not take typed values here');
    const parsed = parseEntry(text, expects, {
      unitSystem: this.app.store.getDoc().settings.unitSystem,
    });
    if (!parsed.ok) return this.fail(parsed.message);
    this.finish(this.tool.numeric(parsed.entry, this.last));
    return this.error;
  }

  confirm(): void {
    if (this.tool) this.finish(this.tool.confirm());
  }

  wantsHit(): boolean {
    return this.tool?.wantsHit?.() ?? false;
  }

  /** A letter key pressed while a tool is active; `true` when the tool took it (X, Y, Z hold a move to an axis). */
  key(k: string): boolean {
    const used = this.tool?.key?.(k) ?? false;
    if (used) this.publish();
    return used;
  }

  /** Escape: step back, or leave the tool. */
  cancel(): void {
    if (!this.tool) return;
    this.error = this.message = null;
    if (this.tool.cancel()) this.activate(null);
    else this.publish();
  }

  /**
   * A right-click while a tool is on is Escape: it steps back when the tool is part-way through something, and otherwise leaves the
   * tool (a catalog item chosen for placing keeps Place on, which would swallow every click). Returns `true` when the tool is off, so
   * the context menu can open over what was clicked.
   */
  rightClick(): boolean {
    if (!this.tool) return true;
    this.error = this.message = null;
    if (this.tool.cancel()) {
      this.activate(null);
      return true;
    }
    this.publish();
    return false;
  }

  private fail(message: string): string {
    this.error = message;
    this.message = null;
    this.publish();
    return message;
  }

  private finish(step: ToolStep | undefined): void {
    this.error = this.message = null;
    if (step?.error) this.error = step.error;
    else if (step?.commands?.length) {
      const commands = inOption(
        step.commands as readonly Command[],
        this.app.getSnapshot().editOption?.optionId ?? null,
      );
      // what is made while a group is the active one goes into it
      const gid = this.app.getSnapshot().activeGroupId;
      const made = gid
        ? commands.flatMap((c) => {
            const pl = c.payload as {
              assembly?: { id: string; host?: { kind: string } };
              part?: { id: string };
            };
            if (
              c.type === 'assembly.create' &&
              pl.assembly &&
              pl.assembly.host?.kind !== 'assembly'
            )
              return [pl.assembly.id];
            if (c.type === 'part.create' && pl.part) return [pl.part.id];
            return [];
          })
        : [];
      const r = this.app.bus.transaction(step.label ?? this.tool?.name ?? 'Tool', (tx) => {
        for (const c of commands) tx.dispatch(c);
        if (gid && made.length > 0)
          tx.dispatch({ type: 'group.moveItems', payload: { ids: made, to: gid } } as Command);
      });
      if (!r.ok) this.error = r.error.message;
      else {
        // say what was done, and how to take it back
        this.message = step.label ? `${step.label} · Ctrl+Z undoes it` : null;
        if (step.select) this.app.selection.select([...step.select], 'replace');
      }
    } else if (step?.message) this.message = step.message;
    if (step?.done && !this.error) {
      const id = this.toolId;
      // a finished one-shot tool goes back to selecting; Place and Copy stay for the next one
      this.activate(null);
      if (id) this.message = step.message ?? step.label ?? null;
    } else if (
      this.toolId === 'place' ||
      this.toolId === 'fastener' ||
      this.toolId === 'component'
    ) {
      // start a fresh one with the current document, so the next placement sees what was just placed
      if (step?.commands?.length && !this.error) this.rebuild();
    }
    this.publish();
  }

  /** Set by the viewport: where the pointer is on the horizontal plane at height `z`, or `null` when it is not over the view. */
  groundPoint: ((z: number) => { x: number; y: number } | null) | null = null;

  /** Ctrl+C: keeps the selection to paste. */
  copySelection(): void {
    const clip = takeClip(this.env());
    this.error = null;
    if (!clip) this.message = 'Select something to copy first';
    else {
      setClip(clip);
      const n = clip.parts.length + clip.assemblies.length;
      this.message = `Copied ${n === 1 ? 'one thing' : `${n} things`} · Ctrl+V pastes at the pointer`;
    }
    this.publish();
  }

  /** Ctrl+V: puts the copy down at the same height, with its middle under the pointer (or a step aside when the pointer is elsewhere). */
  paste(): void {
    const clip = getClip();
    this.error = null;
    if (!clip) {
      this.message = 'Nothing copied yet: select something and press Ctrl+C';
      return this.publish();
    }
    const step = pasteStep(this.env(), clip, this.groundPoint?.(clip.centre.z) ?? null);
    if (step.error) this.message = step.error;
    this.finish(step.error ? undefined : step);
  }

  /** Ctrl+D: a copy a step aside from the original. */
  duplicate(): void {
    this.copySelection();
    const clip = getClip();
    if (!clip || this.message?.startsWith('Select')) return;
    const step = pasteStep(this.env(), clip, null);
    this.finish(step.error ? undefined : step);
  }

  /** Move or Copy is active and nothing is picked up yet: a press on a thing can start the move. */
  canGrab(): boolean {
    return (this.toolId === 'move' || this.toolId === 'copy') && !this.tool?.anchor();
  }
  /** The selection changed under a tool that has not started: it takes the new one. */
  reselect(): void {
    this.rebuild();
  }

  private rebuild(): void {
    if (this.toolId) this.tool = this.make(this.toolId);
  }
}
