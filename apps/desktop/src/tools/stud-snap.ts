import { BOX_HEIGHTS } from '@homecad/assemblies';
import { mat4TransformPoint, transformPoint, type Transform } from '@homecad/core';
import type { ResolvedPart } from '@homecad/geometry';

/** A stud (or king or jack stud) as it lies in the wall's frame: x along the wall, z up. */
export interface StudExtent {
  readonly id: string;
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  /** How deep it is across the wall (the cavity), when known. */
  readonly y0?: number;
  readonly y1?: number;
}

export interface BoxSpot {
  /** Along the wall to the middle of the box. */
  readonly offset: number;
  /** Up from the wall's base to the middle of the box. */
  readonly height: number;
  /** The stud it sits beside, when there is one. */
  readonly stud: string | null;
  /** Which side of the box the stud is on, along the wall. */
  readonly studSide: 'left' | 'right' | 'none';
}

const IN = 25.4;
/** Close enough to a standard height (mm) to land on it. */
const HEIGHT_MAGNET = 3 * IN;

/** The height the cursor means: a standard height of a box when it is near one, else to the nearest half inch. */
export function snapHeight(z: number): number {
  let best: number | null = null;
  for (const h of BOX_HEIGHTS)
    if (
      Math.abs(h.mm - z) <= HEIGHT_MAGNET &&
      (best === null || Math.abs(h.mm - z) < Math.abs(best - z))
    )
      best = h.mm;
  return best ?? Math.round(z / (IN / 2)) * (IN / 2);
}

/**
 * Where a box of this width goes when the cursor is at `x`, `z` on a wall: against the side of the nearest stud (a nail-on box is fixed
 * to the stud's side), never over a stud. With no stud near, the box stays where the cursor is.
 */
export function snapBoxToStud(
  studs: readonly StudExtent[],
  at: { readonly x: number; readonly z: number },
  boxWidth: number,
  wallLength: number,
): BoxSpot {
  const height = snapHeight(at.z);
  // only studs that run through the height of the box
  const here = studs.filter((s) => s.z0 <= height && s.z1 >= height);
  const half = boxWidth / 2;
  const blocked = (c: number): boolean =>
    here.some((s) => c + half > s.x0 + 0.5 && c - half < s.x1 - 0.5);
  const candidates: Array<{ c: number; stud: string; side: 'left' | 'right' }> = [];
  for (const s of here) {
    // a box left of a stud has the stud on its right
    candidates.push(
      { c: s.x0 - half, stud: s.id, side: 'right' },
      { c: s.x1 + half, stud: s.id, side: 'left' },
    );
  }
  const ok = candidates
    .filter((k) => k.c - half >= 0 && k.c + half <= wallLength && !blocked(k.c))
    .sort((a, b) => Math.abs(a.c - at.x) - Math.abs(b.c - at.x));
  const best = ok[0];
  if (best) return { offset: best.c, height, stud: best.stud, studSide: best.side };
  return {
    offset: Math.min(Math.max(at.x, half), Math.max(half, wallLength - half)),
    height,
    stud: null,
    studSide: 'none',
  };
}

/**
 * The studs of a wall (field, end, corner and tee studs, and the king and jack studs beside openings) as they lie in the wall's frame,
 * from the parts the engine made. `toLocal` is the inverse of the wall's frame in the world.
 */
export function studExtentsOf(
  parts: Iterable<ResolvedPart>,
  wallId: string,
  toLocal: Transform,
): StudExtent[] {
  const out: StudExtent[] = [];
  const prefix = `${wallId}#`;
  for (const part of parts) {
    if (!part.id.startsWith(prefix)) continue;
    const role = part.id.slice(prefix.length);
    if (!/^studs\//.test(role) && !/^opening:[^/]+\/(king|jack)\//.test(role)) continue;
    const { min, max } = part.localBounds;
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) {
          const w = mat4TransformPoint(part.worldTransform, { x, y, z });
          const l = transformPoint(toLocal, w);
          x0 = Math.min(x0, l.x);
          x1 = Math.max(x1, l.x);
          y0 = Math.min(y0, l.y);
          y1 = Math.max(y1, l.y);
          z0 = Math.min(z0, l.z);
          z1 = Math.max(z1, l.z);
        }
    out.push({ id: part.id, x0, x1, z0, z1, y0, y1 });
  }
  return out;
}

