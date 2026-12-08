import { dot3, length3, sub3, type Vec3 } from '@homecad/core';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FOV_DEG,
  MAX_DISTANCE,
  MIN_DISTANCE,
  minDistanceOf,
  ORTHO_MIN_DISTANCE,
  dollyAt,
  STANDARD_VIEWS,
  cameraPose,
  clipPlanes,
  currentStandardView,
  defaultView,
  easeInOut,
  frameBounds,
  halfHeightAtTarget,
  lerpView,
  orbit,
  pan,
  pixelToNdc,
  ORTHO_STANDOFF,
  refocus,
  standoffOf,
  planView,
  sameView,
  standardView,
  toggleProjection,
  wheelFactor,
  worldPointUnderCursor,
  wrapAngle,
  zoomAt,
  type StandardView,
  type ViewState,
} from './view-state';

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const close = (a: Vec3, b: Vec3, eps = 1e-6) =>
  expect(length3(sub3(a, b)), `${JSON.stringify(a)} vs ${JSON.stringify(b)}`).toBeLessThan(eps);
const DEG = Math.PI / 180;
const view = (over: Partial<ViewState> = {}): ViewState => ({ ...defaultView(), ...over });

const arbView = fc.record({
  target: fc.record({
    x: fc.double({ min: -50_000, max: 50_000, noNaN: true }),
    y: fc.double({ min: -50_000, max: 50_000, noNaN: true }),
    z: fc.double({ min: -5_000, max: 20_000, noNaN: true }),
  }),
  yaw: fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
  pitch: fc.double({ min: -Math.PI / 2, max: Math.PI / 2, noNaN: true }),
  distance: fc.double({ min: 100, max: 1_000_000, noNaN: true }),
  projection: fc.constantFrom('perspective' as const, 'orthographic' as const),
  fovDeg: fc.double({ min: 20, max: 70, noNaN: true }),
});
const arbNdc = fc.record({
  x: fc.double({ min: -1, max: 1, noNaN: true }),
  y: fc.double({ min: -1, max: 1, noNaN: true }),
});

describe('camera pose (Z-up, right-handed)', () => {
  it.each<[StandardView, Vec3, Vec3]>([
    ['front', { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }], // camera south of the model, looking north
    ['back', { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }],
    ['right', { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }],
    ['left', { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }],
    ['top', { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 }], // looking down: north is up the screen
    ['bottom', { x: 0, y: 0, z: -1 }, { x: 0, y: -1, z: 0 }],
  ])('%s: camera on the expected side, sensible screen-up', (name, side, up) => {
    const p = cameraPose(
      standardView(view({ target: { x: 0, y: 0, z: 0 }, distance: 1000 }), name),
    );
    close(p.position, { x: side.x * 1000, y: side.y * 1000, z: side.z * 1000 });
    close(p.up, up);
  });
  it('front view: +X is to the right of the screen and +Z is up', () => {
    const p = cameraPose(standardView(view(), 'front'));
    close(p.right, { x: 1, y: 0, z: 0 });
    close(p.up, { x: 0, y: 0, z: 1 });
    close(p.forward, { x: 0, y: 1, z: 0 });
  });
  it('top view: +X to the right, +Y up the screen (a plan, as drawn on paper)', () => {
    const p = cameraPose(standardView(view(), 'top'));
    close(p.right, { x: 1, y: 0, z: 0 });
    close(p.up, { x: 0, y: 1, z: 0 });
  });
  it('isometric looks from the south-west and above', () => {
    const p = cameraPose(standardView(view({ target: { x: 0, y: 0, z: 0 } }), 'iso'));
    expect(p.position.x).toBeLessThan(0);
    expect(p.position.y).toBeLessThan(0);
    expect(p.position.z).toBeGreaterThan(0);
    expect(Math.abs(p.position.x)).toBeCloseTo(Math.abs(p.position.y), 6);
  });
  it('forward, up and right are orthonormal and up never degenerates, even looking straight down or up', () => {
    fc.assert(
      fc.property(arbView, (s) => {
        const p = cameraPose(s);
        for (const v of [p.forward, p.up, p.right]) expect(length3(v)).toBeCloseTo(1, 9);
        expect(Math.abs(dot3(p.forward, p.up))).toBeLessThan(1e-9);
        expect(Math.abs(dot3(p.forward, p.right))).toBeLessThan(1e-9);
        expect(Math.abs(dot3(p.up, p.right))).toBeLessThan(1e-9);
        expect(length3(sub3(p.position, s.target))).toBeCloseTo(s.distance, 4);
      }),
    );
  });
  it('the world stays upright: screen-up always has a non-negative Z component', () => {
    fc.assert(
      fc.property(arbView, (s) => {
        expect(cameraPose(s).up.z).toBeGreaterThanOrEqual(-1e-12);
      }),
    );
  });
});

