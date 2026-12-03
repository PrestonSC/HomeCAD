import { worldTransformOf } from '@homecad/assemblies';
import { transformPoint, type Assembly, type ProjectDocument } from '@homecad/core';
import { bounds, difference, pointInPolygon, polygonArea, type Polygon } from '@homecad/geometry';

export type RoomKind = 'bedroom' | 'bathroom' | 'kitchen' | 'laundry' | 'living' | 'other';

export interface Room {
  /** Stable enough to key on: the level and the room's first corner. */
  readonly id: string;
  readonly levelId: string | null;
  readonly outline: Polygon;
  /** Square mm. */
  readonly area: number;
  readonly kind: RoomKind;
  /** What decided the kind: a label drawn in the room, or what stands in it. */
  readonly because: string;
  /** The least width (mm) of the room, by its bounding box: good enough to tell a closet from a room. */
  readonly width: number;
}

const WALL_T = 120;
type P = Record<string, unknown>;
const p = (a: Assembly): P => a.params as P;

export function levelOf(doc: ProjectDocument, a: Assembly, hops = 0): string | null {
  if (a.host.kind === 'level') return a.host.levelId;
  if (a.host.kind === 'assembly' && hops < 6) {
    const h = doc.assemblies[a.host.assemblyId];
    return h ? levelOf(doc, h, hops + 1) : null;
  }
  return null;
}

const KEYWORDS: ReadonlyArray<[RegExp, RoomKind]> = [
  [/bed|master|nursery|guest/i, 'bedroom'],
  [/bath|toilet|wc|powder|shower/i, 'bathroom'],
  [/kitchen/i, 'kitchen'],
  [/laundry|utility/i, 'laundry'],
  [/living|family|great|dining|den|office|study/i, 'living'],
];

/** World position of an assembly in plan. */
function worldXY(doc: ProjectDocument, a: Assembly): { x: number; y: number } {
  const w = transformPoint(worldTransformOf(doc, a), { x: 0, y: 0, z: 0 });
  return { x: w.x, y: w.y };
}

/**
 * The rooms the walls enclose, level by level: what is left of the plan when the walls (with a little thickness) are taken away, each
 * closed piece being a room. Doors do not open a room up (a wall's whole length is taken). A room is called a bedroom, bathroom, kitchen
 * or laundry by a text note drawn in it ("Bedroom 2"), or else by what stands in it: a toilet, tub or shower makes a bathroom, a sink and
 * a range a kitchen, a washer a laundry.
 */
export function detectRooms(doc: ProjectDocument): Room[] {
  const byLevel = new Map<string | null, Assembly[]>();
  for (const a of Object.values(doc.assemblies)) {
    if (a.type !== 'wall') continue;
    const k = levelOf(doc, a);
    byLevel.set(k, [...(byLevel.get(k) ?? []), a]);
  }
  const rooms: Room[] = [];
  for (const [levelId, walls] of byLevel) {
    const rects: Polygon[] = walls.map((w) => {
      const t = worldTransformOf(doc, w);
      const len = Number(p(w)['length'] ?? 0);
      const at = (x: number, y: number) => {
        const q = transformPoint(t, { x, y, z: 0 });
        return { x: q.x, y: q.y };
      };
      return {
        outer: [at(0, -WALL_T / 2), at(len, -WALL_T / 2), at(len, WALL_T / 2), at(0, WALL_T / 2)],
      };
    });
    const all = rects.flatMap((r) => r.outer);
    if (all.length === 0) continue;
    const b = bounds(all);
    const big: Polygon = {
      outer: [
        { x: b.x0 - 2000, y: b.y0 - 2000 },
        { x: b.x1 + 2000, y: b.y0 - 2000 },
        { x: b.x1 + 2000, y: b.y1 + 2000 },
        { x: b.x0 - 2000, y: b.y1 + 2000 },
      ],
    };
    const cells = difference([big], rects);
    // the plan outside the building has the others as holes: each hole is a room
    const holes = cells.flatMap((c) => c.holes ?? []);
    // a piece that is not a hole of the outside (walls that do not touch the outside region) is not expected: take only holes
    for (const ring of holes) {
      const outline: Polygon = { outer: ring };
      const area = polygonArea(outline);
      if (area < 1_000_000) continue; // under 1 sq m is a chase or a wall pocket, not a room
      const bb = bounds(ring);
      rooms.push({
        id: `${levelId ?? 'site'}:${Math.round(bb.x0)},${Math.round(bb.y0)}`,
        levelId,
        outline,
        area,
        kind: 'other',
        because: '',
        width: Math.min(bb.x1 - bb.x0, bb.y1 - bb.y0),
      });
    }
  }
  return rooms.map((r) => classify(doc, r));
}

function classify(doc: ProjectDocument, room: Room): Room {
  const inside = (pt: { x: number; y: number }): boolean => pointInPolygon(pt, room.outline);
  // a note drawn in the room
  for (const n of Object.values(doc.annotations ?? {})) {
    if (n.kind !== 'text' || !n.text || !n.position) continue;
    if (n.levelId && n.levelId !== room.levelId) continue;
    if (!inside({ x: n.position.x, y: n.position.y })) continue;
    for (const [re, kind] of KEYWORDS)
      if (re.test(n.text)) return { ...room, kind, because: `labelled “${n.text}”` };
  }
  // what stands in it
  const kinds = new Set<string>();
  for (const a of Object.values(doc.assemblies)) {
    if (a.type !== 'fixture' || levelOf(doc, a) !== room.levelId) continue;
    if (inside(worldXY(doc, a))) kinds.add(String(p(a)['kind']));
  }
  const has = (...k: string[]): boolean => k.some((x) => kinds.has(x));
  if (has('toilet', 'tub', 'shower'))
    return { ...room, kind: 'bathroom', because: 'a toilet, tub or shower is in it' };
  if (has('kitchenSink', 'range', 'dishwasher', 'refrigerator'))
    return { ...room, kind: 'kitchen', because: 'a kitchen sink or range is in it' };
  if (has('washer', 'dryer', 'laundryTub'))
    return { ...room, kind: 'laundry', because: 'a washer or dryer is in it' };
  return room;
}

export const roomKindLabel: Readonly<Record<RoomKind, string>> = {
  bedroom: 'Bedroom',
  bathroom: 'Bathroom',
  kitchen: 'Kitchen',
  laundry: 'Laundry',
  living: 'Living space',
  other: 'Room',
};
