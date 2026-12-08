import { add3, cross3, dot3, normalize3, scale3, sub3, type Vec3 } from '@homecad/core';

/**
 * The 3D camera as plain data and pure functions (no three.js, no DOM), so orbit, pan and zoom-to-cursor are unit- and
 * property-tested. World units are millimetres, Z is up (ADR-0003).
 *
 * The camera orbits a `target`. `yaw` is the compass angle about +Z (0 looks north from the south side, i.e. the Front view;
 * +90° puts the camera on the +X side), `pitch` is the elevation (+90° looks straight down). In orthographic mode `distance`
 * only sets the zoom, so switching projections never changes how big things look at the target.
 */
export type Projection = 'perspective' | 'orthographic';

export interface ViewState {
  readonly target: Vec3;
  /** Radians about +Z. */
  readonly yaw: number;
  /** Radians, −π/2 (from below) … +π/2 (from above). */
  readonly pitch: number;
  /** Camera-to-target distance in mm. */
  readonly distance: number;
  readonly projection: Projection;
  /** Vertical field of view in degrees (perspective); also defines the orthographic zoom scale. */
  readonly fovDeg: number;
}

export const DEFAULT_FOV_DEG = 40;
/** Closest the camera may come to what it looks at, mm: close enough to see a screw head or the grain of a board. */
export const MIN_DISTANCE = 0.05;
/** The same limit for a flat view (Plan, top): zooming in goes on until the grid is in ten-thousandths of an inch, where its ladder ends. */
export const ORTHO_MIN_DISTANCE = MIN_DISTANCE;
export const MAX_DISTANCE = 20_000_000;
/** Closest the camera may come, by the kind of view. */
export const minDistanceOf = (projection: Projection): number =>
  projection === 'orthographic' ? ORTHO_MIN_DISTANCE : MIN_DISTANCE;
const DEG = Math.PI / 180;
const HALF_PI = Math.PI / 2;

export type StandardView = 'top' | 'front' | 'right' | 'back' | 'left' | 'bottom' | 'iso';

/** Camera orientation for each named view. The camera sits on the named side of the model, looking at it. */
export const STANDARD_VIEWS: Readonly<
  Record<
    StandardView,
    { readonly yaw: number; readonly pitch: number; readonly label: string; readonly key: string }
  >
> = {
  top: { yaw: 0, pitch: HALF_PI, label: 'Top', key: '1' },
  front: { yaw: 0, pitch: 0, label: 'Front', key: '2' },
  right: { yaw: HALF_PI, pitch: 0, label: 'Right', key: '3' },
  back: { yaw: Math.PI, pitch: 0, label: 'Back', key: '4' },
  left: { yaw: -HALF_PI, pitch: 0, label: 'Left', key: '5' },
  bottom: { yaw: 0, pitch: -HALF_PI, label: 'Bottom', key: '6' },
  iso: { yaw: -45 * DEG, pitch: Math.atan(1 / Math.SQRT2), label: 'Isometric', key: '0' },
};

export const clamp = (n: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, n));

/** Wraps an angle into (−π, π]. */
export function wrapAngle(a: number): number {
  const twoPi = Math.PI * 2;
  let r = a % twoPi;
  if (r > Math.PI) r -= twoPi;
  else if (r <= -Math.PI) r += twoPi;
  return r;
}

/** The home view: isometric, looking at the origin from far enough to see a typical lot. */
export function defaultView(): ViewState {
  const iso = STANDARD_VIEWS.iso;
  return {
    target: { x: 0, y: 0, z: 0 },
    yaw: iso.yaw,
    pitch: iso.pitch,
    distance: 40_000,
    projection: 'perspective',
    fovDeg: DEFAULT_FOV_DEG,
  };
}

/** Half the visible height at the target plane (mm). */
export const halfHeightAtTarget = (s: ViewState): number =>
  s.distance * Math.tan((s.fovDeg * DEG) / 2);

export interface CameraPose {
  readonly position: Vec3;
  readonly target: Vec3;
  /** Screen-up direction (never degenerate, even looking straight down). */
  readonly up: Vec3;
  /** Direction the camera looks. */
  readonly forward: Vec3;
  /** Screen-right direction. */
  readonly right: Vec3;
}

export function cameraPose(s: ViewState, standoff: number = s.distance): CameraPose {
  const sy = Math.sin(s.yaw);
  const cy = Math.cos(s.yaw);
  const sp = Math.sin(s.pitch);
  const cp = Math.cos(s.pitch);
  const dir: Vec3 = { x: sy * cp, y: -cy * cp, z: sp }; // from target toward the camera
  const forward = scale3(dir, -1);
  const up: Vec3 = { x: -sy * sp, y: cy * sp, z: cp };
  const right = normalize3(cross3(forward, up));
  return {
    position: add3(s.target, scale3(dir, standoff)),
    target: s.target,
    up,
    forward,
    right,
  };
}