describe('orbit', () => {
  it('dragging right turns the model right (the camera moves left), dragging down tips it toward you', () => {
    const s = standardView(view(), 'front');
    const right = orbit(s, 100, 0);
    expect(cameraPose(right).position.x).toBeLessThan(cameraPose(s).position.x);
    const down = orbit(s, 0, 100);
    expect(cameraPose(down).position.z).toBeGreaterThan(cameraPose(s).position.z);
  });
  it('keeps the target and the distance', () => {
    fc.assert(
      fc.property(
        arbView,
        fc.integer({ min: -2000, max: 2000 }),
        fc.integer({ min: -2000, max: 2000 }),
        (s, dx, dy) => {
          const o = orbit(s, dx, dy);
          expect(o.target).toEqual(s.target);
          expect(o.distance).toBe(s.distance);
          expect(length3(sub3(cameraPose(o).position, s.target))).toBeCloseTo(s.distance, 4);
        },
      ),
    );
  });
  it('cannot flip over the poles', () => {
    expect(orbit(view({ pitch: 1.5 }), 0, 100000).pitch).toBeCloseTo(Math.PI / 2, 12);
    expect(orbit(view({ pitch: -1.5 }), 0, -100000).pitch).toBeCloseTo(-Math.PI / 2, 12);
  });
  it('yaw wraps instead of growing without bound', () => {
    const o = orbit(view({ yaw: 3.1 }), -500, 0);
    expect(Math.abs(o.yaw)).toBeLessThanOrEqual(Math.PI);
  });
  it('a full turn of the mouse comes back to the start', () => {
    const s = view({ yaw: 0.3 });
    const turned = orbit(s, (2 * Math.PI) / 0.005, 0); // 2π at 0.005 rad per pixel
    expect(wrapAngle(turned.yaw - s.yaw)).toBeCloseTo(0, 9);
    expect(Math.abs(wrapAngle(orbit(s, Math.PI / 0.005, 0).yaw - s.yaw))).toBeCloseTo(Math.PI, 9); // and half that is half a turn
  });
  it('honours the speed setting', () => {
    expect(orbit(view({ yaw: 0 }), 10, 0, 0.01).yaw).toBeCloseTo(-0.1, 12);
  });
});

describe('pan (grab and drag)', () => {
  it('the point that was under the pointer is under the pointer after the drag', () => {
    fc.assert(
      fc.property(
        arbView,
        arbNdc,
        fc.integer({ min: -400, max: 400 }),
        fc.integer({ min: -400, max: 400 }),
        fc.integer({ min: 300, max: 1400 }),
        fc.integer({ min: 300, max: 2400 }),
        (s, ndc, dx, dy, h, w) => {
          const aspect = w / h;
          const px = { x: ((ndc.x + 1) / 2) * w, y: ((1 - ndc.y) / 2) * h };
          const grabbed = worldPointUnderCursor(s, ndc, aspect);
          const moved = pan(s, dx, dy, h);
          const after = pixelToNdc(px.x + dx, px.y + dy, w, h);
          close(
            worldPointUnderCursor(moved, after, aspect),
            grabbed,
            1e-4 * Math.max(1, s.distance / 1000),
          );
        },
      ),
    );
  });
  it('does not change the viewing angle or distance', () => {
    const s = view();
    const p = pan(s, 30, -20, 800);
    expect([p.yaw, p.pitch, p.distance]).toEqual([s.yaw, s.pitch, s.distance]);
  });
  it('moves further per pixel when zoomed out', () => {
    const near = pan(view({ distance: 1000 }), 50, 0, 800);
    const far = pan(view({ distance: 10000 }), 50, 0, 800);
    expect(length3(sub3(far.target, view().target))).toBeGreaterThan(
      length3(sub3(near.target, view().target)),
    );
  });
  it('survives a zero-height viewport', () => {
    expect(Number.isFinite(pan(view(), 10, 10, 0).target.x)).toBe(true);
  });
});

