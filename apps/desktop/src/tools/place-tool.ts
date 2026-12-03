import { mountOf, planMount, type Mounted } from './mounting';
import type { Assembly, CatalogItem, Part, PartDims, Transform, Vec3 } from '@homecad/core';
import { hasModel } from '@homecad/assemblies';
import { add3, length3, normalize3, scale3, sub3, transformToMat4 } from '@homecad/core';
import { fromPlane, localBoundsOf, planeFrame, rotationOnPlane, toPlane } from '@homecad/geometry';
import { bayFitKind, planBayFit, type BayFit } from './bay-fit';
import type { Entry, Expected } from './numeric-entry';
import {
  err,
  NO_PREVIEW,
  type PointerInput,
  type Preview,
  type Tool,
  type ToolEnv,
  type ToolStep,
} from './tool';

const MIN_SIZE = 1; // mm: anything smaller is a click that did not move

export function newPart(
  env: ToolEnv,
  item: CatalogItem,
  dims: PartDims,
  transform: Transform,
): Part {
  return {
    id: env.ids(),
    phaseCreatedId: env.doc.settings.currentPhaseId,
    catalogItemId: item.id,
    transform,
    dims,
    ops: [],
  };
}

const create = (part: Part): ToolStep => ({
  commands: [{ type: 'part.create', payload: { part } }],
  label: `Place ${part.catalogItemId}`,
});

/** Puts the point on the working plane (a snap may be off it; placing happens on the plane). */
export function onPlane(env: ToolEnv, p: Vec3): Vec3 {
  const c = toPlane(env.plane, p);
  return fromPlane(env.plane, c.x, c.y, 0);
}

/**
 * Place Part: a board with two points (start, end), a sheet with two corners (or a typed width and height), a unit with one
 * click. Whatever the catalog browser has chosen. The board lies on the working plane with its thickness up; the sheet and the
 * unit sit on it.
 */
export class PlaceTool implements Tool {
  readonly id = 'place';
  readonly name = 'Place part';
  private first: Vec3 | null = null;
  private cursor: Vec3 | null = null;
  /** Quarter turns the piece has been given with R (a sheet or board lies the other way; a unit faces another way). */
  private turns = 0;
  /** Where a batt or block would snap in under the cursor, or why not (items that fit a bay only). */
  private fit: BayFit | { error: string } | null = null;
  private readonly item: CatalogItem | undefined;

  /**
   * `whole`: a click puts a whole board or sheet down where it is clicked (what the app does); without it a board or sheet is sized
   * by two clicks (scripts and tests that draw one to a length).
   */
  constructor(
    private readonly env: ToolEnv,
    private readonly opts: { readonly whole?: boolean } = {},
  ) {
    this.item = env.activeItemId ? env.resolver.get(env.activeItemId) : undefined;
  }

  private get kind(): 'linear' | 'sheet' | 'unit' | null {
    const k = this.item?.kind;
    return k === 'linear' || k === 'sheet' || k === 'unit' ? k : null;
  }

  /** Things that are bought and counted by something you build, not placed by hand: a truss, a rack frame, a pool liner, a nursery plant. */
  private builtElsewhere(): string | null {
    const it = this.item;
    // a breaker is in the panel because a cable leaves the panel on it: one lying about in the room is never right
    if (it?.id.startsWith('electrical.breaker'))
      return `${it.name} is counted from the cables that leave a panel: draw a cable from the panel and set its breaker in the cable's Properties (the panel's own Properties choose the maker)`;
    if (!it || !it.tags?.includes('nodraw') || hasModel(it.unit?.model)) return null;
    const tool = it.tags.includes('truss')
      ? 'the Roof or Floor tool (it picks the trusses)'
      : it.tags.includes('rack-frame')
        ? 'the Rack tool'
        : it.tags.includes('liner') || it.tags.includes('pool')
          ? 'the Pool tool'
          : it.tags.includes('plant')
            ? 'the Tree tool'
            : null;
    return tool
      ? `${it.name} is counted by what you build with ${tool}: there is nothing to place by hand`
      : null;
  }

