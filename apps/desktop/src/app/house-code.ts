import { worldTransformOf } from '@homecad/assemblies';
import { transformPoint, type Assembly, type ProjectDocument } from '@homecad/core';
import { pointInPolygon } from '@homecad/geometry';
import { detectRooms, levelOf as roomLevelOf, roomKindLabel, type Room } from './rooms';

export interface HouseCodeProblem {
  readonly severity: 'info' | 'warning';
  readonly code: string;
  readonly message: string;
  readonly entityId: string;
}

const IN = 25.4;
type P = Record<string, unknown>;
const params = (a: Assembly): P => a.params as P;

/** The level an assembly stands on: its own, or its host's. */
function levelOf(doc: ProjectDocument, a: Assembly, hops = 0): string | null {
  if (a.host.kind === 'level') return a.host.levelId;
  if (a.host.kind === 'assembly' && hops < 6) {
    const h = doc.assemblies[a.host.assemblyId];
    return h ? levelOf(doc, h, hops + 1) : null;
  }
  return null;
}

/**
 * What a house must have to be lived in, from the code's whole-house rules (the International Residential Code and the National
 * Electrical Code, as they are usually adopted; the local code rules). Not what is wrong with one part (each generator says that) but
 * what the house as a whole lacks: a way out of the right size, smoke alarms on every floor, a fan in a bathroom, receptacles along
 * every wall. Each says which rule and what to do.
 */