describe('zoom to cursor', () => {
  it('the point under the cursor stays under the cursor, in both projections (property)', () => {
    fc.assert(
      fc.property(
        arbView,
        arbNdc,
        fc.double({ min: 0.2, max: 5, noNaN: true }),
        fc.double({ min: 0.5, max: 3, noNaN: true }),
        (s, ndc, factor, aspect) => {
          const before = worldPointUnderCursor(s, ndc, aspect);
          const zoomed = zoomAt(s, factor, ndc, aspect);
          close(worldPointUnderCursor(zoomed, ndc, aspect), before, 1e-6 * Math.max(1, s.distance));
        },
      ),
    );
  });
  it('scales the distance by the factor (within limits)', () => {
    const z = zoomAt(view({ distance: 10_000 }), 0.5, { x: 0.3, y: -0.2 }, 1.6);
    expect(z.distance).toBeCloseTo(5000, 9);
  });
  it('zooming at the exact centre only changes the distance (the target does not move)', () => {
    const s = view({ target: { x: 100, y: 200, z: 300 } });
    const z = zoomAt(s, 0.7, { x: 0, y: 0 }, 1.5);
    close(z.target, s.target, 1e-6);
  });
  it('zooming in at the edge drifts toward that edge, zooming out drifts away', () => {
    const s = standardView(view({ target: { x: 0, y: 0, z: 0 }, distance: 10_000 }), 'front');
    expect(zoomAt(s, 0.5, { x: 0.8, y: 0 }, 1.5).target.x).toBeGreaterThan(0);
    expect(zoomAt(s, 2, { x: 0.8, y: 0 }, 1.5).target.x).toBeLessThan(0);
  });
  it('in then out by the same factor returns to the start', () => {
    fc.assert(
      fc.property(arbView, arbNdc, fc.double({ min: 0.3, max: 0.9, noNaN: true }), (s0, ndc, f) => {
        const s = { ...s0, distance: 50_000 };
        const back = zoomAt(zoomAt(s, f, ndc, 1.5), 1 / f, ndc, 1.5);
        expect(back.distance).toBeCloseTo(s.distance, 4);
        close(back.target, s.target, 1e-5 * s.distance);
      }),
    );
  });
  it('stops at the limits without drifting the target', () => {
    const near = view({ distance: MIN_DISTANCE });
    expect(zoomAt(near, 0.1, { x: 0.9, y: 0.9 }, 1.5)).toBe(near);
    const far = view({ distance: MAX_DISTANCE });
    expect(zoomAt(far, 10, { x: 0.9, y: 0.9 }, 1.5)).toBe(far);
    expect(zoomAt(view({ distance: MIN_DISTANCE * 2 }), 0.01, { x: 0, y: 0 }, 1).distance).toBe(
      MIN_DISTANCE,
    );
  });
  it('a factor of 1 changes nothing', () => {
    const s = view();
    expect(zoomAt(s, 1, { x: 0.5, y: 0.5 }, 1.5)).toBe(s);
  });
});

