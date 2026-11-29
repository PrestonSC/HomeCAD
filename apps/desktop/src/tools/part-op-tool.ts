import type { Command, PartOp, Vec3 } from '@homecad/core';
import {
  add3,
  dot3,
  length3,
  mat4Invert,
  mat4TransformDirection,
  mat4TransformPoint,
  normalize3,
  scale3,
  sub3,
} from '@homecad/core';
import type { BoxFace, ResolvedPart } from '@homecad/geometry';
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

export type OpMode = 'miter' | 'bevel' | 'hole' | 'notch' | 'trim' | 'extend';

export const OP_NAMES: Readonly<Record<OpMode, string>> = {
  miter: 'Miter end',
  bevel: 'Bevel end',
  hole: 'Drill hole',
  notch: 'Cut notch',
  trim: 'Trim to face',
  extend: 'Extend to face',
};

type Hit = NonNullable<PointerInput['hit']>;

const SIDE_FACES: readonly BoxFace[] = ['top', 'bottom', 'left', 'right'];

/** A world point in a part's own frame. */
function toLocal(part: ResolvedPart, p: Vec3): Vec3 {
  const inv = mat4Invert(part.worldTransform);
  return inv ? mat4TransformPoint(inv, p) : p;
}
function directionToLocal(part: ResolvedPart, d: Vec3): Vec3 {
  const inv = mat4Invert(part.worldTransform);
  return inv ? normalize3(mat4TransformDirection(inv, d)) : d;
}

/**
 * Cuts on a part (miter, bevel, hole, notch) and the two "to a face" tools (trim and extend). Each starts with a click on the
 * part (and, for trim and extend, a click on the face to meet); sizes and angles are typed. The result is an op on the part, or
 * a new length: ordinary edits, undone like any other.
 */
export class PartOpTool implements Tool {
  readonly id: OpMode;
  readonly name: string;
  private stage = 0;
  private target: { part: ResolvedPart; hit: Hit } | null = null;
  private cursor: Vec3 | null = null;

  constructor(
    private readonly env: ToolEnv,
    readonly mode: OpMode,
  ) {
    this.id = mode;
    this.name = OP_NAMES[mode];
  }

  prompt(): string {
    if (this.stage === 0) {
      switch (this.mode) {
        case 'miter':
        case 'bevel':
          return `${this.name}: click a board near the end to cut`;
        case 'hole':
          return `${this.name}: click the face to drill, where the centre goes`;
        case 'notch':
          return `${this.name}: click the face, where the middle of the notch goes`;
        case 'trim':
          return `${this.name}: click the board to shorten, near its end`;
        case 'extend':
          return `${this.name}: click the board to lengthen, near its end`;
      }
    }
    switch (this.mode) {
      case 'miter':
      case 'bevel':
        return 'Type the angle in degrees (45 is a square corner of two boards)';
      case 'hole':
        return 'Type the diameter, like 3/8" or 10mm';
      case 'notch':
        return 'Type the width and the depth, like 1.5",0.75"';
      case 'trim':
      case 'extend':
        return 'Click the face of the other part to meet';
    }
  }

  expects(): Expected | null {
    if (this.stage === 0) return null;
    switch (this.mode) {
      case 'miter':
      case 'bevel':
        return 'angle';
      case 'hole':
        return 'length';
      case 'notch':
        return 'size';
      default:
        return null;
    }
  }

  anchor(): Vec3 | null {
    return null;
  }

  pointerMove(input: PointerInput): void {
    this.cursor = input.hit?.point ?? input.point;
  }

  click(input: PointerInput): ToolStep | undefined {
    const hit = input.hit;
    if (!hit) return err('Click on a part');
    if (this.stage === 0) return this.first(hit);
    // second click: trim and extend meet the face of another part
    if (this.mode === 'trim' || this.mode === 'extend') return this.meet(hit);
    return undefined;
  }

  private first(hit: Hit): ToolStep | undefined {
    const doc = this.env.doc;
    if (!doc.parts[hit.part.id]) return err('That is not a part you can cut');
    const needsBoard =
      this.mode === 'miter' ||
      this.mode === 'bevel' ||
      this.mode === 'trim' ||
      this.mode === 'extend';
    if (needsBoard && hit.part.dims.kind !== 'linear')
      return err('This works on boards (parts with a length)');
    if (
      (this.mode === 'hole' || this.mode === 'notch') &&
      !SIDE_FACES.includes(hit.face) &&
      !(this.mode === 'hole')
    )
      return err('Click the top, bottom or a side of the part');
    this.target = { part: hit.part, hit };
    this.stage = 1;
    return undefined;
  }