/** How far an orthographic camera stands from the target, mm. It has no perspective, so it can stand well back: zooming in only changes the scale. */
export const ORTHO_STANDOFF = 60_000;
/** How much is drawn either side of the target plane in an orthographic view, mm. */
const ORTHO_DEPTH = 100_000;

/** Where an orthographic camera stands: back from the target, so zooming in never clips away what is in front of the target plane. */
export const standoffOf = (s: ViewState): number =>
  s.projection === 'orthographic' ? Math.max(s.distance, ORTHO_STANDOFF) : s.distance;

/** Near and far clip distances that follow the zoom, so close-ups and whole-lot views both keep depth precision. */
export function clipPlanes(s: ViewState): { near: number; far: number } {
  if (s.projection === 'orthographic') return { near: 0.5, far: standoffOf(s) + ORTHO_DEPTH };
  // near and far follow the zoom both ways, so right up close the depth range is not stretched over a whole lot
  return {
    near: clamp(s.distance * 0.004, 1e-4, 2000),
    far: Math.max(s.distance * 200, Math.min(200_000, s.distance * 20_000)),
  };
}

/**
 * Aims the camera at a point it is looking toward, without moving the camera: the distance becomes the point's depth. Zooming then
 * goes toward that surface, and the closest the camera may come (MIN_DISTANCE) is to the surface, not to a plane in empty space.
 */
export function refocus(s: ViewState, point: Vec3): ViewState {
  if (s.projection !== 'perspective') return s;
  const p = cameraPose(s);
  const depth = dot3(sub3(point, p.position), p.forward);
  if (!(depth > 0)) return s;
  const distance = clamp(depth, MIN_DISTANCE, MAX_DISTANCE);
  return { ...s, distance, target: add3(p.position, scale3(p.forward, distance)) };
}

// ───────────────────────────── navigation ─────────────────────────────

export const ORBIT_SPEED = 0.005; // radians per pixel

/** Drag right to turn the model to the right; drag down to tip it toward you. */
export function orbit(s: ViewState, dxPx: number, dyPx: number, speed = ORBIT_SPEED): ViewState {
  return {
    ...s,
    yaw: wrapAngle(s.yaw - dxPx * speed),
    pitch: clamp(s.pitch + dyPx * speed, -HALF_PI, HALF_PI),
  };
}

/** Grab-and-drag: the point under the pointer stays under it. */
export function pan(s: ViewState, dxPx: number, dyPx: number, viewportHeightPx: number): ViewState {
  const perPx = (2 * halfHeightAtTarget(s)) / Math.max(1, viewportHeightPx);
  const p = cameraPose(s);
  const move = add3(scale3(p.right, -dxPx * perPx), scale3(p.up, dyPx * perPx));
  return { ...s, target: add3(s.target, move) };
}

export interface Ndc {
  /** −1 (left) … +1 (right). */
  readonly x: number;
  /** −1 (bottom) … +1 (top). */
  readonly y: number;
}

export const pixelToNdc = (x: number, y: number, width: number, height: number): Ndc => ({
  x: (2 * x) / Math.max(1, width) - 1,
  y: 1 - (2 * y) / Math.max(1, height),
});

/** The world point on the plane through the target (facing the camera) that appears at `ndc`. Same formula for both projections. */
export function worldPointUnderCursor(s: ViewState, ndc: Ndc, aspect: number): Vec3 {
  const p = cameraPose(s);
  const h = halfHeightAtTarget(s);
  return add3(s.target, add3(scale3(p.right, ndc.x * h * aspect), scale3(p.up, ndc.y * h)));
}

/** Zooms by `factor` (>1 zooms out) about the point under the cursor, which stays exactly where it is on screen. */
export function zoomAt(s: ViewState, factor: number, ndc: Ndc, aspect: number): ViewState {
  const distance = clamp(s.distance * factor, minDistanceOf(s.projection), MAX_DISTANCE);
  const k = distance / s.distance;
  if (k === 1) return s;
  const anchor = worldPointUnderCursor(s, ndc, aspect);
  // Scale everything about the anchor: its direction from the camera, and so its screen position, is unchanged.
  const target = add3(anchor, scale3(sub3(s.target, anchor), k));
  return { ...s, distance, target };
}

/**
 * Zooming in with nothing under the cursor to stop at: the camera flies on along the line through the cursor by the fraction the notch
 * asks, and the distance to what it looks at stays as it was. (Shrinking the distance instead would converge on the plane the view
 * is aimed at and never pass it: you would "bottom out" with the model still ahead.)
 */