// ───────────────────────────── ceilings ─────────────────────────────

/** A floor joist or truss over a ceiling as it lies in the ceiling's frame: which way it runs, and the strip it covers across that. */
export interface JoistExtent {
  readonly id: string;
  /** The direction it runs: along x or along y. */
  readonly run: 'x' | 'y';
  /** Its width across, and how far along it goes, in the ceiling's frame. */
  readonly across0: number;
  readonly across1: number;
  readonly along0: number;
  readonly along1: number;
}

/**
 * The joists and trusses over a ceiling, in the ceiling's frame (`toLocal` is the inverse of the ceiling's world frame), from the parts the
 * engine made: horizontal members whose underside is at or just above the ceiling plane.
 */
export function joistExtentsOf(parts: Iterable<ResolvedPart>, toLocal: Transform): JoistExtent[] {
  const out: JoistExtent[] = [];
  for (const part of parts) {
    const role = part.id.slice(part.id.indexOf('#') + 1);
    if (!part.id.includes('#') || !/^(joists|truss|trusses|rafters)\//.test(role)) continue;
    const { min, max } = part.localBounds;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    let z0 = Infinity;
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) {
          const l = transformPoint(toLocal, mat4TransformPoint(part.worldTransform, { x, y, z }));
          x0 = Math.min(x0, l.x);
          x1 = Math.max(x1, l.x);
          y0 = Math.min(y0, l.y);
          y1 = Math.max(y1, l.y);
          z0 = Math.min(z0, l.z);
        }
    // the underside is at the ceiling plane (a little either side), and it is a long thin member
    if (z0 < -60 || z0 > 500) continue;
    const wx = x1 - x0;
    const wy = y1 - y0;
    const run = wx >= wy ? 'x' : 'y';
    const across = run === 'x' ? wy : wx;
    const along = run === 'x' ? wx : wy;
    if (across > 140 || along < 400) continue;
    out.push(
      run === 'x'
        ? { id: part.id, run, across0: y0, across1: y1, along0: x0, along1: x1 }
        : { id: part.id, run, across0: x0, across1: x1, along0: y0, along1: y1 },
    );
  }
  return out;
}

export interface CeilingSpot {
  readonly x: number;
  readonly y: number;
  /** For a box with a bracket: which side the joist is on. */
  readonly joist: 'none' | '+x' | '-x' | '+y' | '-y';
  readonly joistId: string | null;
}

const overlaps = (j: JoistExtent, x: number, y: number, rx: number, ry: number): boolean => {
  const across = j.run === 'x' ? y : x;
  const along = j.run === 'x' ? x : y;
  const rAcross = j.run === 'x' ? ry : rx;
  const rAlong = j.run === 'x' ? rx : ry;
  return (
    across + rAcross > j.across0 + 0.5 &&
    across - rAcross < j.across1 - 0.5 &&
    along + rAlong > j.along0 &&
    along - rAlong < j.along1
  );
};

/**
 * Where a ceiling box goes when the cursor is at (x, y): against the side of the nearest joist (a nail-on box is fixed to the joist's
 * side), never over one. With no joist near, the box stays where the cursor is.
 */
