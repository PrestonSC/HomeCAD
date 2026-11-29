import {
  add3,
  dot3,
  mat4TransformDirection,
  normalize3,
  quatFromAxisAngle,
  quatMultiply,
  quatNormalize,
  quatFromBasis,
  quatRotate,
  scale3,
  sub3,
  transformToMat4,
  type Transform,
  type Vec3,
} from '@homecad/core';
import type { Box3 } from '@homecad/geometry';

export const translate = (t: Transform, delta: Vec3): Transform => ({
  ...t,
  position: add3(t.position, delta),
});

/** Turns a transform about the line through `center` along `axis` by `angle` radians (counter-clockwise looking down the axis). */
export function rotateAbout(t: Transform, center: Vec3, axis: Vec3, angle: number): Transform {
  const q = quatFromAxisAngle(axis, angle);
  return {
    position: add3(center, quatRotate(q, sub3(t.position, center))),
    rotation: quatNormalize(quatMultiply(q, t.rotation)),
  };
}

/** The reflection of a point in the plane through `origin` with unit normal `n`. */
export const reflectPoint = (p: Vec3, origin: Vec3, n: Vec3): Vec3 =>
  sub3(p, scale3(n, 2 * dot3(sub3(p, origin), n)));
const reflectDirection = (d: Vec3, n: Vec3): Vec3 => sub3(d, scale3(n, 2 * dot3(d, n)));

/**
 * The mirror image of a part, as an ordinary placement. A reflection is not a rotation, so the part is also flipped inside
 * its own frame about the middle of its box (along the local axis that most nearly faces the mirror); for anything that is
 * symmetric across that middle (a board, a sheet, a brick) the result is exactly the mirrored part.
 */
export function mirrorTransform(t: Transform, local: Box3, origin: Vec3, normal: Vec3): Transform {
  const n = normalize3(normal);
  const axes: Vec3[] = [
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
  ];
  const world = axes.map((a) => quatRotate(t.rotation, a));
  let flip = 0;
  for (let i = 1; i < 3; i++)
    if (Math.abs(dot3(world[i]!, n)) > Math.abs(dot3(world[flip]!, n))) flip = i;
  const key = (['x', 'y', 'z'] as const)[flip]!;
  const centre = (local.min[key] + local.max[key]) / 2;
  // new local origin = old one reflected in the local middle plane, then moved by the placement, then reflected in the mirror
  const origin2 = add3(t.position, scale3(world[flip]!, 2 * centre));
  const cols = world.map((w, i) => reflectDirection(i === flip ? scale3(w, -1) : w, n));
  return {
    position: reflectPoint(origin2, origin, n),
    rotation: quatFromBasis(cols[0]!, cols[1]!, cols[2]!),
  };
}

/** Positions along a line from `start` to `end` at `spacing`, starting at `start` (a stud every 16" on centre). The end is included only if it falls on a mark. */
export function layoutPoints(start: Vec3, end: Vec3, spacing: number): Vec3[] {
  const d = sub3(end, start);
  const len = Math.hypot(d.x, d.y, d.z);
  if (!(spacing > 0) || len < 1e-9) return [start];
  const u = scale3(d, 1 / len);
  const n = Math.floor(len / spacing + 1e-9);
  return Array.from({ length: n + 1 }, (_, i) => add3(start, scale3(u, i * spacing)));
}

/** The centres of `count` members spread round a circle, the first at `first`. */
export function polarAngles(count: number, totalDegrees = 360): number[] {
  if (count < 2) return [0];
  // a full circle does not repeat its start; a partial arc includes both ends
  const step = Math.abs(totalDegrees) >= 360 ? totalDegrees / count : totalDegrees / (count - 1);
  return Array.from({ length: count }, (_, i) => i * step);
}

export const snapAngle = (degrees: number, step = 15): number => Math.round(degrees / step) * step;

/** The box of a part in world space, from its local box and placement. */
export function worldBox(local: Box3, t: Transform): Box3 {
  const m = transformToMat4(t);
  const pts: Vec3[] = [];
  for (const x of [local.min.x, local.max.x])
    for (const y of [local.min.y, local.max.y])
      for (const z of [local.min.z, local.max.z]) {
        const d = mat4TransformDirection(m, { x, y, z });
        pts.push({ x: d.x + t.position.x, y: d.y + t.position.y, z: d.z + t.position.z });
      }
  return {
    min: {
      x: Math.min(...pts.map((p) => p.x)),
      y: Math.min(...pts.map((p) => p.y)),
      z: Math.min(...pts.map((p) => p.z)),
    },
    max: {
      x: Math.max(...pts.map((p) => p.x)),
      y: Math.max(...pts.map((p) => p.y)),
      z: Math.max(...pts.map((p) => p.z)),
    },
  };
}

export type AlignMode =
  'left' | 'right' | 'front' | 'back' | 'bottom' | 'top' | 'centerX' | 'centerY';

/** How far each box must move so that all of them line up on the chosen side of the group. */
export function alignDeltas(boxes: readonly Box3[], mode: AlignMode): Vec3[] {
  if (boxes.length === 0) return [];
  const lo = (a: 'x' | 'y' | 'z'): number => Math.min(...boxes.map((b) => b.min[a]));
  const hi = (a: 'x' | 'y' | 'z'): number => Math.max(...boxes.map((b) => b.max[a]));
  return boxes.map((b) => {
    switch (mode) {
      case 'left':
        return { x: lo('x') - b.min.x, y: 0, z: 0 };
      case 'right':
        return { x: hi('x') - b.max.x, y: 0, z: 0 };
      case 'front':
        return { x: 0, y: lo('y') - b.min.y, z: 0 };
      case 'back':
        return { x: 0, y: hi('y') - b.max.y, z: 0 };
      case 'bottom':
        return { x: 0, y: 0, z: lo('z') - b.min.z };
      case 'top':
        return { x: 0, y: 0, z: hi('z') - b.max.z };
      case 'centerX':
        return { x: (lo('x') + hi('x')) / 2 - (b.min.x + b.max.x) / 2, y: 0, z: 0 };
      case 'centerY':
        return { x: 0, y: (lo('y') + hi('y')) / 2 - (b.min.y + b.max.y) / 2, z: 0 };
    }
  });
}
