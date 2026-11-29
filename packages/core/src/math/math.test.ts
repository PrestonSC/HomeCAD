import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  composeTransforms,
  invertTransform,
  mat4Identity,
  mat4Invert,
  mat4Multiply,
  mat4TransformDirection,
  mat4TransformPoint,
  mat4ApproxEqual,
  mat4FromTranslationRotation,
  quatApproxEqual,
  quatConjugate,
  quatFromAxisAngle,
  quatFromBasis,
  quatMultiply,
  quatNormalize,
  quatRotate,
  quatRotationZ,
  quatSlerp,
  quatYaw,
  transform,
  transformDirection,
  transformPoint,
  transformToMat4,
  TRANSFORM_IDENTITY,
  QUAT_IDENTITY,
  add2,
  add3,
  approxEqual3,
  cross2,
  cross3,
  distance2,
  distance3,
  dot2,
  dot3,
  length2,
  length3,
  lerp2,
  lerp3,
  negate3,
  normalize2,
  normalize3,
  rotate2,
  scale2,
  scale3,
  sub2,
  sub3,
  to2,
  to3,
  vec2,
  vec3,
  X_AXIS,
  Y_AXIS,
  Z_AXIS,
  ZERO2,
  ZERO3,
  type Vec3,
} from './index';

const num = fc.double({ min: -1000, max: 1000, noNaN: true });
const vec = fc.record({ x: num, y: num, z: num });
const angle = fc.double({ min: -Math.PI * 2, max: Math.PI * 2, noNaN: true });
const unitAxis = vec.filter((v) => length3(v) > 0.1).map(normalize3);
const rot = fc.tuple(unitAxis, angle).map(([a, t]) => quatFromAxisAngle(a, t));
const xf = fc.tuple(vec, rot).map(([p, q]) => transform(p, q));

const close3 = (a: Vec3, b: Vec3, eps = 1e-6) =>
  expect(approxEqual3(a, b, eps), `${JSON.stringify(a)} vs ${JSON.stringify(b)}`).toBe(true);

describe('vec2', () => {
  it('basic algebra', () => {
    expect(add2(vec2(1, 2), vec2(3, 4))).toEqual({ x: 4, y: 6 });
    expect(sub2(vec2(1, 2), vec2(3, 4))).toEqual({ x: -2, y: -2 });
    expect(scale2(vec2(1, 2), 3)).toEqual({ x: 3, y: 6 });
    expect(dot2(vec2(1, 2), vec2(3, 4))).toBe(11);
    expect(length2(vec2(3, 4))).toBe(5);
    expect(distance2(vec2(0, 0), vec2(3, 4))).toBe(5);
    expect(lerp2(vec2(0, 0), vec2(10, 20), 0.25)).toEqual({ x: 2.5, y: 5 });
  });
  it('cross2 sign gives turn direction', () => {
    expect(cross2(vec2(1, 0), vec2(0, 1))).toBe(1); // CCW
    expect(cross2(vec2(0, 1), vec2(1, 0))).toBe(-1); // CW
  });
  it('rotates counter-clockwise', () => {
    const r = rotate2(vec2(1, 0), Math.PI / 2);
    expect(r.x).toBeCloseTo(0, 12);
    expect(r.y).toBeCloseTo(1, 12);
  });
  it('normalizes, with zero staying zero', () => {
    expect(length2(normalize2(vec2(3, 4)))).toBeCloseTo(1, 12);
    expect(normalize2(ZERO2)).toEqual(ZERO2);
  });
});

describe('vec3', () => {
  it('basic algebra', () => {
    expect(add3(vec3(1, 2, 3), vec3(1, 1, 1))).toEqual({ x: 2, y: 3, z: 4 });
    expect(sub3(vec3(1, 2, 3), vec3(1, 1, 1))).toEqual({ x: 0, y: 1, z: 2 });
    expect(scale3(vec3(1, 2, 3), 2)).toEqual({ x: 2, y: 4, z: 6 });
    expect(negate3(vec3(1, -2, 3))).toEqual({ x: -1, y: 2, z: -3 });
    expect(dot3(vec3(1, 2, 3), vec3(4, 5, 6))).toBe(32);
    expect(length3(vec3(2, 3, 6))).toBe(7);
    expect(distance3(ZERO3, vec3(2, 3, 6))).toBe(7);
    expect(lerp3(ZERO3, vec3(2, 4, 6), 0.5)).toEqual({ x: 1, y: 2, z: 3 });
  });
  it('is right-handed: X × Y = Z', () => {
    expect(cross3(X_AXIS, Y_AXIS)).toEqual(Z_AXIS);
    expect(cross3(Y_AXIS, Z_AXIS)).toEqual(X_AXIS);
    expect(cross3(Z_AXIS, X_AXIS)).toEqual(Y_AXIS);
  });
  it('converts 2D <-> 3D', () => {
    expect(to3(vec2(1, 2))).toEqual({ x: 1, y: 2, z: 0 });
    expect(to3(vec2(1, 2), 5)).toEqual({ x: 1, y: 2, z: 5 });
    expect(to2(vec3(1, 2, 3))).toEqual({ x: 1, y: 2 });
  });
  it('normalizes, with zero staying zero', () => {
    expect(length3(normalize3(vec3(1, 2, 3)))).toBeCloseTo(1, 12);
    expect(normalize3(ZERO3)).toEqual(ZERO3);
  });
  it('cross product is perpendicular to both inputs', () => {
    fc.assert(
      fc.property(vec, vec, (a, b) => {
        const c = cross3(a, b);
        const scale = 1 + length3(a) * length3(b);
        expect(Math.abs(dot3(c, a))).toBeLessThan(1e-6 * scale * (1 + length3(a)));
        expect(Math.abs(dot3(c, b))).toBeLessThan(1e-6 * scale * (1 + length3(b)));
      }),
    );
  });
});

