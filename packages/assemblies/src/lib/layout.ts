import { quatFromBasis, type Transform, type Vec2, type Vec3 } from '@homecad/core';

const EPS = 1e-6;

/**
 * Where members go along a line, "on center" from its start: at `startOffset`, then every `spacing`, and (with `endMember`) one at
 * the very end so the last bay is never longer than the spacing. A 96" line at 16" O.C. gives 0, 16 … 96: 7 members.
 * Positions are measured from the start, in the same unit as the inputs.
 */
export function layoutOnCenter(
  length: number,
  spacing: number,
  opts: { startOffset?: number; endMember?: boolean } = {},
): number[] {
  if (!(spacing > 0)) throw new RangeError('spacing must be positive');
  const start = opts.startOffset ?? 0;
  const out: number[] = [];
  for (let k = 0; start + k * spacing <= length + EPS; k++) out.push(round(start + k * spacing));
  if ((opts.endMember ?? true) && (out.length === 0 || length - out[out.length - 1]! > EPS))
    out.push(round(length));
  return out;
}

/** The grid index a position belongs to (ADR-0004: role keys use this, so lengthening a run keeps existing keys). */
export const gridIndex = (offset: number, spacing: number): number =>
  Math.floor(offset / spacing + EPS);

const round = (n: number): number => Math.round(n * 1e6) / 1e6;

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const len = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
const scale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });

/**
 * A linear part laid from `a` to `b`: the part's length runs along the line and its wide face is kept level (the profile's
 * width along the horizontal) unless `roll` turns it about its own axis (π/2 puts a joist on edge). A vertical line (a post)
 * takes its wide face along +Y.
 */
export function placeLinear(
  a: Vec3,
  b: Vec3,
  opts: { roll?: number } = {},
): { transform: Transform; length: number } {
  const d = sub(b, a);
  const length = len(d);
  if (length < EPS) throw new RangeError('a linear part needs two different points');
  const x = scale(d, 1 / length);
  let y = cross({ x: 0, y: 0, z: 1 }, x);
  y = len(y) < 1e-9 ? { x: 0, y: 1, z: 0 } : scale(y, 1 / len(y));
  const z = cross(x, y);
  const roll = opts.roll ?? 0;
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  const y2 = add(scale(y, c), scale(z, s));
  const z2 = add(scale(z, c), scale(y, -s));
  return { transform: { position: a, rotation: quatFromBasis(x, y2, z2) }, length };
}

/**
 * A member that stands up from `a` to `b` (a skirting board, a baluster, a picket) with its thickness toward `outward` (a horizontal
 * direction) and its wide face across that, along the wall or the guard: so it faces the same way on every side of a deck, unlike a
 * plain vertical `placeLinear`, which always turns the wide face along +Y.
 */
export function placeUpright(
  a: Vec3,
  b: Vec3,
  outward: { x: number; y: number },
): { transform: Transform; length: number } {
  const d = sub(b, a);
  const length = len(d);
  if (length < EPS) throw new RangeError('a linear part needs two different points');
  const x = scale(d, 1 / length);
  // the outward direction made square to the member
  const o = { x: outward.x, y: outward.y, z: 0 };
  const dot = o.x * x.x + o.y * x.y + o.z * x.z;
  let z = { x: o.x - dot * x.x, y: o.y - dot * x.y, z: o.z - dot * x.z };
  z = len(z) < 1e-9 ? { x: 1, y: 0, z: 0 } : scale(z, 1 / len(z));
  const y = cross(z, x);
  return { transform: { position: a, rotation: quatFromBasis(x, y, z) }, length };
}

/** Lays a board between two ground-plane points at height `z`. */
export const placeLinear2 = (
  a: Vec2,
  b: Vec2,
  z: number,
  opts: { roll?: number } = {},
): { transform: Transform; length: number } =>
  placeLinear({ x: a.x, y: a.y, z }, { x: b.x, y: b.y, z }, opts);
