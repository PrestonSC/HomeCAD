import { quatYaw, type Assembly, type ProjectDocument } from '@homecad/core';

type P = { x: number; y: number };
const TOL = 100; // mm: ends this close are the same corner
/** The framing under the subfloor (a 2x10 joist and its sheathing): the floor's top sits this far above the top plate. */
export const FLOOR_THICKNESS = 253.5;

const isWall = (a: Assembly | undefined): a is Assembly => a?.type === 'wall';

function ends(a: Assembly): [P, P] {
  const yaw = quatYaw(a.placement.rotation);
  const length = Number((a.params as { length?: number }).length ?? 0);
  const { x, y } = a.placement.position;
  return [
    { x, y },
    { x: x + Math.cos(yaw) * length, y: y + Math.sin(yaw) * length },
  ];
}

/** The corners of the walls in order if they close a loop; otherwise null. */
function loop(walls: readonly Assembly[]): P[] | null {
  if (walls.length < 3) return null;
  const segs = walls.map(ends);
  const used = new Set<number>([0]);
  const ring: P[] = [segs[0]![0]];
  let tip = segs[0]![1];
  while (used.size < segs.length) {
    let found = -1;
    let flip = false;
    for (let i = 0; i < segs.length && found < 0; i++) {
      if (used.has(i)) continue;
      const [s, e] = segs[i]!;
      if (Math.hypot(s.x - tip.x, s.y - tip.y) < TOL) found = i;
      else if (Math.hypot(e.x - tip.x, e.y - tip.y) < TOL) {
        found = i;
        flip = true;
      }
    }
    if (found < 0) return null;
    used.add(found);
    ring.push(tip);
    const [s, e] = segs[found]!;
    tip = flip ? s : e;
  }
  return Math.hypot(tip.x - ring[0]!.x, tip.y - ring[0]!.y) < TOL ? ring : null;
}

export interface FloorOnWalls {
  /** Where the floor goes (the origin of its outline), on the walls' own level or the site. */
  readonly position: { x: number; y: number; z: number };
  readonly outline: P[];
  readonly host: Assembly['host'];
  readonly walls: readonly string[];
}

/**
 * A floor to sit on top of these walls: its outline follows them (the corners in order when they close a loop, else the box around them) at the
 * height of the top of the walls. No level is needed. Null when none of the ids is a wall.
 */
export function floorOnWalls(doc: ProjectDocument, ids: readonly string[]): FloorOnWalls | null {
  const walls = ids.map((id) => doc.assemblies[id]).filter(isWall);
  if (walls.length === 0) return null;
  const pts = walls.flatMap(ends);
  const ring = loop(walls);
  const minX = Math.min(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxX = Math.max(...pts.map((p) => p.x));
  const maxY = Math.max(...pts.map((p) => p.y));
  const world: P[] = ring ?? [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
  const top = Math.max(
    ...walls.map(
      (w) => w.placement.position.z + Number((w.params as { height?: number }).height ?? 2466.975),
    ),
  );
  const first = walls[0]!;
  return {
    position: { x: minX, y: minY, z: top + FLOOR_THICKNESS },
    outline: world.map((p) => ({ x: p.x - minX, y: p.y - minY })),
    host: first.host,
    walls: walls.map((w) => w.id),
  };
}
