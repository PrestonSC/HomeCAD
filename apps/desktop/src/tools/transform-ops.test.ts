import {
  quatFromAxisAngle,
  quatRotate,
  transformToMat4,
  type Transform,
  type Vec3,
} from '@homecad/core';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  alignDeltas,
  layoutPoints,
  mirrorTransform,
  polarAngles,
  reflectPoint,
  rotateAbout,
  snapAngle,
  translate,
  worldBox,
} from './transform-ops';

const close = (a: Vec3, b: Vec3, d = 6): void => {
  expect(a.x).toBeCloseTo(b.x, d);
  expect(a.y).toBeCloseTo(b.y, d);
  expect(a.z).toBeCloseTo(b.z, d);
};
const I = { x: 0, y: 0, z: 0, w: 1 };
const board = { min: { x: 0, y: -50, z: -25 }, max: { x: 1000, y: 50, z: 25 } };
const at = (x: number, y: number, z = 0, rotation = I): Transform => ({
  position: { x, y, z },
  rotation,
});
const Z = { x: 0, y: 0, z: 1 };

describe('translate and rotate', () => {
  it('translate adds', () =>
    expect(translate(at(1, 2, 3), { x: 10, y: 20, z: 30 }).position).toEqual({
      x: 11,
      y: 22,
      z: 33,
    }));
  it('a quarter turn about a centre moves the position round it and turns the part', () => {
    const r = rotateAbout(at(2000, 0), { x: 1000, y: 0, z: 0 }, Z, Math.PI / 2);
    close(r.position, { x: 1000, y: 1000, z: 0 });
    close(quatRotate(r.rotation, { x: 1, y: 0, z: 0 }), { x: 0, y: 1, z: 0 });
  });
  it('a full turn is where it began', () => {
    const t = at(300, 400, 5, quatFromAxisAngle({ x: 1, y: 1, z: 0 }, 0.7));
    const r = rotateAbout(t, { x: 10, y: 20, z: 30 }, { x: 0, y: 0, z: 1 }, 2 * Math.PI);
    close(r.position, t.position, 6);
  });
  it('snaps angles to 15°', () => {
    expect(snapAngle(7)).toBe(0);
    expect(snapAngle(8)).toBe(15);
    expect(snapAngle(-52)).toBe(-45);
    expect(snapAngle(100, 45)).toBe(90);
  });
});

