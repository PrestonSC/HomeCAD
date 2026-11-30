import type { Vec3 } from '@homecad/core';
import { calibrateUnderlay } from '@homecad/site';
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

/**
 * Calibrate an underlay picture: click two places on it whose real distance you know (a property line, a dimension printed on
 * the plat), then type that distance. The picture is rescaled about the first point, as one undo step.
 */
export class CalibrateTool implements Tool {
  readonly id = 'calibrate';
  readonly name = 'Calibrate underlay';
  private a: Vec3 | null = null;
  private b: Vec3 | null = null;
  private cursor: Vec3 | null = null;

  constructor(
    private readonly env: ToolEnv,
    private readonly underlayId: string,
  ) {}

  prompt(): string {
    if (!this.a) return 'Click the first end of a distance you know';
    if (!this.b) return 'Click the other end';
    return "Type the real distance between them, like 100'";
  }
  expects(): Expected | null {
    return this.b ? 'length' : null;
  }
  anchor(): Vec3 | null {
    return this.b ? null : this.a;
  }
  pointerMove(input: PointerInput): void {
    this.cursor = onPlane(this.env, input.point);
  }
  click(input: PointerInput): ToolStep | undefined {
    if (!this.env.doc.site.underlays.some((u) => u.id === this.underlayId))
      return { ...err('That underlay is gone'), done: true };
    const p = onPlane(this.env, input.point);
    if (!this.a) this.a = p;
    else if (!this.b) {
      if (Math.hypot(p.x - this.a.x, p.y - this.a.y) < 1)
        return err('Pick a second place, away from the first');
      this.b = p;
    }
    return undefined;
  }
  numeric(entry: Entry): ToolStep | undefined {
    if (!this.a || !this.b) return err('Click the two places first');
    if (entry.kind !== 'length') return err("Type a distance, like 100' or 30m");
    const u = this.env.doc.site.underlays.find((x) => x.id === this.underlayId);
    if (!u) return { ...err('That underlay is gone'), done: true };
    const r = calibrateUnderlay(this.a, this.b, entry.mm, {
      scale: u.scale,
      position: u.transform.position,
    });
    if (!r) return err('That distance cannot be used');
    return {
      commands: [
        {
          type: 'underlay.update',
          payload: {
            id: u.id,
            scale: r.scale,
            transform: {
              ...u.transform,
              position: { x: r.position.x, y: r.position.y, z: u.transform.position.z },
            },
          },
        },
      ],
      label: 'Calibrate underlay',
      done: true,
    };
  }
  confirm(): undefined {
    return undefined;
  }
  cancel(): boolean {
    if (this.b || this.a) {
      this.a = this.b = null;
      return false;
    }
    return true;
  }
  preview(): Preview {
    if (!this.a) return NO_PREVIEW;
    const end = this.b ?? this.cursor;
    return {
      boxes: [],
      lines: end ? [[this.a, end]] : [],
      markers: [this.a, ...(this.b ? [this.b] : [])],
    };
  }
}
