import {
  add3,
  cross3,
  dot3,
  length3,
  mat4Invert,
  mat4TransformDirection,
  mat4TransformPoint,
  normalize3,
  quatFromBasis,
  scale3,
  sub3,
  type Mat4,
  type Quat,
  type Vec3,
} from '@homecad/core';
import type { Box3, ResolvedPart } from './resolved-part';

export interface Ray {
  readonly origin: Vec3;
  /** Unit length. */
  readonly direction: Vec3;
}

export interface PlaneHit {
  /** Distance along the ray. */
  readonly t: number;
  readonly point: Vec3;
}

/** Where a ray meets a plane, or `null` if it is parallel to it or the plane is behind the ray. */
export function rayPlane(ray: Ray, origin: Vec3, normal: Vec3): PlaneHit | null {
  const denom = dot3(normal, ray.direction);
  if (Math.abs(denom) < 1e-9) return null;
  const t = dot3(normal, sub3(origin, ray.origin)) / denom;
  if (t < 0) return null;
  return { t, point: add3(ray.origin, scale3(ray.direction, t)) };
}

export type BoxFace = 'top' | 'bottom' | 'left' | 'right' | 'start' | 'end';
const FACE_NORMALS: Readonly<Record<BoxFace, Vec3>> = {
  top: { x: 0, y: 0, z: 1 },
  bottom: { x: 0, y: 0, z: -1 },
  right: { x: 0, y: 1, z: 0 },
  left: { x: 0, y: -1, z: 0 },
  end: { x: 1, y: 0, z: 0 },
  start: { x: -1, y: 0, z: 0 },
};
export const faceNormal = (face: BoxFace): Vec3 => FACE_NORMALS[face];

export interface BoxHit extends PlaneHit {
  readonly face: BoxFace;
  /** Outward normal of the face, in world space. */
  readonly normal: Vec3;
}

/**
 * Where a ray enters a box that sits in a part's local frame (`matrix` takes local to world). The slab method in local space,
 * so rotated boxes work. Returns the nearest entry, with the face it went through.
 */
export function rayBox(ray: Ray, box: Box3, matrix: Mat4): BoxHit | null {
  const inv = mat4Invert(matrix);
  if (!inv) return null;
  const o = mat4TransformPoint(inv, ray.origin);
  const d = mat4TransformDirection(inv, ray.direction);
  let tMin = -Infinity;
  let tMax = Infinity;
  let face: BoxFace | null = null;
  const axes: Array<['x' | 'y' | 'z', BoxFace, BoxFace]> = [
    ['x', 'start', 'end'],
    ['y', 'left', 'right'],
    ['z', 'bottom', 'top'],
  ];
  for (const [a, lowFace, highFace] of axes) {
    const lo = box.min[a];
    const hi = box.max[a];
    if (Math.abs(d[a]) < 1e-12) {
      if (o[a] < lo || o[a] > hi) return null;
      continue;
    }
    let t0 = (lo - o[a]) / d[a];
    let t1 = (hi - o[a]) / d[a];
    let f0 = lowFace;
    if (t0 > t1) {
      [t0, t1] = [t1, t0];
      f0 = highFace;
    }
    if (t0 > tMin) {
      tMin = t0;
      face = f0;
    }
    tMax = Math.min(tMax, t1);
    if (tMin > tMax) return null;
  }
  if (tMax < 0 || face === null) return null;
  // the ray's length scale in local space equals world scale for rigid transforms, so tMin is a world distance too
  const t = Math.max(tMin, 0);
  const normal = normalize3(mat4TransformDirection(matrix, FACE_NORMALS[face]));
  return { t, point: add3(ray.origin, scale3(ray.direction, t)), face, normal };
}

/** The nearest hit among parts' boxes: what a click lands on (and where, and on which face). */
export function rayParts(
  ray: Ray,
  parts: Iterable<ResolvedPart>,
): (BoxHit & { part: ResolvedPart }) | null {
  let best: (BoxHit & { part: ResolvedPart }) | null = null;
  for (const part of parts) {
    const h = rayBox(ray, part.localBounds, part.worldTransform);
    if (h && (!best || h.t < best.t)) best = { ...h, part };
  }
  return best;
}

// ───────────────────────────── working plane ─────────────────────────────

/** The plane tools draw on: a point, the normal, and which way "x" runs on it. */
export interface WorkingPlane {
  readonly origin: Vec3;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
}

export const levelPlane = (elevation: number): WorkingPlane => ({
  origin: { x: 0, y: 0, z: elevation },
  normal: { x: 0, y: 0, z: 1 },
  xAxis: { x: 1, y: 0, z: 0 },
});

export interface PlaneFrame {
  readonly x: Vec3;
  readonly y: Vec3;
  readonly z: Vec3;
}

/** Right-handed orthonormal frame of the plane: x along `xAxis` (made perpendicular to the normal), z the normal. */
export function planeFrame(p: WorkingPlane): PlaneFrame {
  const z = normalize3(p.normal);
  let x = sub3(p.xAxis, scale3(z, dot3(p.xAxis, z)));
  if (length3(x) < 1e-9) x = Math.abs(z.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  x = normalize3(sub3(x, scale3(z, dot3(x, z))));
  return { x, y: cross3(z, x), z };
}

/** Plane coordinates (u along x, v along y, w off the plane) of a world point. */
export function toPlane(p: WorkingPlane, point: Vec3): Vec3 {
  const f = planeFrame(p);
  const d = sub3(point, p.origin);
  return { x: dot3(d, f.x), y: dot3(d, f.y), z: dot3(d, f.z) };
}

export function fromPlane(p: WorkingPlane, u: number, v: number, w = 0): Vec3 {
  const f = planeFrame(p);
  return add3(p.origin, add3(add3(scale3(f.x, u), scale3(f.y, v)), scale3(f.z, w)));
}

/** The rotation that turns a part's own axes into a frame whose x runs along `direction` (projected onto the plane) and z is the plane's normal. */
export function rotationOnPlane(p: WorkingPlane, direction: Vec3): Quat {
  const f = planeFrame(p);
  let x = sub3(direction, scale3(f.z, dot3(direction, f.z)));
  x = length3(x) < 1e-9 ? f.x : normalize3(x);
  return quatFromBasis(x, cross3(f.z, x), f.z);
}

/** The plane of one face of a part: tools can then draw on a deck surface, a wall, a sheet. */
export function planeFromFace(part: ResolvedPart, face: BoxFace): WorkingPlane {
  const b = part.localBounds;
  const n = FACE_NORMALS[face];
  const centre = {
    x: n.x > 0 ? b.max.x : n.x < 0 ? b.min.x : (b.min.x + b.max.x) / 2,
    y: n.y > 0 ? b.max.y : n.y < 0 ? b.min.y : (b.min.y + b.max.y) / 2,
    z: n.z > 0 ? b.max.z : n.z < 0 ? b.min.z : (b.min.z + b.max.z) / 2,
  };
  const m = part.worldTransform;
  const alongX = Math.abs(n.x) > 0.5 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  return {
    origin: mat4TransformPoint(m, centre),
    normal: normalize3(mat4TransformDirection(m, n)),
    xAxis: normalize3(mat4TransformDirection(m, alongX)),
  };
}
