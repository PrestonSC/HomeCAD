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

export type DraftMode = 'draft-line' | 'draft-region' | 'draft-text';

export const DRAFT_NAMES: Readonly<Record<DraftMode, string>> = {
  'draft-line': 'Draw a line',
  'draft-region': 'Draw a hatched region',
  'draft-text': 'Add a note',
};

/** What a new region is filled with until it is changed. */
export const DEFAULT_REGION_HATCH = 'concrete';

/**
 * Drafting on a plan (P9-06): a line (click the points, Enter to finish), a hatched region (click the corners, Enter to close),
 * or a note (click where it goes; the words are typed in the Views panel). The result is an annotation on the level being
 * drawn on, so it shows on every plan of that level, prints, and exports.
 */
export class DraftTool implements Tool {
  readonly name: string;
  private points: Vec3[] = [];
  private cursor: Vec3 | null = null;

  constructor(
    private readonly env: ToolEnv,
    readonly id: DraftMode,
  ) {
    this.name = DRAFT_NAMES[id];
  }

  prompt(): string {
    const n = this.points.length;
    switch (this.id) {
      case 'draft-text':
        return 'Note: click where it goes';
      case 'draft-line':
        return n === 0 ? 'Line: click the start' : 'Line: click the next point, Enter to finish';
      case 'draft-region':
        return n < 3
          ? `Region: click corners (${n} so far, at least 3)`
          : 'Region: click the next corner, Enter to close';
    }
  }

  expects(): Expected | null {
    return this.points.length === 0 || this.id === 'draft-text' ? 'point' : 'length';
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
    if (entry.kind !== 'point') return err("Type a point, like 3',4'");
    const [x = 0, y = 0] = entry.values;
    return this.add({ x, y, z: this.points.at(-1)?.z ?? 0 });
  }

  private add(p: Vec3): ToolStep | undefined {
    if (this.id === 'draft-text') return this.finish([p]);
    const last = this.points.at(-1);
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 1) return undefined; // the same place twice
    this.points.push(p);
    return undefined;
  }

  confirm(): ToolStep | undefined {
    if (this.id === 'draft-line') {
      if (this.points.length < 2) return err('A line needs at least 2 points');
      return this.finish(this.points);
    }
    if (this.id === 'draft-region') {
      if (this.points.length < 3) return err('A region needs at least 3 corners');
      return this.finish(this.points);
    }
    return undefined;
  }

  private finish(pts: readonly Vec3[]): ToolStep {
    const base = {
      id: this.env.ids(),
      phaseCreatedId: this.env.doc.settings.currentPhaseId,
      levelId: this.env.activeLevelId,
      viewId: null,
    };
    let annotation: Annotation;
    if (this.id === 'draft-text')
      annotation = { ...base, kind: 'text', position: pts[0]!, text: 'Note' };
    else if (this.id === 'draft-line')
      annotation = { ...base, kind: 'leader', points: pts.map((p) => ({ ...p })) };
    else
      annotation = {
        ...base,
        kind: 'region',
        polygon: { outer: pts.map((p) => ({ x: p.x, y: p.y })) },
        hatch: DEFAULT_REGION_HATCH,
      };
    return {
      commands: [{ type: 'annotation.create', payload: { annotation } }],
      label: DRAFT_NAMES[this.id],
      done: true,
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
    const pts = this.cursor ? [...this.points, this.cursor] : this.points;
    if (pts.length === 0) return NO_PREVIEW;
    const lines: Array<readonly [Vec3, Vec3]> = [];
    for (let i = 0; i + 1 < pts.length; i++) lines.push([pts[i]!, pts[i + 1]!]);
    if (this.id === 'draft-region' && pts.length >= 3) lines.push([pts.at(-1)!, pts[0]!]);
    const last =
      pts.length >= 2 ? lengthLabel(pts.at(-2)!, pts.at(-1)!, this.env.units) : undefined;
    return { boxes: [], lines, markers: this.points, ...(last ? { label: last } : {}) };
  }
}