describe('wheel', () => {
  it('scrolling down zooms out, up zooms in, and equal opposite notches cancel', () => {
    expect(wheelFactor(100)).toBeGreaterThan(1);
    expect(wheelFactor(-100)).toBeLessThan(1);
    expect(wheelFactor(100) * wheelFactor(-100)).toBeCloseTo(1, 12);
  });
  it('line and page modes scale up, and a pinch (ctrl) is more sensitive', () => {
    expect(wheelFactor(3, 1)).toBeCloseTo(wheelFactor(48, 0), 12);
    expect(wheelFactor(1, 2)).toBeCloseTo(wheelFactor(100, 0), 12);
    expect(wheelFactor(5, 0, true)).toBeGreaterThan(wheelFactor(5, 0, false));
  });
  it('a huge flick cannot teleport the camera', () => {
    expect(wheelFactor(1e9)).toBeLessThan(Math.exp(0.8));
    expect(wheelFactor(-1e9)).toBeGreaterThan(Math.exp(-0.8));
  });
});

describe('frame, projection, standard views', () => {
  it('framing centres the box and shows all of it', () => {
    const s = view({ projection: 'perspective' });
    const f = frameBounds(s, { min: { x: 0, y: 0, z: 0 }, max: { x: 10_000, y: 6000, z: 3000 } });
    close(f.target, { x: 5000, y: 3000, z: 1500 });
    const radius = Math.hypot(10_000, 6000, 3000) / 2;
    expect(halfHeightAtTarget(f)).toBeGreaterThanOrEqual(radius); // the bounding sphere fits the screen height
    expect([f.yaw, f.pitch]).toEqual([s.yaw, s.pitch]); // same angle
  });
  it('framing a point or a degenerate box stays finite and within limits', () => {
    const f = frameBounds(view(), { min: { x: 5, y: 5, z: 5 }, max: { x: 5, y: 5, z: 5 } });
    expect(Number.isFinite(f.distance)).toBe(true);
    expect(f.distance).toBeGreaterThanOrEqual(MIN_DISTANCE);
  });
  it('switching projection keeps what is at the target the same size', () => {
    const s = view();
    const o = toggleProjection(s);
    expect(o.projection).toBe('orthographic');
    expect(halfHeightAtTarget(o)).toBe(halfHeightAtTarget(s));
    expect(toggleProjection(o)).toEqual(s);
  });
  it('standard views keep the target, distance and projection', () => {
    const s = view({ target: { x: 1, y: 2, z: 3 }, distance: 1234, projection: 'orthographic' });
    for (const name of Object.keys(STANDARD_VIEWS) as StandardView[]) {
      const v = standardView(s, name);
      expect([v.target, v.distance, v.projection]).toEqual([s.target, s.distance, s.projection]);
    }
  });
  it('recognises the named view it is in (and none when between)', () => {
    for (const name of Object.keys(STANDARD_VIEWS) as StandardView[])
      expect(currentStandardView(standardView(view(), name))).toBe(name);
    expect(currentStandardView(orbit(standardView(view(), 'front'), 40, 0))).toBeNull();
    expect(currentStandardView(standardView(view({ yaw: 2 }), 'top'))).toBe('top'); // at a pole yaw does not matter
  });
  it('the number keys map to six distinct faces plus the home view', () => {
    expect(new Set(Object.values(STANDARD_VIEWS).map((v) => v.key)).size).toBe(7);
    expect(STANDARD_VIEWS.top.key).toBe('1');
    expect(STANDARD_VIEWS.iso.key).toBe('0');
  });
  it('clip planes follow the zoom and keep a usable ratio', () => {
    for (const d of [MIN_DISTANCE, 500, 40_000, 3_000_000]) {
      const { near, far } = clipPlanes(view({ distance: d }));
      expect(near).toBeGreaterThanOrEqual(0.5);
      expect(far).toBeGreaterThan(d); // the target is always inside the frustum
      expect(near).toBeLessThan(d);
      expect(far / near).toBeLessThan(2e6);
    }
  });
  it('has a sensible default', () => {
    const d = defaultView();
    expect(d).toMatchObject({ projection: 'perspective', fovDeg: DEFAULT_FOV_DEG });
    expect(currentStandardView(d)).toBe('iso');
  });
});