describe('mirror', () => {
  // mirror in the plane x = 0 (normal +X)
  const mx = (t: Transform) =>
    mirrorTransform(t, board, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  const corners = (t: Transform): Vec3[] => {
    const m = transformToMat4(t);
    const out: Vec3[] = [];
    for (const x of [board.min.x, board.max.x])
      for (const y of [board.min.y, board.max.y])
        for (const z of [board.min.z, board.max.z]) {
          out.push({
            x: m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
            y: m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
            z: m[2]! * x + m[6]! * y + m[10]! * z + m[14]!,
          });
        }
    return out;
  };
  // round, and turn -0 into 0, so equal corners give equal keys
  const r3 = (v: number): string => (Math.round(v * 1000) / 1000 || 0).toFixed(3);
  const key = (p: Vec3): string => `${r3(p.x)},${r3(p.y)},${r3(p.z)}`;

  it('a board lying along +X from the origin ends up lying along −X', () => {
    const b = worldBox(board, mx(at(0, 0)));
    expect(b.min.x).toBeCloseTo(-1000);
    expect(b.max.x).toBeCloseTo(0);
  });
  it('the mirrored part occupies exactly the reflection of the original', () => {
    const t = at(300, 200, 10, quatFromAxisAngle(Z, 0.6));
    const reflected = new Set(
      corners(t).map((p) => key(reflectPoint(p, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }))),
    );
    const got = new Set(corners(mx(t)).map(key));
    expect(got).toEqual(reflected);
  });
  it('property: for any placement and mirror plane, the corners are the reflected corners', () => {
    const num = (r: number) => fc.double({ min: -r, max: r, noNaN: true });
    fc.assert(
      fc.property(
        num(5000),
        num(5000),
        num(500),
        num(Math.PI),
        num(Math.PI),
        num(1),
        num(1),
        (x, y, z, yaw, tilt, nx, ny) => {
          if (Math.hypot(nx, ny) < 0.1) return;
          const t: Transform = {
            position: { x, y, z },
            rotation: quatFromAxisAngle({ x: 1, y: 2, z: 3 }, tilt + yaw),
          };
          const n = { x: nx / Math.hypot(nx, ny), y: ny / Math.hypot(nx, ny), z: 0 };
          const origin = { x: 100, y: -50, z: 0 };
          const want = corners(t)
            .map((p) => reflectPoint(p, origin, n))
            .map(key);
          const got = corners(mirrorTransform(t, board, origin, n)).map(key);
          expect(new Set(got)).toEqual(new Set(want));
        },
      ),
      { numRuns: 200 },
    );
  });
  it('mirroring twice is the identity placement (as a set of corners)', () => {
    const t = at(120, 340, 0, quatFromAxisAngle(Z, 1));
    const twice = mirrorTransform(mx(t), board, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    expect(new Set(corners(twice).map(key))).toEqual(new Set(corners(t).map(key)));
  });
});

describe('layout and polar', () => {
  it('AC maths: 16" on centre along an 8\' line gives 7 marks', () => {
    const pts = layoutPoints({ x: 0, y: 0, z: 0 }, { x: 2438.4, y: 0, z: 0 }, 406.4);
    expect(pts).toHaveLength(7);
    close(pts[6]!, { x: 2438.4, y: 0, z: 0 }, 6);
  });
  it('the end is only included when it lands on a mark', () => {
    expect(layoutPoints({ x: 0, y: 0, z: 0 }, { x: 1000, y: 0, z: 0 }, 400)).toHaveLength(3); // 0, 400, 800
  });
  it('works in any direction', () => {
    const pts = layoutPoints({ x: 0, y: 0, z: 0 }, { x: 300, y: 400, z: 0 }, 100);
    expect(pts).toHaveLength(6);
    close(pts[1]!, { x: 60, y: 80, z: 0 });
  });
  it('degenerate input gives just the start', () => {
    expect(layoutPoints({ x: 1, y: 1, z: 1 }, { x: 1, y: 1, z: 1 }, 100)).toHaveLength(1);
    expect(layoutPoints({ x: 0, y: 0, z: 0 }, { x: 100, y: 0, z: 0 }, 0)).toHaveLength(1);
  });
  it('a full circle does not repeat its start; an arc includes both ends', () => {
    expect(polarAngles(4)).toEqual([0, 90, 180, 270]);
    expect(polarAngles(3, 90)).toEqual([0, 45, 90]);
    expect(polarAngles(1)).toEqual([0]);
  });
});

describe('align', () => {
  const boxes = [
    { min: { x: 0, y: 0, z: 0 }, max: { x: 100, y: 50, z: 10 } },
    { min: { x: 300, y: 200, z: 0 }, max: { x: 400, y: 300, z: 20 } },
  ];
  it('left lines up the low x sides', () =>
    expect(alignDeltas(boxes, 'left')).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: -300, y: 0, z: 0 },
    ]));
  it('right lines up the high x sides', () =>
    expect(alignDeltas(boxes, 'right')).toEqual([
      { x: 300, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
    ]));
  it('bottom and top use z', () => {
    expect(alignDeltas(boxes, 'top')).toEqual([
      { x: 0, y: 0, z: 10 },
      { x: 0, y: 0, z: 0 },
    ]);
    expect(alignDeltas(boxes, 'bottom').every((d) => d.z === 0)).toBe(true);
  });
  it('centre lines up the middles', () => {
    const d = alignDeltas(boxes, 'centerX');
    expect(d[0]!.x).toBeCloseTo(150);
    expect(d[1]!.x).toBeCloseTo(-150);
  });
  it('nothing in, nothing out', () => expect(alignDeltas([], 'left')).toEqual([]));
});

describe('worldBox', () => {
  it('follows a quarter turn', () => {
    const b = worldBox(board, at(0, 0, 0, quatFromAxisAngle(Z, Math.PI / 2)));
    expect(b.min.y).toBeCloseTo(0);
    expect(b.max.y).toBeCloseTo(1000);
    expect(b.min.x).toBeCloseTo(-50);
  });
});
