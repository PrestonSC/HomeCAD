import {
  mat4FromTranslationRotation,
  quatFromAxisAngle,
  quatRotate,
  transformToMat4,
  type Vec3,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import type { ResolvedPart } from './resolved-part';
import {
  fromPlane,
  levelPlane,
  planeFrame,
  planeFromFace,
  rayBox,
  rayParts,
  rayPlane,
  rotationOnPlane,
  toPlane,
  type Ray,
} from './space';

const down = (x: number, y: number): Ray => ({
  origin: { x, y, z: 1000 },
  direction: { x: 0, y: 0, z: -1 },
});
const close = (a: Vec3, b: Vec3, d = 6): void => {
  expect(a.x).toBeCloseTo(b.x, d);
  expect(a.y).toBeCloseTo(b.y, d);
  expect(a.z).toBeCloseTo(b.z, d);
};
const box = { min: { x: 0, y: -50, z: -25 }, max: { x: 1000, y: 50, z: 25 } };
const I = mat4FromTranslationRotation({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 });

describe('rayPlane', () => {
  it('hits the ground below', () =>
    close(rayPlane(down(3, 4), { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 })!.point, {
      x: 3,
      y: 4,
      z: 0,
    }));
  it('misses a parallel plane and a plane behind', () => {
    expect(
      rayPlane(
        { origin: { x: 0, y: 0, z: 5 }, direction: { x: 1, y: 0, z: 0 } },
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 1 },
      ),
    ).toBeNull();
    expect(rayPlane(down(0, 0), { x: 0, y: 0, z: 2000 }, { x: 0, y: 0, z: 1 })).toBeNull();
  });
});

describe('rayBox', () => {
  it('hits the top face from above and says so', () => {
    const h = rayBox(down(500, 0), box, I)!;
    expect(h.face).toBe('top');
    close(h.point, { x: 500, y: 0, z: 25 });
    close(h.normal, { x: 0, y: 0, z: 1 });
  });
  it('hits the end face from the side', () => {
    const h = rayBox(
      { origin: { x: 2000, y: 0, z: 0 }, direction: { x: -1, y: 0, z: 0 } },
      box,
      I,
    )!;
    expect(h.face).toBe('end');
    expect(h.point.x).toBeCloseTo(1000);
  });
  it('misses beside it', () => expect(rayBox(down(500, 80), box, I)).toBeNull());
  it('misses a box behind the ray', () =>
    expect(
      rayBox({ origin: { x: 500, y: 0, z: 100 }, direction: { x: 0, y: 0, z: 1 } }, box, I),
    ).toBeNull());
  it('a ray that starts inside reports the exit side as distance 0', () =>
    expect(
      rayBox({ origin: { x: 500, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 1 } }, box, I)!.t,
    ).toBe(0));
  it('works on a rotated, moved box', () => {
    const m = transformToMat4({
      position: { x: 100, y: 200, z: 0 },
      rotation: quatFromAxisAngle({ x: 0, y: 0, z: 1 }, Math.PI / 2),
    });
    // the board now runs along +Y from (100, 200)
    expect(rayBox(down(100, 700), box, m)!.face).toBe('top');
    expect(rayBox(down(500, 200), box, m)).toBeNull();
    const side = rayBox(
      { origin: { x: 1000, y: 700, z: 0 }, direction: { x: -1, y: 0, z: 0 } },
      box,
      m,
    )!;
    expect(side.face).toBe('left'); // local +Y now points to world −X, so the nearer side (x = 150) is local −Y
    expect(side.point.x).toBeCloseTo(150);
  });
  it('a ray along an axis inside the slab still hits', () =>
    expect(
      rayBox({ origin: { x: -10, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 } }, box, I)!.face,
    ).toBe('start'));
});

describe('rayParts', () => {
  const part = (id: string, z: number): ResolvedPart =>
    ({
      id,
      localBounds: { min: { x: -50, y: -50, z: 0 }, max: { x: 50, y: 50, z: 50 } },
      worldTransform: mat4FromTranslationRotation({ x: 0, y: 0, z }, { x: 0, y: 0, z: 0, w: 1 }),
    }) as unknown as ResolvedPart;
  it('returns the nearest part along the ray', () =>
    expect(rayParts(down(0, 0), [part('low', 0), part('high', 200)])!.part.id).toBe('high'));
  it('none when nothing is hit', () => expect(rayParts(down(500, 500), [part('a', 0)])).toBeNull());
});

describe('working plane', () => {
  it('a level plane is the floor, x east', () => {
    const f = planeFrame(levelPlane(2400));
    close(f.x, { x: 1, y: 0, z: 0 });
    close(f.y, { x: 0, y: 1, z: 0 });
    close(f.z, { x: 0, y: 0, z: 1 });
  });
  it('converts both ways', () => {
    const p = levelPlane(100);
    close(toPlane(p, { x: 5, y: 6, z: 130 }), { x: 5, y: 6, z: 30 });
    close(fromPlane(p, 5, 6, 30), { x: 5, y: 6, z: 130 });
  });
  it('is right-handed even when the x axis given is not perpendicular or is parallel to the normal', () => {
    const f = planeFrame({
      origin: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 1 },
    });
    close(f.x, { x: 1, y: 0, z: 0 });
    const g = planeFrame({
      origin: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 0, y: 0, z: 1 },
    });
    expect(Math.abs(g.x.z)).toBeLessThan(1e-9);
  });
  it('rotation on the plane points the part along the direction and its up along the normal', () => {
    const q = rotationOnPlane(levelPlane(0), { x: 0, y: 1, z: 5 });
    close(quatRotate(q, { x: 1, y: 0, z: 0 }), { x: 0, y: 1, z: 0 });
    close(quatRotate(q, { x: 0, y: 0, z: 1 }), { x: 0, y: 0, z: 1 });
  });
  it('a direction straight up the normal falls back to the plane’s x', () => {
    close(quatRotate(rotationOnPlane(levelPlane(0), { x: 0, y: 0, z: 1 }), { x: 1, y: 0, z: 0 }), {
      x: 1,
      y: 0,
      z: 0,
    });
  });
  it('takes the plane of a part’s face', () => {
    const part = {
      localBounds: box,
      worldTransform: transformToMat4({
        position: { x: 0, y: 0, z: 100 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
      }),
    } as unknown as ResolvedPart;
    const top = planeFromFace(part, 'top');
    close(top.origin, { x: 500, y: 0, z: 125 });
    close(top.normal, { x: 0, y: 0, z: 1 });
    const end = planeFromFace(part, 'end');
    close(end.origin, { x: 1000, y: 0, z: 100 });
    close(end.normal, { x: 1, y: 0, z: 0 });
    close(end.xAxis, { x: 0, y: 1, z: 0 });
  });
});
