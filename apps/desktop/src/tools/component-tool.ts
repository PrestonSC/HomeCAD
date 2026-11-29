import type { Vec3 } from '@homecad/core';
import { transformToMat4 } from '@homecad/core';
import { planeFrame, rotationOnPlane } from '@homecad/geometry';
import type { Entry, Expected } from './numeric-entry';
import { onPlane, pointFrom } from './place-tool';
import {
  err,
  NO_PREVIEW,
  type PointerInput,
  type Preview,
  type Tool,
  type ToolEnv,
  type ToolStep,
} from './tool';

/** Place Component: click to put another instance of a saved component on the working plane. */
export class ComponentTool implements Tool {
  readonly id = 'component';
  readonly name = 'Insert component';
  private cursor: Vec3 | null = null;

  constructor(
    private readonly env: ToolEnv,
    private readonly definitionId: string,
  ) {}

  private get def() {
    const g = this.env.doc.groups[this.definitionId];
    return g?.meta?.['component'] === 'definition' ? g : undefined;
  }

  prompt(): string {
    const d = this.def;
    return d ? `${d.name ?? 'Component'}: click where it goes` : 'That component no longer exists';
  }
  expects(): Expected | null {
    return this.def ? 'point' : null;
  }
  anchor(): Vec3 | null {
    return null;
  }
  pointerMove(input: PointerInput): void {
    this.cursor = onPlane(this.env, input.point);
  }

  private insertAt(at: Vec3): ToolStep {
    const def = this.def;
    if (!def) return err('That component no longer exists');
    const rotation = rotationOnPlane(this.env.plane, planeFrame(this.env.plane).x);
    return {
      commands: [
        {
          type: 'component.insert',
          payload: {
            definitionId: def.id,
            instanceId: this.env.ids(),
            partIds: def.memberIds.map(() => this.env.ids()),
            transform: { position: at, rotation },
            phaseCreatedId: this.env.doc.settings.currentPhaseId,
          },
        },
      ],
      label: `Insert ${def.name ?? 'component'}`,
    };
  }

  click(input: PointerInput): ToolStep | undefined {
    return this.insertAt(onPlane(this.env, input.point));
  }
  numeric(entry: Entry, _input?: PointerInput | null): ToolStep | undefined {
    return entry.kind === 'point'
      ? this.insertAt(pointFrom(this.env, entry, null))
      : err("Type a point, like 3',4'");
  }
  confirm(): ToolStep | undefined {
    return undefined;
  }
  cancel(): boolean {
    return true;
  }
  preview(): Preview {
    if (!this.cursor) return NO_PREVIEW;
    const def = this.def;
    if (!def) return NO_PREVIEW;
    const rotation = rotationOnPlane(this.env.plane, planeFrame(this.env.plane).x);
    const m = transformToMat4({ position: this.cursor, rotation });
    return {
      boxes: def.memberIds.flatMap((id) => {
        const r = this.env.parts.get(id);
        if (!r) return [];
        // the master parts hold their place relative to the component's origin
        const local = transformToMat4(this.env.doc.parts[id]!.transform);
        const world = Array.from({ length: 16 }, () => 0);
        for (let c = 0; c < 4; c++)
          for (let rI = 0; rI < 4; rI++)
            for (let k = 0; k < 4; k++) world[c * 4 + rI]! += m[k * 4 + rI]! * local[c * 4 + k]!;
        return [{ matrix: world, min: r.localBounds.min, max: r.localBounds.max }];
      }),
      lines: [],
      markers: [this.cursor],
    };
  }
}
