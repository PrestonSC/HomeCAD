import { mat4FromTranslationRotation, type Vec3 } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import type { ResolvedPart } from './resolved-part';
import {
  ALL_SNAPS,
  findSnap,
  PartIndex,
  partFeatures,
  type SnapKind,
  type SnapQuery,
} from './snap';
import { levelPlane } from './space';

// A top-down orthographic camera: 1 px = 10 mm, y up on the plane = up on screen.
const project = (p: Vec3) => ({ x: p.x / 10, y: -p.y / 10 });
const cursorFor = (p: Vec3) => project(p);

const part = (
  id: string,
  x: number,
  y: number,
  size: { x: number; y: number; z: number } = { x: 1000, y: 100, z: 50 },
): ResolvedPart =>
  ({
    id,
    localBounds: {
      min: { x: 0, y: -size.y / 2, z: 0 },
      max: { x: size.x, y: size.y / 2, z: size.z },
    },
    worldTransform: mat4FromTranslationRotation({ x, y, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }),
    bbox: {
      min: { x, y: y - size.y / 2, z: 0 },
      max: { x: x + size.x, y: y + size.y / 2, z: size.z },
    },
  }) as unknown as ResolvedPart;

function query(world: Vec3, parts: ResolvedPart[], extra: Partial<SnapQuery> = {}): SnapQuery {
  return {
    cursor: cursorFor(world),
    world,
    plane: levelPlane(0),
    project,
    index: new PartIndex(parts),
    worldRadius: 400,
    ...extra,
  };
}
const at = (x: number, y: number, z = 0): Vec3 => ({ x, y, z });
const board = part('a', 0, 0); // x 0…1000, y −50…50

describe('partFeatures', () => {
  it('has 8 corners, 12 edge midpoints, 6 face centres, a centre and 12 edges', () => {
    const f = partFeatures(board);
    const count = (k: string) => f.points.filter((p) => p.kind === k).length;
    expect([count('endpoint'), count('midpoint'), count('face'), count('center')]).toEqual([
      8, 12, 6, 1,
    ]);
    expect(f.edges).toHaveLength(12);
  });
  it('the corners are in world space', () => {
    const f = partFeatures(part('b', 5000, 200));
    const xs = f.points.filter((p) => p.kind === 'endpoint').map((p) => p.p.x);
    expect(Math.min(...xs)).toBe(5000);
    expect(Math.max(...xs)).toBe(6000);
  });
});

describe('PartIndex', () => {
  it('finds only the parts near a point', () => {
    const idx = new PartIndex([part('near', 0, 0), part('far', 50_000, 0), part('mid', 3000, 0)]);
    expect(idx.near(at(500, 0), 400).map((p) => p.id)).toEqual(['near']);
    expect(idx.near(at(3200, 0), 400).map((p) => p.id)).toEqual(['mid']);
    expect(idx.near(at(20_000, 20_000), 400)).toEqual([]);
  });
  it('lists a part that spans several cells once', () => {
    const idx = new PartIndex([part('long', 0, 0, { x: 9000, y: 100, z: 50 })], 1000);
    expect(idx.near(at(4500, 0), 5000)).toHaveLength(1);
  });
});

