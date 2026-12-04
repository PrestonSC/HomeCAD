import type { Assembly, Command, Part, ProjectDocument, SelectionItem } from '@homecad/core';
import { copyAssemblyCommand } from './move3d';
import type { ToolEnv, ToolStep } from './tool';
import { translate } from './transform-ops';

/**
 * What Ctrl+C took: copies of the parts and assemblies, kept apart from the document so they can be pasted after the originals
 * change or into another project. `centre` is the middle of what was copied (millimetres, in the plane): paste puts that on the pointer.
 */
export interface Clip {
  readonly parts: readonly Part[];
  readonly assemblies: readonly Assembly[];
  readonly centre: { readonly x: number; readonly y: number; readonly z: number };
  /** How many times it has been pasted with no pointer to aim at: each goes a little further along. */
  pastes: number;
}

let held: Clip | null = null;
export const getClip = (): Clip | null => held;
export const setClip = (c: Clip | null): void => {
  held = c;
};

/** How far a paste with no pointer to aim at steps aside from the last one, mm. */
export const PASTE_STEP = 600;

/** The selection as a clip, or `null` when there is nothing to copy. Parts that belong to an assembly travel with it, not alone. */
export function takeClip(env: ToolEnv): Clip | null {
  const doc = env.doc;
  const partIds = new Set<string>();
  const asmIds = new Set<string>();
  const add = (id: string): void => {
    const p = doc.parts[id];
    if (p && !p.ownerAssemblyId) partIds.add(id);
    else if (doc.assemblies[id]) asmIds.add(id);
  };
  for (const i of env.selection) {
    if (i.kind === 'part') add(i.id);
    else if (i.kind === 'assembly') add(i.id);
    else if (i.kind === 'group') for (const id of doc.groups[i.id]?.memberIds ?? []) add(id);
  }
  if (partIds.size === 0 && asmIds.size === 0) return null;
  // the middle of what is drawn: the bounds of the parts and of what the assemblies are made of
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const r of env.parts.values()) {
    if (!r.drawn) continue;
    if (!(partIds.has(r.id) || (r.assemblyId !== undefined && asmIds.has(r.assemblyId)))) continue;
    x0 = Math.min(x0, r.bbox.min.x);
    y0 = Math.min(y0, r.bbox.min.y);
    x1 = Math.max(x1, r.bbox.max.x);
    y1 = Math.max(y1, r.bbox.max.y);
    z0 = Math.min(z0, r.bbox.min.z);
    z1 = Math.max(z1, r.bbox.max.z);
  }
  if (!Number.isFinite(x0)) {
    const at = [
      ...[...partIds].map((id) => doc.parts[id]!.transform.position),
      ...[...asmIds].map((id) => doc.assemblies[id]!.placement.position),
    ];
    x0 = Math.min(...at.map((p) => p.x));
    x1 = Math.max(...at.map((p) => p.x));
    y0 = Math.min(...at.map((p) => p.y));
    y1 = Math.max(...at.map((p) => p.y));
    z0 = Math.min(...at.map((p) => p.z));
    z1 = Math.max(...at.map((p) => p.z));
  }
  return {
    parts: [...partIds].map((id) => structuredClone(doc.parts[id]!)),
    assemblies: [...asmIds].map((id) => structuredClone(doc.assemblies[id]!)),
    centre: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
    pastes: 0,
  };
}

/** Whether something an assembly stands on is there in `doc` (a level, or another assembly). */
const hostExists = (doc: ProjectDocument, a: Assembly): boolean =>
  a.host.kind === 'level'
    ? Boolean(doc.levels[a.host.levelId])
    : a.host.kind === 'assembly'
      ? Boolean(doc.assemblies[a.host.assemblyId])
      : true;

/**
 * The commands that put a clip down with its middle on `at` (or a step aside from where it came from, when there is no pointer).
 * It never changes height: everything is moved sideways only, so what was on a floor, a bench or a wall stays at that height.
 */
export function pasteStep(env: ToolEnv, clip: Clip, at: { x: number; y: number } | null): ToolStep {
  const doc = env.doc;
  let dx: number;
  let dy: number;
  if (at && Math.hypot(at.x - clip.centre.x, at.y - clip.centre.y) > 50) {
    dx = at.x - clip.centre.x;
    dy = at.y - clip.centre.y;
  } else {
    clip.pastes += 1;
    dx = dy = PASTE_STEP * clip.pastes;
  }
  const delta = { x: dx, y: dy, z: 0 };
  const phase = doc.settings.currentPhaseId;
  const commands: Command[] = [];
  const select: SelectionItem[] = [];
  const newId = new Map<string, string>();
  const inClip = new Set(clip.assemblies.map((a) => a.id));
  for (const a of clip.assemblies) newId.set(a.id, env.ids());

  let skipped = 0;
  // what stands on something that is also being pasted goes after it, on the copy
  const ordered = [...clip.assemblies].sort(
    (a, b) => Number(a.host.kind === 'assembly') - Number(b.host.kind === 'assembly'),
  );
  for (const a of ordered) {
    const id = newId.get(a.id)!;
    if (a.host.kind === 'assembly' && inClip.has(a.host.assemblyId)) {
      // its place is in its host's frame, so it keeps it
      commands.push({
        type: 'assembly.create',
        payload: {
          assembly: {
            ...a,
            id,
            name: `${a.name} copy`,
            phaseCreatedId: phase,
            host: { kind: 'assembly', assemblyId: newId.get(a.host.assemblyId)! },
            relations: [],
          },
        },
      } as Command);
      continue;
    }
    if (!hostExists(doc, a)) {
      skipped++;
      continue;
    }
    const c = copyAssemblyCommand(doc, a, delta, id);
    if (!c) {
      skipped++;
      continue;
    }
    const pl = c.payload as { assembly: Assembly };
    commands.push({
      ...c,
      payload: { assembly: { ...pl.assembly, phaseCreatedId: phase, relations: [] } },
    } as Command);
    if (a.host.kind !== 'assembly') select.push({ kind: 'assembly', id });
  }
  for (const p of clip.parts) {
    const { ownerAssemblyId: _o, groupId: _g, ...rest } = p;
    const id = env.ids();
    commands.push({
      type: 'part.create',
      payload: {
        part: { ...rest, id, phaseCreatedId: phase, transform: translate(p.transform, delta) },
      },
    } as Command);
    select.push({ kind: 'part', id });
  }
  if (commands.length === 0)
    return {
      error: 'Nothing here to paste it onto: the level or wall it was on is not in this project',
    };
  const n = clip.parts.length + clip.assemblies.length - skipped;
  return {
    commands,
    select,
    label: `Paste ${n === 1 ? (clip.assemblies[0]?.name ?? 'part') : `${n} things`}`,
    ...(skipped > 0 ? { message: `${skipped} could not be pasted here` } : {}),
  };
}
