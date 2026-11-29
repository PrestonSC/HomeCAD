import type { Vec3 } from '@homecad/core';
import type { Entry, Expected } from './numeric-entry';
import { onPlane } from './place-tool';
import {
  err,
  type PointerInput,
  type Preview,
  type Tool,
  type ToolEnv,
  type ToolStep,
} from './tool';

/**
 * Spot elevations (ui-ux.md): click a place on the ground, type its height; repeat; Enter makes them (with any already surveyed)
 * the terrain. A point can also be typed whole as `x,y,z`. A surface needs at least three points.
 */
export class SpotTool implements Tool {
  readonly id = 'spot';
  readonly name = 'Spot elevations';
  private spots: Vec3[] = [];
  private at: Vec3 | null = null;
  private cursor: Vec3 | null = null;

  constructor(private readonly env: ToolEnv) {}

  prompt(): string {
    if (this.at) return "Type the elevation here, like 102.5' (or click another place)";
    return this.spots.length === 0
      ? 'Click a place on the ground, then type its elevation'
      : `${this.spots.length} spot${this.spots.length === 1 ? '' : 's'}: click the next, or press Enter to make the ground`;
  }

  expects(): Expected | null {
    return this.at ? 'length' : 'point';
  }

  anchor(): Vec3 | null {
    return this.at;
  }

  pointerMove(input: PointerInput): void {
    this.cursor = onPlane(this.env, input.point);
  }

  click(input: PointerInput): ToolStep | undefined {
    this.at = onPlane(this.env, input.point);
    return undefined;
  }

  numeric(entry: Entry): ToolStep | undefined {
    if (this.at && entry.kind === 'length') {
      this.spots.push({ x: this.at.x, y: this.at.y, z: entry.mm });
      this.at = null;
      return undefined;
    }
    if (entry.kind === 'point') {
      const [x = 0, y = 0, z] = entry.values;
      if (z !== undefined) {
        this.spots.push({ x, y, z });
        this.at = null;
      } else this.at = { x, y, z: 0 };
      return undefined;
    }
    return err("Type an elevation, like 102.5', or a point x,y,z");
  }

  confirm(): ToolStep | undefined {
    const t = this.env.doc.site.terrain;
    const points = [...(t.kind === 'tin' ? t.points : []), ...this.spots];
    if (this.spots.length === 0) return err('Click a place and type its elevation first');
    if (points.length < 3)
      return err(`A surface needs at least 3 points: you have ${points.length}`);
    return {
      commands: [{ type: 'site.update', payload: { terrain: { kind: 'tin', points } } }],
      label: `Survey ${this.spots.length} spot elevation${this.spots.length === 1 ? '' : 's'}`,
      done: true,
    };
  }

  cancel(): boolean {
    if (this.at || this.spots.length > 0) {
      this.at = null;
      this.spots = [];
      return false;
    }
    return true;
  }

  preview(): Preview {
    const markers = [...this.spots, ...(this.at ? [this.at] : this.cursor ? [this.cursor] : [])];
    return { boxes: [], lines: [], markers };
  }
}
