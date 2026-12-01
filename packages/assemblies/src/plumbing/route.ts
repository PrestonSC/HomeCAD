import type { Vec3 } from '@homecad/core';
import { DRAIN_SLOPE, type UtilitySystem } from './fixtures';

export interface RouteBox {
  readonly min: Vec3;
  readonly max: Vec3;
}

export interface RouteOptions {
  readonly system: UtilitySystem;
  /** Where it ends in plan; `z` is optional: a drain ends wherever its fall brings it, a supply at the height it started. */
  readonly to: { readonly x: number; readonly y: number; readonly z?: number };
  /** Things the pipe must not pass through (fixtures, equipment). */
  readonly obstacles?: readonly RouteBox[];
  /** How far a drain from a floor connection drops before it turns, mm (the joist bay). */
  readonly floorDrop?: number;
  /** Fall per mm of run for a drain. */
  readonly slope?: number;
  /** What a stretch of the route costs beyond its length (the holes it would bore through framing, say), in mm of pipe. */
  readonly penalty?: (a: Vec3, b: Vec3) => number;
  /** Walls in plan (their centre lines): a route may cross them (a hole through the studs) but each crossing costs, so the route prefers the way with the fewest. */
  readonly walls?: ReadonlyArray<{
    readonly a: { x: number; y: number };
    readonly b: { x: number; y: number };
  }>;
  /** The route carries on from a waypoint of an earlier stretch: no drop into the joist bay, no change of travelling height. */
  readonly continuing?: boolean;
  /** Clearance round the pipe, mm. */
  readonly clearance?: number;
}

export interface Route {
  readonly points: Vec3[];
  /** Whether the end could be reached without a drain running uphill. */
  readonly reachable: boolean;
  /** How many walls the route goes through (each is a hole to bore). */
  readonly crossings: number;
}

type P2 = { x: number; y: number };

/** A segment against a box grown by `pad` (slab test). */
export function segmentHitsBox(a: Vec3, b: Vec3, box: RouteBox, pad: number): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const k of ['x', 'y', 'z'] as const) {
    const d = b[k] - a[k];
    const lo = box.min[k] - pad;
    const hi = box.max[k] + pad;
    if (Math.abs(d) < 1e-9) {
      if (a[k] < lo || a[k] > hi) return false;
    } else {
      let ta = (lo - a[k]) / d;
      let tb = (hi - a[k]) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }
  }
  return true;
}

const same = (a: P2, b: P2): boolean => Math.hypot(a.x - b.x, a.y - b.y) < 1;

/** The ways to get across in plan: straight, an L either way, or a Z through the middle either way. */
function plans(a: P2, b: P2): P2[][] {
  const out: P2[][] = [];
  if (Math.abs(a.x - b.x) < 1 || Math.abs(a.y - b.y) < 1) return [[a, b]];
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  out.push([a, { x: b.x, y: a.y }, b]);
  out.push([a, { x: a.x, y: b.y }, b]);
  out.push([a, { x: mx, y: a.y }, { x: mx, y: b.y }, b]);
  out.push([a, { x: a.x, y: my }, { x: b.x, y: my }, b]);
  return out.map((p) => p.filter((q, i) => i === 0 || !same(q, p[i - 1]!)));
}

const lengthOf = (p: readonly P2[]): number =>
  p.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - p[i]!.x, q.y - p[i]!.y), 0);

/** Drops points that lie on the line between their neighbours, and repeats. */
export function tidy(points: readonly Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  for (const p of points) {
    const last = out.at(-1);
    if (last && Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) < 1) continue;
    out.push(p);
    while (out.length >= 3) {
      const [a, b, c] = out.slice(-3) as [Vec3, Vec3, Vec3];
      const u = [b.x - a.x, b.y - a.y, b.z - a.z] as const;
      const v = [c.x - b.x, c.y - b.y, c.z - b.z] as const;
      const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (Math.hypot(...cr) < 1e-6 * Math.hypot(...u) * Math.hypot(...v) + 1e-6) {
        out.splice(out.length - 2, 1);
      } else break;
    }
  }
  return out;
}