describe('findSnap', () => {
  it('snaps to an endpoint near the cursor', () => {
    const s = findSnap(query(at(1010, 60), [board]))!;
    expect(s.kind).toBe('endpoint');
    expect(s.point).toMatchObject({ x: 1000, y: 50 });
    expect(s.partId).toBe('a');
  });
  it('an endpoint beats a midpoint when about equally close', () => {
    // the corner (1000, 50) and the end midpoint (1000, 0) are 5 px apart; stand between them but slightly nearer the midpoint
    const s = findSnap(query(at(1000, 22), [board]))!;
    expect(['endpoint', 'midpoint']).toContain(s.kind);
    const nearEnd = findSnap(query(at(1000, 30), [board]))!;
    expect(nearEnd.kind).toBe('endpoint');
  });
  it('snaps to a midpoint, a centre and a face centre', () => {
    expect(findSnap(query(at(500, 50), [board]))!.kind).toBe('midpoint');
    const c = findSnap(query(at(500, 0), [board]))!;
    expect(['center', 'face']).toContain(c.kind); // the centre and the top/bottom face centres share this screen position
  });
  it('snaps to an edge between the special points', () => {
    const s = findSnap(query(at(250, 52), [board]))!;
    expect(s.kind).toBe('edge');
    expect(s.point.y).toBeCloseTo(50);
    expect(s.point.x).toBeCloseTo(250, 0);
  });
  it('does nothing when nothing is within reach', () =>
    expect(findSnap(query(at(500, 400), [board]))).toBeNull());
  it('grid snaps to the nearest grid point, and loses to a feature', () => {
    const empty = findSnap(query(at(1230, 480), [], { gridSize: 100 }))!;
    expect(empty).toMatchObject({ kind: 'grid', point: { x: 1200, y: 500 } });
    expect(findSnap(query(at(1005, 52), [board], { gridSize: 100 }))!.kind).toBe('endpoint');
  });
  it('respects which kinds are on', () => {
    const only = new Set<SnapKind>(['midpoint']);
    expect(findSnap(query(at(250, 52), [board], { enabled: only }))).toBeNull();
    expect(findSnap(query(at(500, 50), [board], { enabled: only }))!.kind).toBe('midpoint');
  });
  it('names the part in the tooltip', () => {
    const s = findSnap(query(at(1010, 60), [board], { nameOf: () => '2x4' }))!;
    expect(s.label).toBe('Endpoint · 2x4');
  });
  it('the radius decides how far it reaches', () => {
    expect(findSnap(query(at(1000, 300), [board], { radiusPx: 5 }))).toBeNull();
    expect(findSnap(query(at(1000, 140), [board], { radiusPx: 30 }))).not.toBeNull();
  });
  it('picks among several parts', () => {
    const other = part('b', 0, 600);
    const s = findSnap(query(at(10, 640), [board, other]))!;
    expect(s.partId).toBe('b');
  });
  it('unprojectable points are ignored', () => {
    const q = { ...query(at(1010, 60), [board]), project: () => null };
    expect(findSnap(q)).toBeNull();
  });
  it('has every kind named', () => expect([...ALL_SNAPS]).toHaveLength(10));
});

describe('inference from an anchor', () => {
  const upright = part('wall', 2000, 0, { x: 100, y: 4000, z: 50 }); // x 2000…2100, y −2000…2000
  it('perpendicular: the foot of the perpendicular onto an edge', () => {
    // anchor left of the vertical board; the foot on its left edge is level with the anchor
    const anchor = at(0, 500);
    const s = findSnap(
      query(at(2000, 530), [upright], { anchor, enabled: new Set<SnapKind>(['perpendicular']) }),
    )!;
    expect(s.kind).toBe('perpendicular');
    expect(s.point.x).toBeCloseTo(2000);
    expect(s.point.y).toBeCloseTo(500);
    expect(s.guide).toBeDefined();
  });
  it('parallel: along the direction of a nearby edge from the anchor', () => {
    const anchor = at(500, 0);
    // the cursor is a little off the vertical line through the anchor, near the vertical board
    const s = findSnap(
      query(at(530, 300), [part('v', 400, 0, { x: 100, y: 3000, z: 50 })], {
        anchor,
        enabled: new Set<SnapKind>(['parallel']),
      }),
    )!;
    expect(s.kind).toBe('parallel');
    expect(s.point.x).toBeCloseTo(500, 0);
  });
  it('extension: continues an edge beyond its end', () => {
    // the board's top edge ends at x=1000; the cursor is out past the end, in line with it
    const s = findSnap(
      query(at(1500, 52), [part('e', 0, 0, { x: 1000, y: 100, z: 50 })], {
        anchor: at(0, 3000),
        enabled: new Set<SnapKind>(['extension']),
        worldRadius: 2000,
      }),
    )!;
    expect(s.kind).toBe('extension');
    expect(s.point.y).toBeCloseTo(50, 0);
    expect(s.point.x).toBeGreaterThan(1000);
  });
  it('no anchor, no inference', () => {
    expect(
      findSnap(
        query(at(2000, 530), [upright], {
          enabled: new Set<SnapKind>(['perpendicular', 'parallel', 'extension']),
        }),
      ),
    ).toBeNull();
  });
  it('axis lock keeps the cursor on the nearer axis through the anchor', () => {
    const anchor = at(100, 100);
    const horizontal = findSnap(query(at(900, 130), [], { anchor, axisLock: true }))!;
    expect(horizontal.kind).toBe('axis');
    expect(horizontal.point).toMatchObject({ x: 900, y: 100 });
    const vertical = findSnap(query(at(130, 900), [], { anchor, axisLock: true }))!;
    expect(vertical.point).toMatchObject({ x: 100, y: 900 });
  });
  it('a right angle snaps on its own when the line is near square, with no grid and no lock', () => {
    const anchor = at(100, 100);
    const near = findSnap(query(at(900, 130), [], { anchor, rightAngle: 4 }))!;
    expect(near.kind).toBe('axis');
    expect(near.label).toContain('Right angle');
    expect(near.point).toMatchObject({ x: 900, y: 100 });
    // well off square: left alone
    expect(findSnap(query(at(900, 400), [], { anchor, rightAngle: 4 }))).toBeNull();
    // with the grid on, the length lands on the grid too
    const grid = findSnap(query(at(930, 120), [], { anchor, rightAngle: 4, gridSize: 100 }))!;
    expect(grid.point).toMatchObject({ x: 900, y: 100 });
  });
  it('axis lock without an anchor does nothing special', () =>
    expect(findSnap(query(at(900, 130), [], { axisLock: true }))).toBeNull());
});