describe('quaternions', () => {
  it('90° about Z takes +X to +Y', () => {
    close3(quatRotate(quatRotationZ(Math.PI / 2), X_AXIS), Y_AXIS, 1e-12);
  });
  it('90° about X takes +Y to +Z, about Y takes +Z to +X', () => {
    close3(quatRotate(quatFromAxisAngle(X_AXIS, Math.PI / 2), Y_AXIS), Z_AXIS, 1e-12);
    close3(quatRotate(quatFromAxisAngle(Y_AXIS, Math.PI / 2), Z_AXIS), X_AXIS, 1e-12);
  });
  it('identity rotates nothing', () => {
    expect(quatRotate(QUAT_IDENTITY, vec3(1, 2, 3))).toEqual({ x: 1, y: 2, z: 3 });
  });
  it('rotation preserves length', () => {
    fc.assert(
      fc.property(rot, vec, (q, v) => {
        expect(length3(quatRotate(q, v))).toBeCloseTo(length3(v), 6);
      }),
    );
  });
  it('conjugate undoes the rotation', () => {
    fc.assert(
      fc.property(rot, vec, (q, v) => {
        close3(quatRotate(quatConjugate(q), quatRotate(q, v)), v);
      }),
    );
  });
  it('multiplication composes: (a*b)v = a(b v)', () => {
    fc.assert(
      fc.property(rot, rot, vec, (a, b, v) => {
        close3(quatRotate(quatMultiply(a, b), v), quatRotate(a, quatRotate(b, v)));
      }),
    );
  });
  it('yaw recovers a Z rotation', () => {
    for (const a of [-3, -1, 0, 0.5, 1.5, 3]) expect(quatYaw(quatRotationZ(a))).toBeCloseTo(a, 12);
  });
  it('q and -q are the same rotation', () => {
    const q = quatFromAxisAngle(Y_AXIS, 1);
    expect(quatApproxEqual(q, { x: -q.x, y: -q.y, z: -q.z, w: -q.w })).toBe(true);
    expect(quatApproxEqual(q, quatFromAxisAngle(Y_AXIS, 1.1))).toBe(false);
  });
  it('normalizes (and rescues a zero quaternion)', () => {
    const n = quatNormalize({ x: 0, y: 0, z: 0, w: 2 });
    expect(n.w).toBe(1);
    expect(quatNormalize({ x: 0, y: 0, z: 0, w: 0 })).toEqual(QUAT_IDENTITY);
  });
  it('slerp hits its endpoints and midpoint', () => {
    const a = QUAT_IDENTITY;
    const b = quatRotationZ(Math.PI / 2);
    expect(quatApproxEqual(quatSlerp(a, b, 0), a)).toBe(true);
    expect(quatApproxEqual(quatSlerp(a, b, 1), b)).toBe(true);
    expect(quatYaw(quatSlerp(a, b, 0.5))).toBeCloseTo(Math.PI / 4, 9);
    expect(quatYaw(quatSlerp(a, quatRotationZ(1e-4), 0.5))).toBeCloseTo(5e-5, 9); // near-identical path
    const neg = { x: -b.x, y: -b.y, z: -b.z, w: -b.w };
    expect(quatYaw(quatSlerp(a, neg, 0.5))).toBeCloseTo(Math.PI / 4, 9); // takes the short way
  });
});