  prompt(): string {
    const own = this.builtElsewhere();
    if (own) return own;
    if (!this.item) return 'Choose something to place in the Catalog (click an item)';
    if (!this.kind)
      return `${this.item.name} cannot be placed with a click: it is measured, not drawn`;
    const name = this.item.name;
    if (bayFitKind(this.item))
      return `${name}: click a stud or joist bay to fit it in (hold Alt to place it freely)`;
    switch (this.kind) {
      case 'linear':
        return this.first
          ? `${name}: click the end point, or type a length`
          : `${name}: click to put one down (R turns it, Shift+click to size it yourself)`;
      case 'sheet':
        return this.first
          ? `${name}: click the opposite corner, or type width,height`
          : `${name}: click to put a whole sheet down (R turns it, Shift+click to size it yourself)`;
      case 'unit':
        if (this.mount)
          return this.mount.mode === 'wall'
            ? `${name}: click a wall to fix it there at its usual height (Alt: at the height you click)`
            : `${name}: click a ceiling to fix it there (Alt: place it freely)`;
        if (this.oriented)
          return this.first
            ? `${name}: click the way its front faces (click the same spot to leave it facing up the page)`
            : `${name}: click where it goes`;
        return `${name}: click where it goes`;
    }
  }

  /** A modelled item that is counted and not drawn as a block is placed as a furnishing; one modelled only for its catalog picture (a brick, a tile) is placed as a plain part. */
  private get drawnByModel(): boolean {
    return hasModel(this.item?.unit?.model) && Boolean(this.item?.tags?.includes('nodraw'));
  }

  /** Furniture and appliances have a front, so they take a second click to say which way it faces. */
  private get oriented(): boolean {
    return (
      this.item?.category === 'furniture' ||
      this.item?.category === 'appliance' ||
      this.drawnByModel
    );
  }

