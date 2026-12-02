import type { Assembly, ProjectDocument } from '@homecad/core';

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
  if (wetFixtures.length > 0 && !hasFan)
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