export function snapBoxBesideJoist(
  joists: readonly JoistExtent[],
  at: { readonly x: number; readonly y: number },
  width: number,
): CeilingSpot {
  const half = width / 2;
  const cands: Array<{ x: number; y: number; joist: CeilingSpot['joist']; id: string }> = [];
  for (const j of joists) {
    const along = j.run === 'x' ? at.x : at.y;
    const a = Math.min(Math.max(along, j.along0 + half), j.along1 - half);
    if (j.run === 'x') {
      cands.push(
        { x: a, y: j.across0 - half, joist: '+y', id: j.id },
        { x: a, y: j.across1 + half, joist: '-y', id: j.id },
      );
    } else {
      cands.push(
        { x: j.across0 - half, y: a, joist: '+x', id: j.id },
        { x: j.across1 + half, y: a, joist: '-x', id: j.id },
      );
    }
  }
  const ok = cands
    .filter((c) => !joists.some((j) => overlaps(j, c.x, c.y, half, half)))
    .sort((p, q) => Math.hypot(p.x - at.x, p.y - at.y) - Math.hypot(q.x - at.x, q.y - at.y));
  const best = ok[0];
  return best
    ? { x: best.x, y: best.y, joist: best.joist, joistId: best.id }
    : { x: at.x, y: at.y, joist: 'none', joistId: null };
}

/**
 * Where a recessed light goes: where the cursor is, unless it would sit on a joist, and then in the bay beside it (the nearest bay with
 * room). A recessed light has no box and needs only the drywall under it.
 */
export function snapRecessedOffJoists(
  joists: readonly JoistExtent[],
  at: { readonly x: number; readonly y: number },
  diameter: number,
): CeilingSpot {
  const r = diameter / 2 + 6;
  const here = joists.filter((j) => overlaps(j, at.x, at.y, r, r));
  if (here.length === 0) return { x: at.x, y: at.y, joist: 'none', joistId: null };
  const cands: Array<{ x: number; y: number }> = [];
  for (const j of here) {
    if (j.run === 'x') cands.push({ x: at.x, y: j.across0 - r }, { x: at.x, y: j.across1 + r });
    else cands.push({ x: j.across0 - r, y: at.y }, { x: j.across1 + r, y: at.y });
  }
  const ok = cands
    .filter((c) => !joists.some((j) => overlaps(j, c.x, c.y, r, r)))
    .sort((p, q) => Math.hypot(p.x - at.x, p.y - at.y) - Math.hypot(q.x - at.x, q.y - at.y));
  const best = ok[0];
  return best
    ? { x: best.x, y: best.y, joist: 'none', joistId: null }
    : { x: at.x, y: at.y, joist: 'none', joistId: null };
}

/**
 * A grid of recessed lights for a ceiling's outline: `spacing` apart, centred on the room so the margins are even, and every light at
 * least `margin` from the walls (the usual rule of thumb is half the spacing, or 2 ft). The outline is in the ceiling's frame. Rows run
 * along x and y.
 */
export function recessedGrid(
  outline: ReadonlyArray<{ readonly x: number; readonly y: number }>,
  spacing: number,
  margin: number,
): Array<{ x: number; y: number }> {
  if (outline.length < 3 || !(spacing > 0)) return [];
  const xs = outline.map((p) => p.x);
  const ys = outline.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const rows = (lo: number, hi: number): number[] => {
    const span = hi - lo - 2 * margin;
    if (span < 0) return [(lo + hi) / 2];
    const n = Math.floor(span / spacing) + 1;
    const used = (n - 1) * spacing;
    return Array.from({ length: n }, (_, i) => lo + (hi - lo - used) / 2 + i * spacing);
  };
  const inside = (x: number, y: number): boolean => {
    let c = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const a = outline[i]!;
      const b = outline[j]!;
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  // far enough from every wall
  const farEnough = (x: number, y: number): boolean => {
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i]!;
      const b = outline[(i + 1) % outline.length]!;
      const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / l2));
      if (Math.hypot(x - (a.x + t * (b.x - a.x)), y - (a.y + t * (b.y - a.y))) < margin - 1)
        return false;
    }
    return true;
  };
  const out: Array<{ x: number; y: number }> = [];
  for (const y of rows(y0, y1))
    for (const x of rows(x0, x1)) if (inside(x, y) && farEnough(x, y)) out.push({ x, y });
  // a ceiling too small for the margin still gets one light in the middle
  const mid = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  if (out.length === 0 && inside(mid.x, mid.y)) out.push(mid);
  return out;
}

