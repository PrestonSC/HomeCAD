import type { Annotation, Vec3 } from '@homecad/core';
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
  lengthLabel,
} from './tool';

export type SketchMode = 'sketch-line' | 'sketch-rect';

export const SKETCH_NAMES: Readonly<Record<SketchMode, string>> = {
  'sketch-line': 'Sketch lines',
  'sketch-rect': 'Sketch a rectangle',
};

const MIN = 25;

/**
 * Quick layout lines to build from. `sketch-line`: click the corners one after another (type a length to go that far the way the
 * cursor points; Enter ends the line; clicking the first point again closes it into a shape). `sketch-rect`: click two opposite
 * corners, or click one and type `@width,height`. Each sketch is kept in the project on the level being drawn on; walls, a slab or a
 * foundation can be built along it, and everything else snaps to its corners.
 */
export class SketchTool implements Tool {
  readonly name: string;
  private points: Vec3[] = [];
  private cursor: Vec3 | null = null;

  constructor(
    private readonly env: ToolEnv,
    readonly id: SketchMode,
  ) {
    this.name = SKETCH_NAMES[id];
  }

  prompt(): string {
    const n = this.points.length;
    if (this.id === 'sketch-rect')
      return n === 0
        ? 'Rectangle: click a corner'
        : 'Rectangle: click the opposite corner, or type @width,height';
    if (n === 0) return 'Sketch: click the start';
    return n < 3
      ? 'Sketch: click the next corner or type a length. Enter ends the line'
      : 'Sketch: click the next corner, click the first point to close the shape, Enter to end';
  }

  expects(): Expected | null {
    return this.points.length === 0 || this.id === 'sketch-rect' ? 'point' : 'length';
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
    const last = this.points.at(-1);
    if (entry.kind === 'point') {
      const [x = 0, y = 0] = entry.values;
      return this.add(
        entry.relative && last
          ? { x: last.x + x, y: last.y + y, z: last.z }
          : { x, y, z: last?.z ?? this.env.plane.origin.z },
      );
    }
    if (entry.kind === 'length' && last && this.id === 'sketch-line') {
      // the way the cursor points from the last corner (along x until it has moved)
      const c = this.cursor;
      const dx = c ? c.x - last.x : 1;
      const dy = c ? c.y - last.y : 0;
      const d = Math.hypot(dx, dy) || 1;
      return this.add({
        x: last.x + (dx / d) * entry.mm,
        y: last.y + (dy / d) * entry.mm,
        z: last.z,
      });
    }
    return err(this.id === 'sketch-rect' ? 'Type @width,height' : 'Type a length');
  }

  private add(p: Vec3): ToolStep | undefined {
    const first = this.points[0];
    if (this.id === 'sketch-rect') {
      if (!first) {
        this.points = [p];
        return undefined;
      }
      if (Math.abs(p.x - first.x) < MIN || Math.abs(p.y - first.y) < MIN) return err('Too small');
      const z = first.z;
      return this.finish(
        [
          { x: first.x, y: first.y, z },
          { x: p.x, y: first.y, z },
          { x: p.x, y: p.y, z },
          { x: first.x, y: p.y, z },
        ],
        true,
      );
    }
    const last = this.points.at(-1);
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < MIN) return undefined; // the same place twice
    if (first && this.points.length >= 3 && Math.hypot(p.x - first.x, p.y - first.y) < MIN * 4)
      return this.finish(this.points, true);
    this.points.push(p);
    return undefined;
  }

  confirm(): ToolStep | undefined {
    if (this.id === 'sketch-line') {
      if (this.points.length < 2) return err('A sketch needs at least 2 points');
      return this.finish(this.points, false);
    }
    return undefined;
  }

  private finish(pts: readonly Vec3[], closed: boolean): ToolStep {
    const n = Object.values(this.env.doc.annotations).filter((a) => a.kind === 'sketch').length;
    const annotation: Annotation = {
      id: this.env.ids(),
      phaseCreatedId: this.env.doc.settings.currentPhaseId,
      levelId: this.env.activeLevelId,
      viewId: null,
      kind: 'sketch',
      label: `Sketch ${n + 1}`,
      points: pts.map((p) => ({ ...p })),
      ...(closed ? { closed: true } : {}),
    };
    this.points = [];
    this.cursor = null;
    return {
      commands: [{ type: 'annotation.create', payload: { annotation } }],
      label: closed ? 'Sketch a shape' : 'Sketch lines',
      select: [{ kind: 'annotation', id: annotation.id }],
    };
  }

  cancel(): boolean {
    if (this.points.length > 0) {
      this.points = [];
      return false;
    }
    return true;
  }

  preview(): Preview {
    if (this.points.length === 0) return NO_PREVIEW;
    const c = this.cursor;
    const lines: Array<readonly [Vec3, Vec3]> = [];
    if (this.id === 'sketch-rect') {
      const a = this.points[0]!;
      if (c) {
        const z = a.z;
        const p = [
          { x: a.x, y: a.y, z },
          { x: c.x, y: a.y, z },
          { x: c.x, y: c.y, z },
          { x: a.x, y: c.y, z },
        ];
        p.forEach((q, i) => lines.push([q, p[(i + 1) % 4]!]));
      }
      const w = c ? lengthLabel(a, { x: c.x, y: a.y, z: a.z }, this.env.units) : '';
      const h = c ? lengthLabel(a, { x: a.x, y: c.y, z: a.z }, this.env.units) : '';
      return { boxes: [], lines, markers: this.points, ...(c ? { label: `${w} × ${h}` } : {}) };
    }
    const pts = c ? [...this.points, c] : this.points;
    for (let i = 0; i + 1 < pts.length; i++) lines.push([pts[i]!, pts[i + 1]!]);
    const last =
      pts.length >= 2 ? lengthLabel(pts.at(-2)!, pts.at(-1)!, this.env.units) : undefined;
    return { boxes: [], lines, markers: this.points, ...(last ? { label: last } : {}) };
  }
}
