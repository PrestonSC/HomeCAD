import {
  add3,
  dot3,
  invertTransform,
  quatYaw,
  scale3,
  sub3,
  transformPoint,
  type Assembly,
  type Command,
  type ProjectDocument,
  type Vec2,
  type Vec3,
} from '@homecad/core';
import { joinWalls, worldTransformOf, type WallLine } from '@homecad/assemblies';
import type { ResolvedPart } from '@homecad/geometry';

export interface Ray3 {
  readonly origin: Vec3;
  readonly direction: Vec3;
}

/**
 * The point on the line through `through` along `dir` that is nearest to the ray: where the pointer is, as far as that line is concerned.
 * This is what makes a move along an axis follow the mouse in 3D (up a wall, along a floor) whatever the working plane is. `null` when the
 * ray runs parallel to the line.
 */
export function nearestOnLine(through: Vec3, dir: Vec3, ray: Ray3): Vec3 | null {
  const d = dir;
  const e = ray.direction;
  const w = sub3(through, ray.origin);
  const a = dot3(d, d);
  const b = dot3(d, e);
  const c = dot3(e, e);
  const dd = dot3(d, w);
  const ee = dot3(e, w);
  const denom = a * c - b * b;
  if (Math.abs(denom) < 1e-9 * a * c) return null;
  const t = (b * ee - c * dd) / denom;
  return add3(through, scale3(d, t));
}

/** Projects a point onto the line through `through` along the unit vector `dir`. */
export const projectOnLine = (through: Vec3, dir: Vec3, p: Vec3): Vec3 =>
  add3(through, scale3(dir, dot3(sub3(p, through), dir)));

/** A world-space step as seen from inside a host's frame (only its direction and turn count: no offset). */
function localDelta(doc: ProjectDocument, host: Assembly, delta: Vec3): Vec3 {
  const inv = invertTransform(worldTransformOf(doc, host));
  const zero = transformPoint(inv, { x: 0, y: 0, z: 0 });
  const moved = transformPoint(inv, delta);
  return sub3(moved, zero);
}

/**
 * What moving an assembly by `delta` (world, mm) is: an opening or a box on a wall slides along the wall and up or down it (its offset and
 * its height are changed: how far it stands out of the wall is the wall's business); anything else changes where it is placed. `null`
 * when there is nothing to do (a move straight out of a wall).
 */
export function moveAssemblyCommand(
  doc: ProjectDocument,
  asm: Assembly,
  delta: Vec3,
): Command | null {
  const host = asm.host.kind === 'assembly' ? doc.assemblies[asm.host.assemblyId] : undefined;
  if (asm.host.kind === 'assembly' && host) {
    const l = localDelta(doc, host, delta);
    const p = asm.params as { offset?: number; sillHeight?: number; height?: number };
    if (asm.type === 'opening') {
      const patch = {
        offset: Math.round(((p.offset ?? 0) + l.x) * 100) / 100,
        sillHeight: Math.max(0, Math.round(((p.sillHeight ?? 0) + l.z) * 100) / 100),
      };
      return { type: 'assembly.updateParams', payload: { id: asm.id, patch } };
    }
    if (asm.type === 'wallBox') {
      const patch = {
        offset: Math.round(((p.offset ?? 0) + l.x) * 100) / 100,
        height: Math.round(((p.height ?? 0) + l.z) * 100) / 100,
        // moved off the stud it was fixed to
        studSide: 'none',
      };
      return { type: 'assembly.updateParams', payload: { id: asm.id, patch } };
    }
    const q = asm.placement;
    return {
      type: 'assembly.place',
      payload: {
        id: asm.id,
        placement: { ...q, position: add3(q.position, l) },
      },
    };
  }
  const q = asm.placement;
  return {
    type: 'assembly.place',
    payload: { id: asm.id, placement: { ...q, position: add3(q.position, delta) } },
  };
}

/** The box round everything an assembly makes (and what is built on it), in world space, for a ghost while it is moved. */
export function assemblyBounds(
  parts: ReadonlyMap<string, ResolvedPart>,
  assemblyId: string,
): { min: Vec3; max: Vec3 } | null {
  let lo: Vec3 | null = null;
  let hi: Vec3 | null = null;
  for (const p of parts.values()) {
    if (p.assemblyId !== assemblyId || !p.drawn) continue;
    lo = lo
      ? {
          x: Math.min(lo.x, p.bbox.min.x),
          y: Math.min(lo.y, p.bbox.min.y),
          z: Math.min(lo.z, p.bbox.min.z),
        }
      : { ...p.bbox.min };
    hi = hi
      ? {
          x: Math.max(hi.x, p.bbox.max.x),
          y: Math.max(hi.y, p.bbox.max.y),
          z: Math.max(hi.z, p.bbox.max.z),
        }
      : { ...p.bbox.max };
  }
  return lo && hi ? { min: lo, max: hi } : null;
}