/**
 * The placement of a sloped ceiling: flat at `z` it faces down; sloped, it rises `rise` inches in 12 toward `directionDeg` (0 is +x, counter-
 * clockwise). Its lights and the drywall are in its own frame, so they tilt with it. The ceiling's origin stays where it is.
 */
export function slopedPlacement(
  position: { x: number; y: number; z: number },
  rise: number,
  directionDeg: number,
): Transform {
  const tilt = -Math.atan(rise / 12);
  const yaw = (directionDeg * Math.PI) / 180;
  // first tilt about the ceiling's own y (so x rises), then turn the whole thing to the direction
  const qy = { x: 0, y: Math.sin(tilt / 2), z: 0, w: Math.cos(tilt / 2) };
  const qz = { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) };
  const rotation = {
    x: qz.w * qy.x + qz.x * qy.w + qz.y * qy.z - qz.z * qy.y,
    y: qz.w * qy.y - qz.x * qy.z + qz.y * qy.w + qz.z * qy.x,
    z: qz.w * qy.z + qz.x * qy.y - qz.y * qy.x + qz.z * qy.w,
    w: qz.w * qy.w - qz.x * qy.x - qz.y * qy.y - qz.z * qy.z,
  };
  return { position, rotation };
}

/** The slope of a placement, as rise in 12 and the direction it rises (degrees), or `null` for a level one. */
export function slopeOf(rotation: { x: number; y: number; z: number; w: number }): {
  rise: number;
  direction: number;
} | null {
  // where the ceiling's own x axis points
  const { x, y, z, w } = rotation;
  const ax = 1 - 2 * (y * y + z * z);
  const ay = 2 * (x * y + z * w);
  const az = 2 * (x * z - y * w);
  const flat = Math.hypot(ax, ay);
  if (Math.abs(az) < 1e-6 || flat < 1e-9) return null;
  return { rise: (az / flat) * 12, direction: (Math.atan2(ay, ax) * 180) / Math.PI };
}

// ───────────────────────────── bays ─────────────────────────────

/** The space between two framing members that a batt, a block or a board snaps into, in the host's frame. */
export interface Bay {
  /** Along the host (a wall's x; across the joists for a floor or ceiling). */
  readonly a0: number;
  readonly a1: number;
  /** Up the wall (z), or along the joists. */
  readonly b0: number;
  readonly b1: number;
  /** The depth of the cavity: across a wall (y), or up a joist (z). */
  readonly d0: number;
  readonly d1: number;
  /** The two members either side. */
  readonly between: readonly [string, string];
}

/** Widest gap that still counts as a bay (a 24 inch on-centre bay is 22.5 inches clear). */
const MAX_BAY = 24 * IN;
const MIN_BAY = 1 * IN;

/**
 * The stud bay under the cursor on a wall: the clear space between the stud on its left and the stud on its right, as tall as the shorter of
 * the two studs. On a stud, the bay it is nearest. `null` when there is none (an opening, or no studs).
 */
export function wallBayAt(
  studs: readonly StudExtent[],
  at: { readonly x: number; readonly z: number },
): Bay | null {
  const here = studs.filter((s) => s.z0 <= at.z && s.z1 >= at.z).sort((a, b) => a.x0 - b.x0);
  let left: StudExtent | undefined;
  let right: StudExtent | undefined;
  for (const s of here) {
    if (s.x1 <= at.x + 0.01) left = s;
    else if (s.x0 >= at.x - 0.01 && !right) right = s;
  }
  // on a stud: take the nearer bay
  const on = here.find((s) => s.x0 < at.x && s.x1 > at.x);
  if (on) {
    const i = here.indexOf(on);
    const pickRight = at.x - on.x0 > on.x1 - at.x;
    left = pickRight ? on : here[i - 1];
    right = pickRight ? here[i + 1] : on;
  }
  if (!left || !right) return null;
  // studs stacked at the same place (a corner) leave no space
  const a0 = left.x1;
  const a1 = right.x0;
  if (a1 - a0 < MIN_BAY || a1 - a0 > MAX_BAY) return null;
  const b0 = Math.max(left.z0, right.z0);
  const b1 = Math.min(left.z1, right.z1);
  if (b1 - b0 < MIN_BAY) return null;
  const d0 = Math.max(left.y0 ?? -44.45, right.y0 ?? -44.45);
  const d1 = Math.min(left.y1 ?? 44.45, right.y1 ?? 44.45);
  return { a0, a1, b0, b1, d0, d1, between: [left.id, right.id] };
}