  numeric(entry: Entry, _input?: PointerInput | null): ToolStep | undefined {
    const t = this.target;
    if (!t || this.stage === 0) return err('Click the part first');
    const { part, hit } = t;
    const local = toLocal(part, hit.point);
    const b = part.localBounds;
    switch (this.mode) {
      case 'miter':
      case 'bevel': {
        if (entry.kind !== 'angle') return err('Type an angle in degrees');
        if (Math.abs(entry.degrees) >= 90) return err('An end cut must be less than 90°');
        const end = local.x > (b.min.x + b.max.x) / 2 ? 'end' : 'start';
        const op: PartOp = {
          op: this.mode,
          end,
          angle: (entry.degrees * Math.PI) / 180,
          axis: this.mode === 'miter' ? 'width' : 'thickness',
        };
        return this.addOp(op, `${OP_NAMES[this.mode]} ${entry.degrees}°`);
      }
      case 'hole': {
        if (entry.kind !== 'length') return err('Type a diameter');
        if (!(entry.mm > 0)) return err('The diameter must be more than zero');
        const op: PartOp = {
          op: 'hole',
          face: hit.face,
          center: this.holeCentre(part, local, hit.face),
          diameter: entry.mm,
        };
        return this.addOp(op, 'Drill hole');
      }
      case 'notch': {
        if (entry.kind !== 'point' || entry.values.length < 2)
          return err('Type the width and the depth, like 1.5",0.75"');
        const [width, depth] = entry.values as [number, number];
        if (!(width > 0) || !(depth > 0))
          return err('The width and the depth must be more than zero');
        if (!SIDE_FACES.includes(hit.face))
          return err('Click the top, bottom or a side of the part');
        const op: PartOp = {
          op: 'notch',
          face: hit.face,
          at: local.x - b.min.x - width / 2,
          width,
          depth,
        };
        return this.addOp(op, 'Cut notch');
      }
      default:
        return err('Click the face of the other part');
    }
  }

  /** The hole centre as the op wants it: along the length from the start, then across the part from its centre line. */
  private holeCentre(part: ResolvedPart, local: Vec3, face: BoxFace): { x: number; y: number } {
    const b = part.localBounds;
    if (face === 'top' || face === 'bottom') return { x: local.x - b.min.x, y: local.y };
    if (face === 'left' || face === 'right') return { x: local.x - b.min.x, y: local.z };
    return { x: local.y, y: local.z };
  }

  private addOp(op: PartOp, label: string): ToolStep {
    const part = this.env.doc.parts[this.target!.part.id]!;
    const commands: Command[] = [
      { type: 'part.update', payload: { id: part.id, patch: { ops: [...part.ops, op] } } },
    ];
    this.stage = 0;
    this.target = null;
    return { commands, label };
  }

  /** Trim: cut the board off where it meets the face. Extend: lengthen it until it does. */
  private meet(other: Hit): ToolStep {
    const t = this.target!;
    const a = t.part;
    const docPart = this.env.doc.parts[a.id];
    if (!docPart) return err('The part is gone');
    if (other.part.id === a.id) return err('Pick a face of a different part');
    const n = normalize3(other.normal);
    const localA = toLocal(a, t.hit.point);
    const end = localA.x > (a.localBounds.min.x + a.localBounds.max.x) / 2 ? 'end' : 'start';

    if (this.mode === 'trim') {
      // the plane through the clicked point, facing into the other part: what lies beyond it (inside the other part) is cut away
      const origin = toLocal(a, other.point);
      const normal = directionToLocal(a, scale3(n, -1));
      const op: PartOp = { op: 'cutPlane', plane: { origin, normal } };
      this.stage = 0;
      this.target = null;
      return {
        commands: [
          { type: 'part.update', payload: { id: a.id, patch: { ops: [...docPart.ops, op] } } },
        ],
        label: 'Trim to face',
      };
    }

    // extend: how far along the board's own axis the face is, from the chosen end
    if (docPart.dims.kind !== 'linear') return err('This works on boards');
    const axis = normalize3(mat4TransformDirection(a.worldTransform, { x: 1, y: 0, z: 0 }));
    const out = end === 'end' ? axis : scale3(axis, -1);
    const tip = mat4TransformPoint(a.worldTransform, {
      x: end === 'end' ? a.localBounds.max.x : a.localBounds.min.x,
      y: 0,
      z: 0,
    });
    const denom = dot3(out, n);
    if (Math.abs(denom) < 1e-6) return err('That face is parallel to the board: it never meets it');
    const reach = dot3(sub3(other.point, tip), n) / denom;
    if (!(reach > 1e-6)) return err('That face is behind the end: use Trim to cut back to it');
    if (length3(scale3(out, reach)) > 1e6) return err('That is more than a kilometre away');
    const commands: Command[] = [
      {
        type: 'part.update',
        payload: {
          id: a.id,
          patch: { dims: { ...docPart.dims, length: docPart.dims.length + reach } },
        },
      },
    ];
    if (end === 'start') {
      commands.push({
        type: 'part.place',
        payload: {
          id: a.id,
          transform: {
            ...docPart.transform,
            position: add3(docPart.transform.position, scale3(out, reach)),
          },
        },
      });
    }
    this.stage = 0;
    this.target = null;
    return { commands, label: 'Extend to face' };
  }

  confirm(): ToolStep | undefined {
    return undefined;
  }

  cancel(): boolean {
    if (this.stage > 0) {
      this.stage = 0;
      this.target = null;
      return false;
    }
    return true;
  }

  preview(): Preview {
    const m = this.target ? this.target.hit.point : this.cursor;
    return m ? { boxes: [], lines: [], markers: [m] } : NO_PREVIEW;
  }
}