/** A copy of an assembly moved by `delta`: placed there, or (on a wall) slid to that offset and height. A new id and name. */
export function copyAssemblyCommand(
  doc: ProjectDocument,
  asm: Assembly,
  delta: Vec3,
  id: string,
): Command | null {
  const moved = moveAssemblyCommand(doc, asm, delta);
  if (!moved) return null;
  const copy = { ...asm, id, name: `${asm.name} copy` } as Assembly;
  if (moved.type === 'assembly.place') {
    const pl = (moved.payload as { placement: Assembly['placement'] }).placement;
    return {
      type: 'assembly.create',
      payload: { assembly: { ...copy, placement: pl } },
    } as Command;
  }
  const patch = (moved.payload as { patch: Record<string, unknown> }).patch;
  return {
    type: 'assembly.create',
    payload: { assembly: { ...copy, params: { ...asm.params, ...patch } } },
  } as Command;
}

/**
 * After walls are moved, how they meet changes: walls that touched may no longer, and walls that now touch need corners and studs to nail
 * to. Works out the walls' `ends`, `tees` and `joins` relations again as if the moved walls were already at their new place, and returns
 * the commands for the walls whose answer is different. Only walls on the same level (or all on the site) meet. A corner style chosen
 * before is kept.
 */
export function rejoinWallCommands(
  doc: ProjectDocument,
  moved: ReadonlyArray<{
    readonly asm: Assembly;
    readonly delta: Vec3;
    /** Where the wall is after the change, when it is not just carried by `delta` (a wall stretched at one end). */
    readonly line?: { readonly start: Vec2; readonly end: Vec2 };
  }>,
): Command[] {
  const movedWalls = moved.filter((m) => m.asm.type === 'wall' && m.asm.host.kind !== 'assembly');
  if (movedWalls.length === 0) return [];
  const groupOf = (a: Assembly): string =>
    a.host.kind === 'level' ? `level:${a.host.levelId}` : a.host.kind;
  const groups = new Set(movedWalls.map((m) => groupOf(m.asm)));
  const shift = new Map(movedWalls.map((m) => [m.asm.id, m.delta]));
  const walls = Object.values(doc.assemblies).filter(
    (a) => a.type === 'wall' && groups.has(groupOf(a)),
  );
  const over = new Map(movedWalls.flatMap((m) => (m.line ? [[m.asm.id, m.line] as const] : [])));
  const lineOf = (a: Assembly): WallLine => {
    const o = over.get(a.id);
    if (o) return { id: a.id, start: o.start, end: o.end };
    const d = shift.get(a.id) ?? { x: 0, y: 0, z: 0 };
    const yaw = quatYaw(a.placement.rotation);
    const length = Number((a.params as { length?: number }).length ?? 0);
    const { x, y } = a.placement.position;
    return {
      id: a.id,
      start: { x: x + d.x, y: y + d.y },
      end: { x: x + d.x + Math.cos(yaw) * length, y: y + d.y + Math.sin(yaw) * length },
    };
  };
  const style =
    (walls[0]?.params as { ends?: { start?: { style?: 'three-stud' | 'california' | 'ladder' } } })
      .ends?.start?.style ?? 'three-stud';
  const joins = joinWalls(walls.map(lineOf), { style });
  const commands: Command[] = [];
  for (const [id, j] of joins) {
    const old = doc.assemblies[id]!;
    const op = old.params as { ends?: unknown; tees?: unknown };
    if (
      JSON.stringify(op.ends) !== JSON.stringify(j.ends) ||
      JSON.stringify(op.tees ?? []) !== JSON.stringify(j.tees)
    )
      commands.push({
        type: 'assembly.updateParams',
        payload: { id, patch: { ends: j.ends, tees: j.tees } },
      });
    if (JSON.stringify(old.relations) !== JSON.stringify(j.relations))
      commands.push({
        type: 'assembly.setRelations',
        payload: { id, relations: [...j.relations] },
      });
  }
  return commands;
}