export function dollyAt(s: ViewState, factor: number, ndc: Ndc, aspect: number): ViewState {
  if (s.projection !== 'perspective' || !(factor < 1)) return zoomAt(s, factor, ndc, aspect);
  const pose = cameraPose(s);
  const through = normalize3(sub3(worldPointUnderCursor(s, ndc, aspect), pose.position));
  return { ...s, target: add3(s.target, scale3(through, s.distance * (1 - factor))) };
}

/** Wheel notches to a zoom factor: positive `deltaY` (scrolling down) zooms out. `deltaMode` 1 = lines, 2 = pages. */
export function wheelFactor(deltaY: number, deltaMode = 0, ctrl = false): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 100 : deltaY;
  return Math.exp(clamp(px, -600, 600) * (ctrl ? 0.01 : 0.0012));
}

export interface Bounds {
  readonly min: Vec3;
  readonly max: Vec3;
}

/** Fits a box in view without changing the viewing angle. */
export function frameBounds(s: ViewState, b: Bounds, margin = 1.15): ViewState {
  const target: Vec3 = {
    x: (b.min.x + b.max.x) / 2,
    y: (b.min.y + b.max.y) / 2,
    z: (b.min.z + b.max.z) / 2,
  };
  const radius = Math.max(
    1,
    Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / 2,
  );
  const distance = clamp(
    (radius * margin) / Math.tan((s.fovDeg * DEG) / 2),
    minDistanceOf(s.projection),
    MAX_DISTANCE,
  );
  return { ...s, target, distance };
}

/** The plan view: straight down, north up, no perspective. Anything else the camera was doing is forced into this. */
export const planView = (s: ViewState): ViewState => ({
  ...s,
  yaw: 0,
  pitch: HALF_PI,
  projection: 'orthographic',
});

export const toggleProjection = (s: ViewState): ViewState => ({
  ...s,
  projection: s.projection === 'perspective' ? 'orthographic' : 'perspective',
});

/** Looks from the named side, keeping what is being looked at and how far away. */
export const standardView = (s: ViewState, name: StandardView): ViewState => ({
  ...s,
  yaw: STANDARD_VIEWS[name].yaw,
  pitch: STANDARD_VIEWS[name].pitch,
});

/** The named view the camera is (almost) exactly in, for showing "Top" or "Front" in the UI. */
export function currentStandardView(s: ViewState, toleranceDeg = 0.5): StandardView | null {
  const tol = toleranceDeg * DEG;
  for (const [name, v] of Object.entries(STANDARD_VIEWS) as Array<
    [StandardView, (typeof STANDARD_VIEWS)[StandardView]]
  >) {
    const atPole = Math.abs(v.pitch) >= HALF_PI - 1e-9;
    const yawOk = atPole || Math.abs(wrapAngle(s.yaw - v.yaw)) <= tol;
    if (yawOk && Math.abs(s.pitch - v.pitch) <= tol) return name;
  }
  return null;
}

// ───────────────────────────── animation ─────────────────────────────

export const easeInOut = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Interpolates two views the short way round: yaw by the shortest arc, distance geometrically so zooming feels even. */
export function lerpView(a: ViewState, b: ViewState, t: number): ViewState {
  const u = clamp(t, 0, 1);
  const mix = (x: number, y: number): number => x + (y - x) * u;
  return {
    target: {
      x: mix(a.target.x, b.target.x),
      y: mix(a.target.y, b.target.y),
      z: mix(a.target.z, b.target.z),
    },
    yaw: wrapAngle(a.yaw + wrapAngle(b.yaw - a.yaw) * u),
    pitch: mix(a.pitch, b.pitch),
    distance: a.distance * Math.pow(b.distance / a.distance, u),
    projection: u < 1 ? a.projection : b.projection,
    fovDeg: mix(a.fovDeg, b.fovDeg),
  };
}

/** Whether two views look the same to the eye (used to stop animating and to skip redundant redraws). */
export function sameView(a: ViewState, b: ViewState, eps = 1e-9): boolean {
  return (
    a.projection === b.projection &&
    Math.abs(a.fovDeg - b.fovDeg) < eps &&
    Math.abs(wrapAngle(a.yaw - b.yaw)) < eps &&
    Math.abs(a.pitch - b.pitch) < eps &&
    Math.abs(a.distance - b.distance) < eps * Math.max(1, a.distance) &&
    Math.hypot(a.target.x - b.target.x, a.target.y - b.target.y, a.target.z - b.target.z) <
      eps * Math.max(1, a.distance)
  );
}