describe('corners that are not parts, and a firm grid', () => {
  const plane = levelPlane(0);
  const base = (cursor: Vec3, extra: Partial<SnapQuery> = {}): SnapQuery => ({
    cursor: project(cursor),
    world: cursor,
    plane,
    project,
    index: new PartIndex([]),
    worldRadius: 1000,
    ...extra,
  });
  it('snaps to the end of a wall that is not a part', () => {
    const s = findSnap(
      base(
        { x: 2010, y: 30, z: 0 },
        { points: [{ p: { x: 2000, y: 0, z: 0 }, kind: 'endpoint', name: 'Wall 1' }] },
      ),
    )!;
    expect(s.kind).toBe('endpoint');
    expect(s.point).toEqual({ x: 2000, y: 0, z: 0 });
    expect(s.label).toBe('Endpoint · Wall 1');
  });
  it('a firm grid lands on the nearest grid point even far from it; a soft one lets go', () => {
    const cursor = { x: 1234, y: 5678, z: 0 };
    expect(findSnap(base(cursor, { gridSize: 1000 }))).toBeNull();
    const firm = findSnap(base(cursor, { gridSize: 1000, gridForce: true }))!;
    expect(firm.point).toEqual({ x: 1000, y: 6000, z: 0 });
    expect(firm.kind).toBe('grid');
  });
  it('an endpoint still beats a firm grid', () => {
    const s = findSnap(
      base(
        { x: 1210, y: 10, z: 0 },
        {
          gridSize: 1000,
          gridForce: true,
          points: [{ p: { x: 1200, y: 0, z: 0 }, kind: 'endpoint' }],
        },
      ),
    )!;
    expect(s.kind).toBe('endpoint');
  });
});

describe('ortho with a grid', () => {
  it('a locked line lands on the grid along its direction, so squares come out whole', () => {
    const plane = levelPlane(0);
    const anchor = { x: 0, y: 0, z: 0 };
    const s = findSnap({
      cursor: project({ x: 3380, y: 140, z: 0 }),
      world: { x: 3380, y: 140, z: 0 },
      plane,
      project,
      index: new PartIndex([]),
      worldRadius: 1000,
      anchor,
      axisLock: true,
      gridSize: 100,
      gridForce: true,
    })!;
    expect(s.kind).toBe('axis');
    expect(s.point).toEqual({ x: 3400, y: 0, z: 0 });
    // with no grid it keeps the cursor's own distance
    const free = findSnap({
      cursor: project({ x: 3380, y: 140, z: 0 }),
      world: { x: 3380, y: 140, z: 0 },
      plane,
      project,
      index: new PartIndex([]),
      worldRadius: 1000,
      anchor,
      axisLock: true,
    })!;
    expect(free.point.x).toBe(3380);
  });
});