/** A joist, rafter or truss chord with its depth, in its host's frame. */
export interface JoistBox extends JoistExtent {
  readonly z0: number;
  readonly z1: number;
}

/** The joists of a floor, ceiling or roof as they lie in the host's frame (`toLocal` is the inverse of the host's world frame). */
export function joistBoxesOf(
  parts: Iterable<ResolvedPart>,
  assemblyId: string,
  toLocal: Transform,
): JoistBox[] {
  const out: JoistBox[] = [];
  const prefix = `${assemblyId}#`;
  for (const part of parts) {
    if (!part.id.startsWith(prefix)) continue;
    if (!/^(joists|rafters|trusses|truss)\//.test(part.id.slice(prefix.length))) continue;
    const { min, max } = part.localBounds;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) {
          const l = transformPoint(toLocal, mat4TransformPoint(part.worldTransform, { x, y, z }));
          x0 = Math.min(x0, l.x);
          x1 = Math.max(x1, l.x);
          y0 = Math.min(y0, l.y);
          y1 = Math.max(y1, l.y);
          z0 = Math.min(z0, l.z);
          z1 = Math.max(z1, l.z);
        }
    const wx = x1 - x0;
    const wy = y1 - y0;
    const run = wx >= wy ? 'x' : 'y';
    const across = run === 'x' ? wy : wx;
    const along = run === 'x' ? wx : wy;
    if (across > 160 || along < 400) continue;
    out.push(
      run === 'x'
        ? { id: part.id, run, across0: y0, across1: y1, along0: x0, along1: x1, z0, z1 }
        : { id: part.id, run, across0: x0, across1: x1, along0: y0, along1: y1, z0, z1 },
    );
  }
  return out;
}

/** A joist bay: `run` is the way the joists go, `across` is the clear width between them and `along` is how far it goes. */
export interface JoistBay {
  readonly run: 'x' | 'y';
  readonly across0: number;
  readonly across1: number;
  readonly along0: number;
  readonly along1: number;
  /** The depth of the joists: the bottom and top of the cavity. */
  readonly z0: number;
  readonly z1: number;
  readonly between: readonly [string, string];
}

/** The bay between two joists under the cursor (`x`, `y` in the host's frame); `null` when there is none. */
export function joistBayAt(
  joists: readonly JoistBox[],
  at: { readonly x: number; readonly y: number },
): JoistBay | null {
  // the direction is the one whose joists are nearest the cursor
  let best: JoistBay | null = null;
  let bestScore = Infinity;
  for (const run of ['x', 'y'] as const) {
    const mine = joists.filter((j) => j.run === run).sort((a, b) => a.across0 - b.across0);
    const across = run === 'x' ? at.y : at.x;
    const along = run === 'x' ? at.x : at.y;
    let left: JoistBox | undefined;
    let right: JoistBox | undefined;
    for (const j of mine) {
      if (along < j.along0 - 1 || along > j.along1 + 1) continue;
      if (j.across1 <= across + 0.01) left = j;
      else if (j.across0 >= across - 0.01 && !right) right = j;
    }
    if (!left || !right) continue;
    const w = right.across0 - left.across1;
    if (w < MIN_BAY || w > MAX_BAY) continue;
    const score = Math.min(across - left.across1, right.across0 - across);
    if (score >= bestScore) continue;
    bestScore = score;
    best = {
      run,
      across0: left.across1,
      across1: right.across0,
      along0: Math.max(left.along0, right.along0),
      along1: Math.min(left.along1, right.along1),
      z0: Math.max(left.z0, right.z0),
      z1: Math.min(left.z1, right.z1),
      between: [left.id, right.id],
    };
  }
  return best;
}