describe('animation helpers', () => {
  it('easing is monotonic, clamped, and fixes the endpoints', () => {
    expect([easeInOut(-1), easeInOut(0), easeInOut(1), easeInOut(2)]).toEqual([0, 0, 1, 1]);
    let prev = 0;
    for (let t = 0; t <= 1; t += 0.05) {
      expect(easeInOut(t)).toBeGreaterThanOrEqual(prev);
      prev = easeInOut(t);
    }
  });
  it('lerp hits both ends', () => {
    fc.assert(
      fc.property(arbView, arbView, (a, b) => {
        expect(sameView(lerpView(a, b, 0), a, 1e-9)).toBe(true);
        const end = lerpView(a, b, 1);
        expect(end.projection).toBe(b.projection);
        expect(Math.abs(wrapAngle(end.yaw - b.yaw))).toBeLessThan(1e-9);
        expect(end.distance).toBeCloseTo(b.distance, 6);
      }),
    );
  });
  it('yaw takes the short way round the circle', () => {
    const a = view({ yaw: 170 * DEG });
    const b = view({ yaw: -170 * DEG });
    const mid = lerpView(a, b, 0.5);
    expect(Math.abs(Math.abs(mid.yaw) - Math.PI)).toBeLessThan(1e-9); // passes through 180°, not through 0°
  });
  it('distance interpolates geometrically (even-feeling zoom)', () => {
    expect(
      lerpView(view({ distance: 1000 }), view({ distance: 100_000 }), 0.5).distance,
    ).toBeCloseTo(10_000, 6);
  });
  it('projection flips only at the end, so a transition never pops midway', () => {
    const p = view({ projection: 'perspective' });
    const o = view({ projection: 'orthographic' });
    expect(lerpView(p, o, 0.9).projection).toBe('perspective');
    expect(lerpView(p, o, 1).projection).toBe('orthographic');
  });
  it('sameView compares by what the eye sees (yaw modulo a turn)', () => {
    expect(sameView(view({ yaw: Math.PI }), view({ yaw: -Math.PI }))).toBe(true);
    expect(sameView(view({ distance: 1000 }), view({ distance: 1001 }))).toBe(false);
  });
  it('pixelToNdc maps corners and centre', () => {
    expect(pixelToNdc(0, 0, 800, 600)).toEqual({ x: -1, y: 1 });
    expect(pixelToNdc(800, 600, 800, 600)).toEqual({ x: 1, y: -1 });
    expect(pixelToNdc(400, 300, 800, 600)).toEqual({ x: 0, y: 0 });
  });
  it('wrapAngle', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(wrapAngle(-Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(wrapAngle(0.5)).toBe(0.5);
  });
});

describe('planView', () => {
  it('looks straight down, north up, orthographic, keeping the target and distance', () => {
    const p = planView({
      ...defaultView(),
      yaw: 1.2,
      pitch: 0.3,
      target: { x: 5, y: 6, z: 7 },
      distance: 1234,
    });
    expect(p).toMatchObject({
      yaw: 0,
      pitch: Math.PI / 2,
      projection: 'orthographic',
      distance: 1234,
      target: { x: 5, y: 6, z: 7 },
    });
  });
  it('is idempotent', () => {
    const p = planView(defaultView());
    expect(planView(p)).toEqual(p);
  });
});

describe('zooming right in', () => {
  it('can come within a centimetre or two of what it looks at, so a screw or a board edge can be seen', () => {
    let s = view({ distance: 3000 });
    for (let i = 0; i < 40; i++) s = zoomAt(s, 0.7, { x: 0.2, y: -0.1 }, 1.5);
    expect(s.distance).toBe(MIN_DISTANCE);
    expect(MIN_DISTANCE).toBeLessThanOrEqual(25);
  });
});

describe('a flat view keeps zooming in', () => {
  it('goes in far past where a perspective view stops, down to ten-thousandths of an inch on the grid', () => {
    let s = view({ projection: 'orthographic', distance: 3000 });
    for (let i = 0; i < 80; i++) s = zoomAt(s, 0.7, { x: 0.2, y: -0.1 }, 1.5);
    expect(s.distance).toBe(ORTHO_MIN_DISTANCE);
    expect(ORTHO_MIN_DISTANCE).toBeLessThan(MIN_DISTANCE / 100);
    // a perspective view still stops where it did
    let p = view({ distance: 3000 });
    for (let i = 0; i < 80; i++) p = zoomAt(p, 0.7, { x: 0, y: 0 }, 1.5);
    expect(p.distance).toBe(MIN_DISTANCE);
  });
});

describe('zooming all the way in', () => {
  it('an orthographic camera stands back, so zooming in does not clip what is in front of the target', () => {
    const near = view({ projection: 'orthographic', distance: MIN_DISTANCE });
    expect(standoffOf(near)).toBe(ORTHO_STANDOFF);
    const { near: n, far: f } = clipPlanes(near);
    // a point 5 m toward the camera from the target is still inside the drawn range
    expect(standoffOf(near) - 5000).toBeGreaterThan(n);
    expect(f).toBeGreaterThan(standoffOf(near) + 5000);
    // far out, the camera is as far as the zoom says
    expect(standoffOf(view({ projection: 'orthographic', distance: 500_000 }))).toBe(500_000);
    // perspective is unchanged
    expect(standoffOf(view({ distance: 4000 }))).toBe(4000);
  });

  it('refocus aims at a surface without moving the camera, so the closest approach is to that surface', () => {
    const s = view({ distance: 8000, yaw: 0.4, pitch: 0.5 });
    const p = cameraPose(s);
    const surface = add(p.position, scale(p.forward, 3000));
    const r = refocus(s, surface);
    expect(r.distance).toBeCloseTo(3000);
    close(cameraPose(r).position, p.position, 1e-6);
    close(r.target, surface, 1e-6);
    // and zooming in at the cursor can now reach 10 mm from it
    let z = r;
    for (let i = 0; i < 80; i++) z = zoomAt(z, 0.8, { x: 0, y: 0 }, 1.5);
    expect(z.distance).toBe(MIN_DISTANCE);
    expect(length3(sub3(z.target, surface))).toBeLessThan(MIN_DISTANCE + 1e-6);
  });

  it('ignores a point behind the camera, and orthographic views', () => {
    const s = view({ distance: 8000 });
    const p = cameraPose(s);
    expect(refocus(s, sub3(p.position, p.forward))).toBe(s);
    const o = view({ projection: 'orthographic' });
    expect(refocus(o, { x: 1, y: 2, z: 3 })).toBe(o);
  });

  it('zooming in and out at changing places never loses the way back (distance stays in range, anchor stays put)', () => {
    fc.assert(
      fc.property(
        arbView,
        fc.array(fc.tuple(fc.double({ min: 0.3, max: 3, noNaN: true }), arbNdc), { maxLength: 30 }),
        (v0, steps) => {
          let s: ViewState = v0;
          for (const [f, ndc] of steps) {
            const anchor = worldPointUnderCursor(s, ndc, 1.5);
            s = zoomAt(s, f, ndc, 1.5);
            const least = minDistanceOf(s.projection);
            expect(s.distance).toBeGreaterThanOrEqual(least);
            expect(s.distance).toBeLessThanOrEqual(MAX_DISTANCE);
            if (s.distance > least && s.distance < MAX_DISTANCE)
              close(
                anchor,
                worldPointUnderCursor(s, ndc, 1.5),
                1e-3 * Math.max(1, s.distance / 1000),
              );
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('flying on when nothing is in the way', () => {
  it('keeps going past where the aimed-at plane was, at a steady fraction of the distance', () => {
    let v = defaultView();
    const start = cameraPose(v).position;
    for (let i = 0; i < 60; i++) v = dollyAt(v, 0.8, { x: 0, y: 0 }, 1);
    const end = cameraPose(v).position;
    const travelled = Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z);
    // zooming by shrinking the distance could never travel more than the starting distance; flying can
    expect(travelled).toBeGreaterThan(defaultView().distance * 3);
    expect(v.distance).toBe(defaultView().distance);
  });
});
