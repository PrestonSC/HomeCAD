import type { Member } from '../app/penetrations';
import type { CatalogResolver } from '@homecad/catalog';
import type { Command, ProjectDocument, SelectionItem, Vec3 } from '@homecad/core';
import type { BoxFace, ResolvedPart, SnapResult, WorkingPlane } from '@homecad/geometry';
import { formatLength } from '@homecad/units';
import type { Entry, EntryUnits, Expected } from './numeric-entry';

/** Everything a tool may look at. Tools never change the document: they return commands. */
export interface ToolEnv {
  readonly doc: ProjectDocument;
  readonly resolver: CatalogResolver;
  readonly plane: WorkingPlane;
  readonly ids: () => string;
  readonly units: EntryUnits;
  readonly selection: readonly SelectionItem[];
  /** Resolved parts by id: where the selected parts are and how big. */
  readonly parts: ReadonlyMap<string, ResolvedPart>;
  /** The catalog item chosen in the browser. */
  readonly activeItemId: string | null;
  /** The level being drawn on: new walls, floors and the like are built on it. */
  readonly activeLevelId: string | null;
  /** The joists and studs a pipe, cable or duct would pass through, for a route to count the holes it would bore. */
  readonly framing?: readonly Member[];
  /** Moving keeps things on the floor: the lowest point of what is moved goes to `floorZ`. */
  readonly floorSnap?: boolean;
  /** Where the floor is: the elevation of the level being drawn on, or 0. */
  readonly floorZ?: number;
}

export interface PointerInput {
  /** The point on the working plane the tool should use: snapped when a snap applied. */
  readonly point: Vec3;
  readonly snap: SnapResult | null;
  readonly shift: boolean;
  readonly ctrl: boolean;
  readonly alt: boolean;
  /** The line of sight through the pointer, for tools that move along an axis in 3D. */
  readonly ray?: { readonly origin: Vec3; readonly direction: Vec3 };
  /** What the cursor is on, when a click needs more than a point (the fastener tool). */
  readonly hit: {
    readonly part: ResolvedPart;
    readonly point: Vec3;
    readonly normal: Vec3;
    readonly face: BoxFace;
  } | null;
}

export interface PreviewBox {
  /** Local frame to world, column-major. */
  readonly matrix: readonly number[];
  readonly min: Vec3;
  readonly max: Vec3;
}

/** What a tool is about to do, drawn lightly in the viewport. */
export interface Preview {
  /** Pipes as the tool proposes them, drawn as see-through tubes so the proposal can be told from what is built. */
  readonly pipes?: ReadonlyArray<{ points: readonly Vec3[]; radius: number; color: number }>;
  readonly boxes: readonly PreviewBox[];
  readonly lines: ReadonlyArray<readonly [Vec3, Vec3]>;
  readonly markers: readonly Vec3[];
  /** Shown next to the cursor: the length being drawn, the angle being turned. */
  readonly label?: string;
}

export const NO_PREVIEW: Preview = { boxes: [], lines: [], markers: [] };

/** What a click or an entry can lead to. */
export interface ToolStep {
  /** Applied together as one undo step with this label. */
  readonly commands?: readonly Command[];
  readonly label?: string;
  /** A message for the status line. */
  readonly message?: string;
  /** The tool is finished and should deactivate (Place stays active so you can place the next one). */
  readonly done?: boolean;
  /** What to select once the commands have run (the thing just made). */
  readonly select?: readonly SelectionItem[];
  /** Something was wrong; nothing was done. */
  readonly error?: string;
}

/**
 * One tool, as a small state machine (ui-ux.md §2). The viewport feeds it pointer input; it answers with what to draw
 * (`preview`) and, when a step is complete, the commands to run. It does not touch the document.
 */
export interface Tool {
  readonly id: string;
  readonly name: string;
  /** What to do next, for the status line: "Click the start point". */
  prompt(): string;
  /** What typing a value would mean right now, if anything. */
  expects(): Expected | null;
  /** The previous point of what is being drawn: snapping infers perpendiculars and parallels from it. */
  anchor(): Vec3 | null;
  pointerMove(input: PointerInput): void;
  click(input: PointerInput): ToolStep | undefined;
  numeric(entry: Entry, input: PointerInput | null): ToolStep | undefined;
  /** The tool wants to know what is under the cursor as it moves (not only when it clicks), to show where something would land. */
  wantsHit?(): boolean;
  /** A letter key pressed while the tool is active (X, Y or Z lock a move to an axis). Returns whether the tool used it. */
  key?(key: string): boolean;
  /** Enter with nothing typed (finish an open-ended tool). */
  confirm(): ToolStep | undefined;
  /** Escape: step back, or if nothing is under way, leave the tool. Returns `true` when the tool should deactivate. */
  cancel(): boolean;
  preview(): Preview;
}

export const ok = (step: ToolStep = {}): ToolStep => step;
export const err = (error: string): ToolStep => ({ error });

/** The length of the segment being drawn, as the project writes lengths (feet and inches, or metric), for the label beside it. */
export function lengthText(mm: number, units: EntryUnits): string {
  // inches, as typed: 150.25", so what is read off the line can be typed back in as it is
  if (units.unitSystem === 'imperial') {
    const inches = (Math.round((mm / 25.4) * 1000) / 1000).toString();
    return `${inches}"`;
  }
  return formatLength(mm, { system: units.unitSystem });
}

export function lengthLabel(a: Vec3, b: Vec3, units: EntryUnits): string {
  return lengthText(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), units);
}