export function houseCodeProblems(doc: ProjectDocument): HouseCodeProblem[] {
  const out: HouseCodeProblem[] = [];
  const all = Object.values(doc.assemblies);
  const walls = all.filter((a) => a.type === 'wall');
  if (walls.length === 0) return out;
  const layers = (w: Assembly): Array<{ kind?: string; side?: string }> =>
    (params(w)['layers'] as Array<{ kind?: string; side?: string }> | undefined) ?? [];
  const isExterior = (w: Assembly): boolean =>
    layers(w).some(
      (l) =>
        (l.kind === 'sheathing' && l.side === 'exterior') ||
        l.kind === 'siding' ||
        l.kind === 'wrb',
    );
  const exterior = new Set(walls.filter(isExterior).map((w) => w.id));
  const openings = all.filter((a) => a.type === 'opening' && a.host.kind === 'assembly');
  const hostOf = (o: Assembly): string => (o.host.kind === 'assembly' ? o.host.assemblyId : '');

  // R311.2: at least one exit door, 3 ft wide by 6 ft 8 in tall (a rough opening of about 38 by 82 in)
  const doors = openings.filter((o) => params(o)['kind'] === 'door' && exterior.has(hostOf(o)));
  if (exterior.size > 0 && doors.length > 0) {
    const ok = doors.some(
      (d) =>
        Number(params(d)['roughWidth']) >= 37.5 * IN && Number(params(d)['roughHeight']) >= 81 * IN,
    );
    if (!ok)
      out.push({
        severity: 'warning',
        code: 'EXIT_DOOR_SMALL',
        message:
          'The house needs one exit door at least 3 ft wide and 6 ft 8 in tall (IRC R311.2): make an outside door’s rough opening about 38 × 82 in',
        entityId: doors[0]!.id,
      });
  }

  // R310.2: a window used as an emergency exit has a clear opening of 5.7 sq ft with its sill no higher than 44 in
  for (const w of openings.filter((o) => params(o)['kind'] === 'window')) {
    const width = Number(params(w)['roughWidth']);
    const height = Number(params(w)['roughHeight']);
    const sill = Number(params(w)['sillHeight']);
    if ((width * height) / (IN * IN * 144) >= 5.7 && sill > 44 * IN + 1)
      out.push({
        severity: 'info',
        code: 'EGRESS_SILL_HIGH',
        message: `${w.name}: its sill is ${Math.round(sill / IN)} in up, so it cannot be a bedroom's emergency exit (the sill may be no higher than 44 in, IRC R310.2.2)`,
        entityId: w.id,
      });
  }

  // R314.3: a smoke alarm on every level (and in each bedroom and outside them); here, on every level that has walls
  const alarms = all.filter((a) => a.type === 'ceilingFixture' && params(a)['kind'] === 'smoke');
  const levelsWithAlarm = new Set(alarms.map((a) => levelOf(doc, a)));
  if (alarms.length > 0) {
    const levels = new Set(walls.filter(isExterior).map((w) => levelOf(doc, w)));
    for (const lv of levels)
      if (!levelsWithAlarm.has(lv)) {
        const w = walls.find((x) => levelOf(doc, x) === lv)!;
        const name = lv ? (doc.levels[lv]?.name ?? 'a level') : 'the main level';
        out.push({
          severity: 'warning',
          code: 'SMOKE_ALARM_LEVEL',
          message: `There is no smoke alarm on ${name}: the code wants one on every level, in each bedroom and outside the sleeping areas (IRC R314.3)`,
          entityId: w.id,
        });
      }
  }

  // R301.1 and R602.10.6: wind and earthquake loads need a continuous path from the roof to the foundation: hold-downs or straps at braced
  // wall ends, ties at the roof. Advice for a house of two stories or more with none placed anywhere.
  const stories = new Set(walls.filter(isExterior).map((w) => levelOf(doc, w)));
  const ties = (id: string): boolean => /^hardware\.(holdown|strap|hurricane-tie)/.test(id);
  const hasTies =
    Object.values(doc.parts).some((p) => ties(p.catalogItemId)) ||
    all.some((a) => JSON.stringify(a.params).includes('hardware.holdown'));
  if (stories.size >= 2 && !hasTies)
    out.push({
      severity: 'info',
      code: 'NO_HOLD_DOWNS',
      message:
        'A house of two or more stories has no hold-downs or strap ties: braced walls need them at their ends, and the roof needs ties to the walls (IRC R602.10.6, R802.11); the engineer or the local table says which',
      entityId: walls.find((w) => isExterior(w))!.id,
    });

  const rooms = detectRooms(doc);
  out.push(...roomProblems(doc, rooms));

  // R303.3: a bathroom with a tub or shower needs an exhaust fan (or an opening window)
  const wetFixtures = all.filter(
    (a) => a.type === 'fixture' && ['shower', 'tub'].includes(String(params(a)['kind'])),
  );
  const hasFan =
    all.some(
      (a) =>
        (a.type === 'fixture' && params(a)['kind'] === 'bathFan') ||
        (a.type === 'ceilingFixture' && params(a)['kind'] === 'exhaust'),
    ) || Object.values(doc.parts).some((p) => p.catalogItemId.startsWith('hvac.fan.bath'));
  if (wetFixtures.length > 0 && !hasFan && !rooms.some((r) => r.kind === 'bathroom'))
    out.push({
      severity: 'warning',
      code: 'BATH_NO_FAN',
      message:
        'A tub or shower with no exhaust fan in the house: a bathroom needs a fan that vents outside (50 CFM or more) unless it has a window that opens (IRC R303.3)',
      entityId: wetFixtures[0]!.id,
    });

  // NEC 210.52(A): along a wall no point is more than 6 ft from a receptacle (so one every 12 ft); a wall segment 2 ft or wider counts
  const boxes = all.filter((a) => a.type === 'wallBox' && a.host.kind === 'assembly');
  const recepts = boxes.filter((b) => {
    const devices = (params(b)['devices'] as Array<{ kind?: string }> | undefined) ?? [];
    return (
      params(b)['side'] !== 'exterior' &&
      devices.some((d) => d.kind === 'duplex' || d.kind === 'gfci')
    );
  });
  if (recepts.length > 0) {
    for (const w of walls) {
      if (exterior.size > 0 && params(w)['interior'] === false) continue;
      const len = Number(params(w)['length']);
      if (!(len > 0)) continue;
      const cuts = openings
        .filter((o) => hostOf(o) === w.id && params(o)['kind'] !== 'window')
        .map((o) => ({
          a: Number(params(o)['offset']) - Number(params(o)['roughWidth']) / 2,
          b: Number(params(o)['offset']) + Number(params(o)['roughWidth']) / 2,
        }))
        .sort((p, q) => p.a - q.a);
      const segs: Array<[number, number]> = [];
      let at = 0;
      for (const c of cuts) {
        if (c.a > at) segs.push([at, c.a]);
        at = Math.max(at, c.b);
      }
      if (at < len) segs.push([at, len]);
      const mine = recepts
        .filter((b) => b.host.kind === 'assembly' && b.host.assemblyId === w.id)
        .map((b) => Number(params(b)['offset']));
      const bad = segs.find(([s0, s1]) => {
        if (s1 - s0 < 24 * IN) return false;
        const here = mine.filter((x) => x >= s0 && x <= s1).sort((p, q) => p - q);
        if (here.length === 0) return true;
        const xs = [s0, ...here, s1];
        // the end of a segment needs a receptacle within 6 ft; so does the middle of every gap
        return xs.some(
          (x, i) =>
            i > 0 &&
            (i === 1 || i === xs.length - 1
              ? x - xs[i - 1]! > 72 * IN + 1
              : x - xs[i - 1]! > 144 * IN + 1),
        );
      });
      if (bad && mine.length > 0)
        out.push({
          severity: 'info',
          code: 'RECEPTACLE_SPACING',
          message: `${w.name} has a stretch with no receptacle within 6 ft: along a wall of a living space the code wants one every 12 ft (NEC 210.52)`,
          entityId: w.id,
        });
    }
  }
  return out;
}