  /** The rotation that turns the piece's front (its +y) towards `to`, seen from `from`, on the working plane. */
  private facing(from: Vec3, to: Vec3): Transform['rotation'] {
    const frame = planeFrame(this.env.plane);
    const a = toPlane(this.env.plane, from);
    const b = toPlane(this.env.plane, to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (Math.hypot(dx, dy) < 300) return rotationOnPlane(this.env.plane, frame.x);
    // the piece's own x is the facing direction turned a quarter back
    return rotationOnPlane(this.env.plane, add3(scale3(frame.x, dy), scale3(frame.y, -dx)));
  }

  expects(): Expected | null {
    if (!this.kind) return null;
    if (this.kind === 'unit') return 'point';
    if (!this.first) return 'point';
    return this.kind === 'linear' ? 'length' : 'size';
  }

  /** R turns what is about to be placed a quarter turn. */
  key(k: string): boolean {
    if (k !== 'r' && k !== 'R') return false;
    if (!this.item || !this.kind) return false;
    this.turns = (this.turns + 1) % 4;
    return true;
  }

  /** The direction along the plane that the piece's own x runs, turned by R. */
  private along(): Vec3 {
    const f = planeFrame(this.env.plane);
    const a = (this.turns * Math.PI) / 2;
    return add3(scale3(f.x, Math.cos(a)), scale3(f.y, Math.sin(a)));
  }

  /**
   * A whole piece of what is chosen, centred on `c`: a stock board at its usual length, or a sheet at its full size (a 4x8 of plywood is
   * 4 ft one way and 8 the other; R turns it). `null` for what has no stock size to put down.
   */
  private wholePiece(c: Vec3): { a: Vec3; b: Vec3 } | null {
    const item = this.item;
    if (!item) return null;
    const f = planeFrame(this.env.plane);
    if (this.kind === 'linear') {
      const v = item.variants.find((x) => x.default) ?? item.variants[0];
      const length = v?.length ?? 2438.4;
      const d = this.along();
      return { a: add3(c, scale3(d, -length / 2)), b: add3(c, scale3(d, length / 2)) };
    }
    if (this.kind === 'sheet' && item.sheet) {
      const w = item.sheet.width;
      const l = item.sheet.length ?? item.sheet.width;
      const [sx, sy] = this.turns % 2 === 0 ? [w, l] : [l, w];
      const half = add3(scale3(f.x, sx / 2), scale3(f.y, sy / 2));
      return { a: sub3(c, half), b: add3(c, half) };
    }
    return null;
  }

  anchor(): Vec3 | null {
    return this.first;
  }

  pointerMove(input: PointerInput): void {
    this.lastInput = input;
    this.cursor = onPlane(this.env, input.point);
    this.fit = this.fitFor(input);
  }

  /** Batts, boards and blocks that fit a bay snap into the stud or joist bay under the cursor (Alt places them freely). */
  wantsHit(): boolean {
    return bayFitKind(this.item) !== null || this.mount !== null;
  }

  /** Lights, speakers, screens and the like fix to a wall or a ceiling: they snap to the surface under the cursor. */
  private get mount(): ReturnType<typeof mountOf> {
    return this.kind === 'unit' && this.drawnByModel ? mountOf(this.item) : null;
  }

  private lastInput: PointerInput | null = null;

  /** Where the mounted item would go for this pointer (null when the pointer is not on a wall or ceiling it can take). */
  private mounted(input: PointerInput | null): Mounted | null {
    const m = this.mount;
    if (!m || !input || !this.item) return null;
    return planMount(this.env.doc, this.item, m, input, this.env.floorZ ?? 0);
  }

  private fitFor(input: PointerInput): BayFit | { error: string } | null {
    if (!this.item || input.alt || bayFitKind(this.item) === null) return null;
    return planBayFit(this.env, this.item, input);
  }

  click(input: PointerInput): ToolStep | undefined {
    if (!this.item) return err('Choose an item in the Catalog first');
    if (!this.kind) return err(`${this.item.name} cannot be placed with a click`);
    const own = this.builtElsewhere();
    if (own) return err(own);
    const snapped = this.fitFor(input);
    if (snapped) {
      if ('error' in snapped) return err(snapped.error);
      return create(newPart(this.env, this.item!, snapped.dims, snapped.transform));
    }
    if (this.mount && !(input.alt && this.mount.mode === 'ceiling')) {
      const m = this.mounted(input);
      if (!m)
        return err(
          this.mount.mode === 'wall'
            ? 'Click on the face of a wall to fix it there (Alt: place it freely)'
            : 'Click on a ceiling to fix it there (Alt: place it freely)',
        );
      return this.placeUnit(m.position, m.rotation);
    }
    const p = onPlane(this.env, input.point);
    if (this.kind === 'unit' && this.oriented) {
      if (!this.first) {
        this.first = p;
        return undefined;
      }
      const at = this.first;
      this.first = null;
      return this.placeUnit(at, this.facing(at, p));
    }
    if (this.kind === 'unit') return this.placeUnit(p);
    if (!this.first) {
      // a click puts down a whole board or sheet where you click; Shift-click starts one you size yourself
      const whole = this.opts.whole && !input.shift ? this.wholePiece(p) : null;
      if (whole)
        return this.kind === 'linear'
          ? this.placeBoard(whole.a, whole.b)
          : this.placeSheet(whole.a, whole.b);
      this.first = p;
      return undefined;
    }
    return this.kind === 'linear' ? this.placeBoard(this.first, p) : this.placeSheet(this.first, p);
  }

  numeric(entry: Entry, _input?: PointerInput | null): ToolStep | undefined {
    if (!this.item || !this.kind) return err('Choose an item in the Catalog first');
    const plane = this.env.plane;
    if (!this.first || this.kind === 'unit') {
      if (entry.kind !== 'point') return err("Type a point, like 3',4'");
      const p = pointFrom(this.env, entry, null);
      if (this.kind === 'unit') return this.placeUnit(p);
      this.first = p;
      return undefined;
    }
    if (this.kind === 'linear') {
      if (entry.kind === 'point')
        return this.placeBoard(this.first, pointFrom(this.env, entry, this.first));
      if (entry.kind !== 'length') return err("Type a length, like 8' or 2.4m");
      // the direction is where the cursor is pointing, else along the plane's x
      const dir =
        this.cursor && length3(sub3(this.cursor, this.first)) > MIN_SIZE
          ? normalize3(sub3(this.cursor, this.first))
          : planeFrame(plane).x;
      return this.placeBoard(this.first, add3(this.first, scale3(dir, entry.mm)));
    }
    if (entry.kind !== 'point' || entry.values.length < 2 || entry.relative)
      return err("Type a width and a height, like 4',8'");
    const o = toPlane(plane, this.first);
    return this.placeSheet(
      this.first,
      fromPlane(plane, o.x + entry.values[0]!, o.y + entry.values[1]!, 0),
    );
  }

  confirm(): ToolStep | undefined {
    return undefined;
  }

  cancel(): boolean {
    if (this.first) {
      this.first = null;
      return false;
    }
    return true;
  }

  preview(): Preview {
    if (!this.item || !this.kind) return NO_PREVIEW;
    const { env } = this;
    if (this.fit && !('error' in this.fit))
      return {
        boxes: [{ matrix: [...transformToMat4(this.fit.transform)], ...this.fit.box }],
        lines: [],
        markers: [],
        label: this.fit.label,
      };
    if (
      this.kind === 'unit' &&
      this.mount &&
      !(this.lastInput?.alt && this.mount.mode === 'ceiling')
    ) {
      const m = this.mounted(this.lastInput);
      const sz = this.item.unit?.size;
      if (!m || !sz) return { ...NO_PREVIEW, label: 'click a wall or ceiling' };
      return {
        boxes: [
          {
            matrix: [...transformToMat4({ position: m.position, rotation: m.rotation })],
            min: { x: -sz.x / 2, y: -sz.y / 2, z: 0 },
            max: { x: sz.x / 2, y: sz.y / 2, z: sz.z },
          },
        ],
        lines: [],
        markers: [m.position],
        label: m.label,
      };
    }
    if (this.kind === 'unit') {
      if (!this.cursor) return NO_PREVIEW;
      const dims: PartDims = { kind: 'unit' };
      // an item that is drawn from a model has no block of its own: the ghost is its footprint box
      const sz = this.item.unit?.size;
      const b =
        localBoundsOf(dims, this.item) ??
        (sz
          ? {
              min: { x: -sz.x / 2, y: -sz.y / 2, z: 0 },
              max: { x: sz.x / 2, y: sz.y / 2, z: sz.z },
            }
          : null);
      const at = this.oriented && this.first ? this.first : this.cursor;
      const rotation =
        this.oriented && this.first
          ? this.facing(this.first, this.cursor)
          : rotationOnPlane(env.plane, this.along());
      return b
        ? {
            boxes: [{ matrix: [...transformToMat4({ position: at, rotation })], ...b }],
            lines: this.oriented && this.first ? [[this.first, this.cursor]] : [],
            markers: [at],
          }
        : NO_PREVIEW;
    }
    if (!this.first) {
      if (!this.cursor) return NO_PREVIEW;
      // before the first click: a shadow of what a click would put down, centred on the cursor (a board at its stock length, a sheet at
      // its full size, turned with R)
      const whole = this.opts.whole ? this.wholePiece(this.cursor) : null;
      const placed = whole
        ? this.kind === 'linear'
          ? this.boardFor(whole.a, whole.b)
          : this.sheetFor(whole.a, whole.b)
        : null;
      return {
        boxes: placed ? [placed.box] : [],
        lines: [],
        markers: [this.cursor],
        ...(placed
          ? { label: 'click to place · R turns it · Shift+click to size it yourself' }
          : {}),
      };
    }
    if (!this.cursor) return { boxes: [], lines: [], markers: [this.first] };
    if (this.kind === 'linear') {
      const board = this.boardFor(this.first, this.cursor);
      if (!board) return { boxes: [], lines: [[this.first, this.cursor]], markers: [this.first] };
      return {
        boxes: [board.box],
        lines: [[this.first, this.cursor]],
        markers: [this.first],
        label: this.lengthLabel(board.length),
      };
    }
    const sheet = this.sheetFor(this.first, this.cursor);
    return sheet
      ? {
          boxes: [sheet.box],
          lines: [],
          markers: [this.first],
          label: `${Math.round(sheet.w)} × ${Math.round(sheet.h)} mm`,
        }
      : { boxes: [], lines: [], markers: [this.first] };
  }

  // ───────────────────────────── building parts ─────────────────────────────

  private lengthLabel(mm: number): string {
    return this.env.units.unitSystem === 'metric'
      ? `${Math.round(mm)} mm`
      : `${(mm / 25.4).toFixed(2)}″`;
  }

  /** The board from `a` to `b`: its transform, its dims and the box to draw. */
  private boardFor(
    a: Vec3,
    b: Vec3,
  ): {
    transform: Transform;
    dims: PartDims;
    length: number;
    box: Preview['boxes'][number];
  } | null {
    const item = this.item!;
    const length = length3(sub3(b, a));
    if (length < MIN_SIZE) return null;
    const dims: PartDims = { kind: 'linear', length };
    const local = localBoundsOf(dims, item);
    if (!local) return null;
    const rotation = rotationOnPlane(this.env.plane, sub3(b, a));
    const thickness = local.max.z - local.min.z;
    // the board's own centre line sits half a thickness above the plane, so it rests on it
    const position = add3(a, scale3(planeFrame(this.env.plane).z, thickness / 2));
    const transform: Transform = { position, rotation };
    return { transform, dims, length, box: { matrix: [...transformToMat4(transform)], ...local } };
  }

  private placeBoard(a: Vec3, b: Vec3): ToolStep {
    const board = this.boardFor(a, b);
    if (!board) return err('The start and end are the same point');
    this.first = null;
    return create(newPart(this.env, this.item!, board.dims, board.transform));
  }

  private sheetFor(
    a: Vec3,
    b: Vec3,
  ): {
    transform: Transform;
    dims: PartDims;
    w: number;
    h: number;
    box: Preview['boxes'][number];
  } | null {
    const pa = toPlane(this.env.plane, a);
    const pb = toPlane(this.env.plane, b);
    const w = Math.abs(pb.x - pa.x);
    const h = Math.abs(pb.y - pa.y);
    if (w < MIN_SIZE || h < MIN_SIZE) return null;
    const dims: PartDims = {
      kind: 'sheet',
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h },
          { x: 0, y: h },
        ],
      },
    };
    const local = localBoundsOf(dims, this.item!);
    if (!local) return null;
    const corner = fromPlane(this.env.plane, Math.min(pa.x, pb.x), Math.min(pa.y, pb.y), 0);
    const transform: Transform = {
      position: corner,
      rotation: rotationOnPlane(this.env.plane, planeFrame(this.env.plane).x),
    };
    return { transform, dims, w, h, box: { matrix: [...transformToMat4(transform)], ...local } };
  }

  private placeSheet(a: Vec3, b: Vec3): ToolStep {
    const sheet = this.sheetFor(a, b);
    if (!sheet) return err('A sheet needs a width and a height');
    this.first = null;
    return create(newPart(this.env, this.item!, sheet.dims, sheet.transform));
  }

  /** A piece with a model is placed as a `furnishing` assembly: the product is counted and the model is drawn from flat pieces. */
  private placeModelled(p: Vec3, rotation: Transform['rotation']): ToolStep {
    const { env } = this;
    const item = this.item!;
    const level = env.activeLevelId ? env.doc.levels[env.activeLevelId] : undefined;
    const id = env.ids();
    const assembly = {
      id,
      type: 'furnishing',
      name: item.name,
      typeVersion: 1,
      phaseCreatedId: env.doc.settings.currentPhaseId,
      host: level ? { kind: 'level', levelId: level.id } : { kind: 'site' },
      placement: {
        position: { ...p, z: p.z - (level?.elevation ?? 0) },
        rotation,
      },
      params: { item: item.id },
      relations: [],
      overrides: {},
    } as unknown as Assembly;
    return {
      commands: [{ type: 'assembly.create', payload: { assembly } }],
      label: `Place ${item.name}`,
      select: [{ kind: 'assembly', id }],
    };
  }

  private placeUnit(p: Vec3, facing?: Transform['rotation']): ToolStep {
    const rotation = facing ?? rotationOnPlane(this.env.plane, this.along());
    const model = this.item?.unit?.model;
    if (model && this.drawnByModel) return this.placeModelled(p, rotation);
    return create(newPart(this.env, this.item!, { kind: 'unit' }, { position: p, rotation }));
  }
}

/** A typed point as a world point on the plane, absolute or relative to `from` (plane coordinates, millimetres). */
export function pointFrom(
  env: ToolEnv,
  entry: Extract<Entry, { kind: 'point' }>,
  from: Vec3 | null,
): Vec3 {
  const [x = 0, y = 0] = entry.values;
  if (entry.relative && from) {
    const f = toPlane(env.plane, from);
    return fromPlane(env.plane, f.x + x, f.y + y, 0);
  }
  return fromPlane(env.plane, x, y, 0);
}