describe('mat4', () => {
  it('identity leaves points alone', () => {
    expect(mat4TransformPoint(mat4Identity(), vec3(1, 2, 3))).toEqual({ x: 1, y: 2, z: 3 });
  });
  it('translation + rotation matrix matches the transform', () => {
    fc.assert(
      fc.property(xf, vec, (t, p) => {
        close3(mat4TransformPoint(transformToMat4(t), p), transformPoint(t, p));
      }),
    );
  });
  it('directions ignore translation', () => {
    fc.assert(
      fc.property(xf, vec, (t, d) => {
        close3(mat4TransformDirection(transformToMat4(t), d), transformDirection(t, d));
      }),
    );
  });
  it('M × M⁻¹ = I', () => {
    fc.assert(
      fc.property(xf, (t) => {
        const m = transformToMat4(t);
        const inv = mat4Invert(m);
        expect(inv).not.toBeNull();
        expect(mat4ApproxEqual(mat4Multiply(m, inv!), mat4Identity(), 1e-6)).toBe(true);
      }),
    );
  });
  it('returns null for a singular matrix', () => {
    expect(mat4Invert(new Float64Array(16))).toBeNull();
  });
  it('multiplication composes transforms', () => {
    fc.assert(
      fc.property(xf, xf, vec, (a, b, p) => {
        const m = mat4Multiply(transformToMat4(a), transformToMat4(b));
        close3(mat4TransformPoint(m, p), transformPoint(composeTransforms(a, b), p));
      }),
    );
  });
  it('is column-major: translation lives in elements 12-14', () => {
    const m = mat4FromTranslationRotation(vec3(7, 8, 9), QUAT_IDENTITY);
    expect([m[12], m[13], m[14], m[15]]).toEqual([7, 8, 9, 1]);
  });
  it('handles projective w', () => {
    const m = mat4Identity();
    m[15] = 2;
    expect(mat4TransformPoint(m, vec3(2, 4, 6))).toEqual({ x: 1, y: 2, z: 3 });
  });
});

describe('Transform', () => {
  it('identity is a no-op', () => {
    expect(transformPoint(TRANSFORM_IDENTITY, vec3(1, 2, 3))).toEqual({ x: 1, y: 2, z: 3 });
  });
  it('rotates then translates', () => {
    const t = transform(vec3(10, 0, 0), quatRotationZ(Math.PI / 2));
    close3(transformPoint(t, vec3(1, 0, 0)), vec3(10, 1, 0), 1e-12);
  });
  it('T⁻¹ ∘ T = identity', () => {
    fc.assert(
      fc.property(xf, vec, (t, p) => {
        close3(transformPoint(invertTransform(t), transformPoint(t, p)), p);
        const id = composeTransforms(invertTransform(t), t);
        close3(id.position, ZERO3, 1e-6);
        expect(quatApproxEqual(id.rotation, QUAT_IDENTITY, 1e-9)).toBe(true);
      }),
    );
  });
  it('composition is associative', () => {
    fc.assert(
      fc.property(xf, xf, xf, vec, (a, b, c, p) => {
        const left = composeTransforms(composeTransforms(a, b), c);
        const right = composeTransforms(a, composeTransforms(b, c));
        close3(transformPoint(left, p), transformPoint(right, p), 1e-5);
      }),
    );
  });
  it('composition applies the child first', () => {
    const parent = transform(vec3(100, 0, 0), QUAT_IDENTITY);
    const child = transform(vec3(0, 5, 0), quatRotationZ(Math.PI / 2));
    close3(transformPoint(composeTransforms(parent, child), vec3(1, 0, 0)), vec3(100, 6, 0), 1e-12);
  });
});

describe('quatFromBasis', () => {
  const near = (a: Vec3, b: Vec3): void => {
    expect(a.x).toBeCloseTo(b.x, 9);
    expect(a.y).toBeCloseTo(b.y, 9);
    expect(a.z).toBeCloseTo(b.z, 9);
  };
  it('the identity frame is the identity rotation', () => {
    const q = quatFromBasis({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 });
    expect(quatApproxEqual(q, QUAT_IDENTITY)).toBe(true);
  });
  it('a quarter turn about Z', () => {
    const q = quatFromBasis({ x: 0, y: 1, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    expect(quatApproxEqual(q, quatRotationZ(Math.PI / 2))).toBe(true);
  });
  it('rotating the axes lands on the frame, for frames in every branch of the algorithm', () => {
    fc.assert(
      fc.property(
        fc.record({
          x: fc.double({ min: -1, max: 1, noNaN: true }),
          y: fc.double({ min: -1, max: 1, noNaN: true }),
          z: fc.double({ min: -1, max: 1, noNaN: true }),
        }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        (axis, angle) => {
          if (Math.hypot(axis.x, axis.y, axis.z) < 1e-3) return;
          const q = quatFromAxisAngle(axis, angle);
          const x = quatRotate(q, { x: 1, y: 0, z: 0 });
          const y = quatRotate(q, { x: 0, y: 1, z: 0 });
          const z = quatRotate(q, { x: 0, y: 0, z: 1 });
          const back = quatFromBasis(x, y, z);
          near(quatRotate(back, { x: 1, y: 0, z: 0 }), x);
          near(quatRotate(back, { x: 0, y: 1, z: 0 }), y);
          near(quatRotate(back, { x: 0, y: 0, z: 1 }), z);
        },
      ),
      { numRuns: 300 },
    );
  });
});
