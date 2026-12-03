import type { Assembly, Vec3 } from '@homecad/core';
import { detectRooms } from '../app/rooms';
import type { Entry, Expected } from './numeric-entry';
import { onPlane } from './place-tool';
import { layoutSpots, planSpeakers, type LayoutName } from './mounting';
import {
  err,
  NO_PREVIEW,
  type PointerInput,
  type Preview,
  type Tool,
  type ToolEnv,
  type ToolStep,
} from './tool';

export const SPEAKER_LAYOUTS: Readonly<Record<string, LayoutName>> = {
  'speakers-5.1': '5.1',
  'speakers-7.1': '7.1',
  'speakers-5.1.2': '5.1.2',
  'speakers-7.1.4': '7.1.4',
};

const WALL_HEIGHT = 2438.4;

/**
 * Surround sound layout: click where the listener sits, then click toward the screen (the front wall). The room the listener is in is
 * found from its walls, and a speaker of every channel goes where its ray meets the wall: left, centre, right and the subwoofer on the
 * floor off the front wall, sides and rears on the walls at ear height or above, height speakers in the ceiling, each turned to
 * face the listener. All of it is one undo step.
 */
export class SpeakerLayoutTool implements Tool {
  readonly id: string;
  readonly name: string;
  private listener: Vec3 | null = null;
  private cursor: Vec3 | null = null;

  constructor(
    private readonly env: ToolEnv,
    private readonly layout: LayoutName,
  ) {
    this.id = `speakers-${layout}`;
    this.name = `Speaker layout ${layout}`;
  }

  prompt(): string {
    return this.listener
      ? 'Click toward the screen (the front wall) to say which way the listener faces'
      : `Speaker layout ${this.layout}: click where the listener sits`;
  }
  expects(): Expected | null {
    return 'point';
  }
  anchor(): Vec3 | null {
    return this.listener;
  }
  pointerMove(input: PointerInput): void {
    this.cursor = onPlane(this.env, input.point);
  }

  private plan(front: Vec3) {
    const { env } = this;
    const l = this.listener!;
    const room = detectRooms(env.doc).find(
      (r) =>
        (r.levelId ?? null) === (env.activeLevelId ?? null) &&
        pointInRing(r.outline.outer, l.x, l.y),
    );
    if (!room) return { error: 'The listener is not inside a room closed by walls' } as const;
    const dx = front.x - l.x;
    const dy = front.y - l.y;
    const len = Math.hypot(dx, dy);
    if (len < 300) return { error: 'Click farther away, toward the screen wall' } as const;
    const level = env.activeLevelId ? env.doc.levels[env.activeLevelId] : undefined;
    const floorZ = level?.elevation ?? env.floorZ ?? 0;
    let ceiling = 0;
    for (const a of Object.values(env.doc.assemblies))
      if (a.type === 'wall')
        ceiling = Math.max(ceiling, Number((a.params as { height?: number }).height ?? 0));
    const spots = planSpeakers(
      this.layout,
      l,
      { x: dx / len, y: dy / len },
      room.outline.outer,
      (id) => env.resolver.get(id)?.unit?.size,
      floorZ,
      floorZ + (ceiling || WALL_HEIGHT),
    );
    return { spots, floorZ } as const;
  }

  click(input: PointerInput): ToolStep | undefined {
    const p = onPlane(this.env, input.point);
    if (!this.listener) {
      this.listener = p;
      return undefined;
    }
    return this.finish(p);
  }

  numeric(entry: Entry): ToolStep | undefined {
    if (entry.kind !== 'point') return err("Type a point, like 3',4'");
    const p: Vec3 = { x: entry.values[0] ?? 0, y: entry.values[1] ?? 0, z: 0 };
    if (!this.listener) {
      this.listener = p;
      return undefined;
    }
    return this.finish(p);
  }

  private finish(front: Vec3): ToolStep {
    const r = this.plan(front);
    if ('error' in r) return err(r.error);
    if (r.spots.length === 0) return err('No speaker fits in that room');
    const { env } = this;
    const level = env.activeLevelId ? env.doc.levels[env.activeLevelId] : undefined;
    const commands = r.spots.map((s) => {
      const item = env.resolver.get(s.item);
      const assembly = {
        id: env.ids(),
        type: 'furnishing',
        name: item?.name ?? s.item,
        typeVersion: 1,
        phaseCreatedId: env.doc.settings.currentPhaseId,
        host: level ? { kind: 'level', levelId: level.id } : { kind: 'site' },
        placement: {
          position: { x: s.position.x, y: s.position.y, z: s.position.z - (level?.elevation ?? 0) },
          rotation: s.rotation,
        },
        params: { item: s.item },
        relations: [],
        overrides: {},
      } as unknown as Assembly;
      return { type: 'assembly.create', payload: { assembly } } as const;
    });
    this.listener = null;
    return {
      commands,
      label: `Speaker layout ${this.layout}`,
      select: commands.map((c) => ({ kind: 'assembly' as const, id: c.payload.assembly.id })),
      message: `${commands.length} speakers placed for ${this.layout}`,
    };
  }

  confirm(): ToolStep | undefined {
    return undefined;
  }
  cancel(): boolean {
    if (this.listener) {
      this.listener = null;
      return false;
    }
    return true;
  }

  preview(): Preview {
    if (!this.listener) return this.cursor ? { ...NO_PREVIEW, markers: [this.cursor] } : NO_PREVIEW;
    if (!this.cursor) return { ...NO_PREVIEW, markers: [this.listener] };
    const r = this.plan(this.cursor);
    if ('error' in r) return { ...NO_PREVIEW, markers: [this.listener], label: r.error };
    const lines: Array<readonly [Vec3, Vec3]> = [[this.listener, this.cursor]];
    for (const s of r.spots)
      lines.push([this.listener, { x: s.position.x, y: s.position.y, z: this.listener.z }]);
    return {
      boxes: [],
      lines,
      markers: [this.listener, ...r.spots.map((s) => s.position)],
      label: `${r.spots.length} speakers · ${layoutSpots(this.layout)
        .map((s) => s.role)
        .join(', ')}`,
    };
  }
}

function pointInRing(ring: ReadonlyArray<{ x: number; y: number }>, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