/**
 * An automatic route for a pipe from a fixture connection to a point: square turns (no diagonals), the fewest bends that keep clear
 * of the obstacles, and the right fall for a drain (1/4 in a foot). Supplies and vents leave the connection straight up or down to
 * the height they travel at; a drain from the floor drops into the joist bay first and then falls all the way.
 */
/** Whether two plan segments cross (strictly: touching ends does not count). */
export function segmentsCross(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  d: { x: number; y: number },
): boolean {
  const o = (p: typeof a, q: typeof a, r: typeof a): number =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(a, b, c);
  const d2 = o(a, b, d);
  const d3 = o(c, d, a);
  const d4 = o(c, d, b);
  return d1 * d2 < -1e-6 && d3 * d4 < -1e-6;
}

export function routePipe(from: Vec3, opts: RouteOptions): Route {
  const { system, to } = opts;
  const slope = opts.slope ?? DRAIN_SLOPE;
  const pad = (opts.clearance ?? 40) + 30;
  const obstacles = opts.obstacles ?? [];
  const a2 = { x: from.x, y: from.y };
  const b2 = { x: to.x, y: to.y };

  // the height each kind travels at
  let zTravel: number;
  if (opts.continuing) zTravel = from.z;
  else if (system === 'drain') {
    zTravel = from.z <= 50 ? from.z - (opts.floorDrop ?? 150) : from.z;
  } else if (system === 'vent') {
    zTravel = to.z ?? from.z + 600;
  } else zTravel = to.z ?? from.z;

  const build = (plan: readonly P2[]): Vec3[] => {
    const pts: Vec3[] = [{ ...from }];
    const z = zTravel;
    if (Math.abs(z - from.z) > 1) pts.push({ x: from.x, y: from.y, z });
    let s = 0;
    for (let i = 1; i < plan.length; i++) {
      const q = plan[i]!;
      const prev = plan[i - 1]!;
      s += Math.hypot(q.x - prev.x, q.y - prev.y);
      const zq = system === 'drain' ? zTravel - slope * s : z;
      pts.push({ x: q.x, y: q.y, z: zq });
    }
    // the last stretch: a supply or vent goes to the height asked for, a drain drops if it must
    const last = pts.at(-1)!;
    const uphill = system === 'drain' && to.z !== undefined && to.z > last.z + 1;
    if (to.z !== undefined && Math.abs(to.z - last.z) > 1 && !uphill)
      pts.push({ x: last.x, y: last.y, z: to.z });
    return tidy(pts);
  };

  let best: { pts: Vec3[]; score: number; cross: number } | null = null;
  const walls = opts.walls ?? [];
  for (const plan of plans(a2, b2)) {
    const pts = build(plan);
    let cross = 0;
    for (let i = 0; i + 1 < plan.length; i++)
      for (const w of walls) if (segmentsCross(plan[i]!, plan[i + 1]!, w.a, w.b)) cross++;
    let hits = 0;
    for (let i = 0; i + 1 < pts.length; i++)
      for (const box of obstacles) if (segmentHitsBox(pts[i]!, pts[i + 1]!, box, pad)) hits++;
    const bends = Math.max(0, plan.length - 2);
    let extra = 0;
    if (opts.penalty)
      for (let i = 0; i + 1 < pts.length; i++) extra += opts.penalty(pts[i]!, pts[i + 1]!);
    const score = hits * 1e7 + cross * 3000 + extra + lengthOf(plan) + bends * 600;
    if (!best || score < best.score) best = { pts, score, cross };
  }
  const pts = best?.pts ?? [from];
  // a drain whose end is above where its fall brings it cannot get there
  const end = pts.at(-1)!;
  const reachable = !(system === 'drain' && to.z !== undefined && to.z > end.z + 1);
  return { points: pts, reachable, crossings: best?.cross ?? 0 };
}

/** Joins two routes end to end (the second starts where the first stopped). */
export function joinRoutes(a: readonly Vec3[], b: readonly Vec3[]): Vec3[] {
  return tidy([...a, ...b.slice(1)]);
}