const distToRing = (
  ring: ReadonlyArray<{ x: number; y: number }>,
  q: { x: number; y: number },
): number => {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const sx = b.x - a.x;
    const sy = b.y - a.y;
    const t = Math.max(
      0,
      Math.min(1, ((q.x - a.x) * sx + (q.y - a.y) * sy) / (sx * sx + sy * sy || 1)),
    );
    best = Math.min(best, Math.hypot(q.x - (a.x + sx * t), q.y - (a.y + sy * t)));
  }
  return best;
};

/** Where an opening or a box on a wall is, in the plan. */
function onWallXY(doc: ProjectDocument, a: Assembly): { x: number; y: number } | null {
  if (a.host.kind !== 'assembly') return null;
  const wall = doc.assemblies[a.host.assemblyId];
  if (!wall || wall.type !== 'wall') return null;
  const q = transformPoint(worldTransformOf(doc, wall), {
    x: Number(params(a)['offset'] ?? 0),
    y: 0,
    z: 0,
  });
  return { x: q.x, y: q.y };
}

/**
 * What each room needs, by what it is: a bedroom a way out, a smoke alarm and enough floor; a bathroom a fan or window and a
 * ground-fault receptacle; every room a doorway. (IRC R304 room sizes, R310 emergency exits, R314.3 smoke alarms, R303.3 ventilation;
 * NEC 210.8 and 210.52(D) for the receptacle.)
 */
