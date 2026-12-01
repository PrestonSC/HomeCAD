import { quatYaw, quatRotationZ, type Assembly, type Command, type Vec3 } from '@homecad/core';
import { onPlane, pointFrom } from './place-tool';
import { rejoinWallCommands } from './move3d';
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

/** The shortest a wall may be stretched to. */
const MIN = 300;

/**
 * Stretch a wall at one end: select a wall, click near the end to move, then click where that end goes. The other end stays where it is,
 * so the wall changes its length and its angle together. The corners and tees it makes or lets go of are worked out again.
 */
export class StretchWallTool implements Tool {
  readonly id = 'stretch-wall';
  readonly name = 'Stretch wall end';
  private readonly wall: Assembly | undefined;
  private end: 'start' | 'end' | null = null;
  private cursor: Vec3 | null = null;

  constructor(private readonly env: ToolEnv) {
    const picked = env.selection.flatMap((i) => (i.kind === 'assembly' ? [i.id] : []));
    const only = picked.length === 1 ? env.doc.assemblies[picked[0]!] : undefined;
    this.wall = only?.type === 'wall' && only.host.kind !== 'assembly' ? only : undefined;
  }

  private ends(): { start: Vec3; end: Vec3 } | null {
    const w = this.wall;
    if (!w) return null;
    const yaw = quatYaw(w.placement.rotation);
    const length = Number((w.params as { length?: number }).length ?? 0);
    const s = w.placement.position;
    return {
      start: s,
      end: { x: s.x + Math.cos(yaw) * length, y: s.y + Math.sin(yaw) * length, z: s.z },
    };
  }

  prompt(): string {
    if (!this.wall) return 'Stretch wall end: select one wall first';
    return this.end === null
      ? 'Stretch wall end: click near the end to move'
      : 'Stretch wall end: click where the end goes, or type a point';
  }
  expects(): Expected | null {
    return this.end === null ? null : 'point';
  }
  anchor(): Vec3 | null {
    const e = this.ends();
    if (!e || this.end === null) return null;
    return this.end === 'start' ? e.end : e.start;
  }
  pointerMove(input: PointerInput): void {
    this.cursor = onPlane(this.env, input.point);
  }

  click(input: PointerInput): ToolStep | undefined {
    const e = this.ends();
    if (!e) return err('Select one wall first');
    const p = onPlane(this.env, input.point);
    if (this.end === null) {
      const ds = Math.hypot(p.x - e.start.x, p.y - e.start.y);
      const de = Math.hypot(p.x - e.end.x, p.y - e.end.y);
      this.end = ds <= de ? 'start' : 'end';
      return undefined;
    }
    return this.stretch(p);
  }

  numeric(entry: Entry): ToolStep | undefined {
    if (entry.kind !== 'point') return err('Type a point, like 0,0');
    const e = this.ends();
    if (!e) return err('Select one wall first');
    if (this.end === null) return err('Click near the end to move first');
    const fixed = this.end === 'start' ? e.end : e.start;
    return this.stretch(pointFrom(this.env, entry, fixed));
  }

  private stretch(p: Vec3): ToolStep {
    const w = this.wall!;
    const e = this.ends()!;
    const fixed = this.end === 'start' ? e.end : e.start;
    const length = Math.hypot(p.x - fixed.x, p.y - fixed.y);
    if (length < MIN) return err('Too short: a wall needs to be at least a foot long');
    const from = this.end === 'start' ? p : fixed;
    const to = this.end === 'start' ? fixed : p;
    const yaw = Math.atan2(to.y - from.y, to.x - from.x);
    const commands: Command[] = [
      {
        type: 'assembly.place',
        payload: {
          id: w.id,
          placement: {
            position: { x: from.x, y: from.y, z: w.placement.position.z },
            rotation: quatRotationZ(yaw),
          },
        },
      },
      { type: 'assembly.updateParams', payload: { id: w.id, patch: { length } } },
      ...rejoinWallCommands(this.env.doc, [
        {
          asm: w,
          delta: { x: 0, y: 0, z: 0 },
          line: { start: { x: from.x, y: from.y }, end: { x: to.x, y: to.y } },
        },
      ]),
    ];
    return { commands, label: `Stretch ${w.name}`, done: true };
  }

  confirm(): ToolStep | undefined {
    return undefined;
  }
  cancel(): boolean {
    if (this.end !== null) {
      this.end = null;
      return false;
    }
    return true;
  }

  preview(): Preview {
    const e = this.ends();
    if (!e || !this.cursor) return NO_PREVIEW;
    if (this.end === null) return { boxes: [], lines: [], markers: [this.cursor] };
    const fixed = this.end === 'start' ? e.end : e.start;
    const len = Math.round(Math.hypot(this.cursor.x - fixed.x, this.cursor.y - fixed.y));
    return {
      boxes: [],
      lines: [[fixed, this.cursor]],
      markers: [fixed, this.cursor],
      label: `${len} mm`,
    };
  }
}