function roomProblems(doc: ProjectDocument, rooms: readonly Room[]): HouseCodeProblem[] {
  const out: HouseCodeProblem[] = [];
  const all = Object.values(doc.assemblies);
  const placed = (a: Assembly, room: Room): boolean => {
    const at = a.host.kind === 'assembly' ? onWallXY(doc, a) : null;
    if (roomLevelOf(doc, a) !== room.levelId) return false;
    const w = at ?? transformPoint(worldTransformOf(doc, a), { x: 0, y: 0, z: 0 });
    return pointInPolygon({ x: w.x, y: w.y }, room.outline);
  };
  const near = (a: Assembly, room: Room): boolean => {
    const at = onWallXY(doc, a);
    return !!at && roomLevelOf(doc, a) === room.levelId && distToRing(room.outline.outer, at) < 250;
  };
  const roomOf = (room: Room): string =>
    `${roomKindLabel[room.kind]} (${Math.round(room.area / 92_903.04)} sq ft)`;
  const anchor = (room: Room): string =>
    all.find((a) => a.type === 'wall' && roomLevelOf(doc, a) === room.levelId)?.id ?? '';
  const IN_ = 25.4;
  for (const room of rooms) {
    const openingsHere = all.filter((a) => a.type === 'opening' && near(a, room));
    const here = (pred: (a: Assembly) => boolean): boolean =>
      all.some((a) => pred(a) && placed(a, room));
    const sqft = room.area / 92_903.04;
    {
      if (!openingsHere.some((o) => params(o)['kind'] !== 'window'))
        out.push({
          severity: 'warning',
          code: 'ROOM_NO_DOOR',
          message: `${roomOf(room)} has no door or doorway: there is no way into it`,
          entityId: anchor(room),
        });
    }
    if (['bedroom', 'living'].includes(room.kind)) {
      if (sqft < 70 || room.width < 7 * 12 * IN_)
        out.push({
          severity: 'warning',
          code: 'ROOM_TOO_SMALL',
          message: `${roomOf(room)} is under the code’s minimum for a habitable room: at least 70 sq ft and 7 ft across (IRC R304)`,
          entityId: anchor(room),
        });
    }
    if (room.kind === 'bedroom') {
      const exits = openingsHere.filter((o) => {
        if (params(o)['kind'] === 'door') return exterior(doc, o);
        const w = Number(params(o)['roughWidth']);
        const h = Number(params(o)['roughHeight']);
        return (
          params(o)['kind'] === 'window' &&
          (w * h) / (IN_ * IN_ * 144) >= 5.7 &&
          Number(params(o)['sillHeight']) <= 44 * IN_ + 1 &&
          h >= 24 * IN_ &&
          w >= 20 * IN_
        );
      });
      if (exits.length === 0)
        out.push({
          severity: 'warning',
          code: 'BEDROOM_NO_EGRESS',
          message: `${roomOf(room)} has no way out but its door: a bedroom needs a window of 5.7 sq ft (24 in high, 20 in wide, sill 44 in or lower) or an outside door (IRC R310)`,
          entityId: anchor(room),
        });
      if (!here((a) => a.type === 'ceilingFixture' && params(a)['kind'] === 'smoke'))
        out.push({
          severity: 'warning',
          code: 'BEDROOM_NO_SMOKE_ALARM',
          message: `${roomOf(room)} has no smoke alarm: put one in each bedroom (IRC R314.3)`,
          entityId: anchor(room),
        });
    }
    if (room.kind === 'bathroom') {
      const fan = here(
        (a) =>
          (a.type === 'ceilingFixture' && params(a)['kind'] === 'exhaust') ||
          (a.type === 'fixture' && params(a)['kind'] === 'bathFan'),
      );
      const window = openingsHere.some((o) => params(o)['kind'] === 'window');
      if (!fan && !window)
        out.push({
          severity: 'warning',
          code: 'BATH_NO_FAN',
          message: `${roomOf(room)} has no exhaust fan and no window: it needs a fan that vents outside (IRC R303.3)`,
          entityId: anchor(room),
        });
      const boxes = all.filter(
        (a) =>
          a.type === 'wallBox' &&
          near(a, room) &&
          ((params(a)['devices'] as Array<{ kind?: string }> | undefined) ?? []).some(
            (d) => d.kind === 'duplex' || d.kind === 'gfci',
          ),
      );
      if (boxes.length === 0)
        out.push({
          severity: 'warning',
          code: 'BATH_NO_RECEPTACLE',
          message: `${roomOf(room)} has no receptacle: a bathroom needs one within 3 ft of each basin, ground-fault protected (NEC 210.52(D), 210.8)`,
          entityId: anchor(room),
        });
    }
  }
  return out;
}

/** An opening in an outside wall. */
function exterior(doc: ProjectDocument, o: Assembly): boolean {
  const w = o.host.kind === 'assembly' ? doc.assemblies[o.host.assemblyId] : undefined;
  const layers =
    (w?.params as { layers?: Array<{ kind?: string; side?: string }> } | undefined)?.layers ?? [];
  return layers.some(
    (l) =>
      (l.kind === 'sheathing' && l.side === 'exterior') || l.kind === 'siding' || l.kind === 'wrb',
  );
}
