import type { CatalogItem, PartDims, PartOp } from '@homecad/core';
import Module from 'manifold-3d/manifold';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildPartMesh } from './build-part-mesh';
import { applyOps, fromManifold, toManifold, type Wasm } from './part-ops';

/** Set HOMECAD_BENCH=1 on a quiet machine to check the real time budgets; otherwise they are ten times looser. */
const BENCH =
  (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env?.['HOMECAD_BENCH'] === '1';
let wasm: Wasm;
beforeAll(async () => {
  wasm = (await Module()) as Wasm;
  wasm.setup();
}, 30_000);

// A board 1000 long, 100 wide (y) and 50 thick (z): easy volumes.
const board = {
  id: 'test.board',
  kind: 'linear',
  profile: { type: 'rect', width: 100, thickness: 50 },
} as unknown as CatalogItem;
const L = 1000;
const W = 100;
const T = 50;
const V = L * W * T;
const dims: PartDims = { kind: 'linear', length: L };
const run = (ops: PartOp[], d: PartDims = dims, item: CatalogItem = board) => {
  const base = buildPartMesh({ catalogItemId: item.id, dims: d, ops }, item)!;
  return applyOps(wasm, base, { dims: d, ops });
};
const rad = (deg: number): number => (deg * Math.PI) / 180;
const within = (actual: number, expected: number, rel = 1e-4): void =>
  expect(Math.abs(actual - expected) / expected).toBeLessThan(rel);

describe('applyOps', () => {
  it('no ops returns the base solid untouched', () => {
    const base = buildPartMesh({ catalogItemId: 'x', dims, ops: [] }, board)!;
    expect(applyOps(wasm, base, { dims, ops: [] }).part).toBe(base);
  });

  describe('end cuts', () => {
    it('a 45° miter across the width removes a triangular wedge: ½·w·(w·tan45°)·t', () => {
      const r = run([{ op: 'miter', end: 'end', angle: rad(45), axis: 'width' }]);
      expect(r.skipped).toEqual([]);
      within(r.part.volume, V - 0.5 * W * W * T);
    });
    it('at the start, too', () => {
      within(
        run([{ op: 'miter', end: 'start', angle: rad(45), axis: 'width' }]).part.volume,
        V - 0.5 * W * W * T,
      );
    });
    it('the board keeps its length at the long point', () => {
      const r = run([{ op: 'miter', end: 'end', angle: rad(30), axis: 'width' }]);
      expect(r.part.bbox.max.x).toBeCloseTo(L, 3);
      expect(r.part.bbox.min.x).toBeCloseTo(0, 3);
    });
    it('a negative angle cuts the other way, with the same volume', () => {
      within(
        run([{ op: 'miter', end: 'end', angle: rad(-45), axis: 'width' }]).part.volume,
        V - 0.5 * W * W * T,
      );
    });
    it('a 45° bevel across the thickness: ½·t·(t·tan45°)·w', () => {
      within(
        run([{ op: 'bevel', end: 'end', angle: rad(45), axis: 'thickness' }]).part.volume,
        V - 0.5 * T * T * W,
      );
    });
    it('a compound cut removes more than either cut alone, and the result is a valid solid', () => {
      const miter = run([{ op: 'miter', end: 'end', angle: rad(30), axis: 'width' }]).part.volume;
      const both = run([{ op: 'compound', end: 'end', miter: rad(30), bevel: rad(20) }]);
      expect(both.skipped).toEqual([]);
      expect(both.part.volume).toBeLessThan(miter);
      expect(both.part.volume).toBeGreaterThan(0);
    });
    it('a zero angle changes nothing', () =>
      within(run([{ op: 'miter', end: 'end', angle: 0, axis: 'width' }]).part.volume, V));
    it('mitering both ends removes both wedges', () => {
      const r = run([
        { op: 'miter', end: 'start', angle: rad(45), axis: 'width' },
        { op: 'miter', end: 'end', angle: rad(-45), axis: 'width' },
      ]);
      within(r.part.volume, V - 2 * 0.5 * W * W * T);
    });
  });

  describe('slots', () => {
    it('a notch in the top face removes at-width × depth × full width', () => {
      within(
        run([{ op: 'notch', at: 200, width: 100, depth: 20, face: 'top' }]).part.volume,
        V - 100 * 20 * W,
      );
    });
    it('a dado in the bottom face is the same size', () => {
      within(
        run([{ op: 'dado', at: 400, width: 19, depth: 10, face: 'bottom' }]).part.volume,
        V - 19 * 10 * W,
      );
    });
    it('a rabbet along the edge runs the whole length', () => {
      within(
        run([{ op: 'rabbet', at: 0, width: 30, depth: 10, face: 'top' }]).part.volume,
        V - 30 * 10 * L,
      );
    });
    it('a notch in a side face spans the thickness', () => {
      within(
        run([{ op: 'notch', at: 100, width: 50, depth: 10, face: 'left' }]).part.volume,
        V - 50 * 10 * T,
      );
    });
    it('a notch at the end face cuts the end back', () => {
      within(
        run([{ op: 'notch', at: 20, width: 30, depth: 40, face: 'end' }]).part.volume,
        V - 40 * 30 * T,
      );
    });
    it('a cut that goes through leaves two pieces and is still valid', () => {
      const r = run([{ op: 'notch', at: 400, width: 100, depth: T, face: 'top' }]);
      within(r.part.volume, V - 100 * T * W);
      expect(r.skipped).toEqual([]);
    });
  });

  describe('holes', () => {
    const area = (d: number): number => Math.PI * (d / 2) ** 2;
    it('a through hole removes the cylinder through the thickness', () => {
      const r = run([{ op: 'hole', center: { x: 500, y: 0 }, face: 'top', diameter: 20 }]);
      within(r.part.volume, V - area(20) * T, 0.005);
    });
    it('a blind hole stops at its depth', () => {
      within(
        run([{ op: 'hole', center: { x: 500, y: 0 }, face: 'top', diameter: 20, depth: 20 }]).part
          .volume,
        V - area(20) * 20,
        0.005,
      );
    });
    it('from the bottom, the side and the end', () => {
      within(
        run([{ op: 'hole', center: { x: 500, y: 0 }, face: 'bottom', diameter: 10, depth: 15 }])
          .part.volume,
        V - area(10) * 15,
        0.01,
      );
      within(
        run([{ op: 'hole', center: { x: 500, y: 0 }, face: 'right', diameter: 10 }]).part.volume,
        V - area(10) * W,
        0.01,
      );
      within(
        run([{ op: 'hole', center: { x: 0, y: 0 }, face: 'end', diameter: 10, depth: 40 }]).part
          .volume,
        V - area(10) * 40,
        0.01,
      );
    });
    it('a hole on the side face is where the centre says (along the length, across the thickness)', () => {
      const r = run([{ op: 'hole', center: { x: 300, y: 10 }, face: 'left', diameter: 6 }]);
      // the hole's rim shows up as feature edges around x = 300, z = 10
      const e = r.part.featureEdges;
      let near = 0;
      for (let i = 0; i < e.length; i += 3)
        if (Math.abs(e[i]! - 300) < 4 && Math.abs(e[i + 2]! - 10) < 4) near++;
      expect(near).toBeGreaterThan(8);
    });
  });

  describe('shapes', () => {
    it('a birdsmouth removes a right triangle across the full width', () => {
      // plumb 45°, seat depth 20: legs 20 and 20/tan45° = 20 → ½·20·20 = 200 mm² × width
      within(
        run([{ op: 'birdsmouth', at: 300, seatDepth: 20, plumbAngle: rad(45) }]).part.volume,
        V - 200 * W,
        1e-3,
      );
    });
    it('a wedge takes a triangle off the chosen edge through the thickness', () => {
      // base 40 on the top (y+) edge, tip 30 deep: ½ · 40 · 30 = 600 mm² × the 50 thickness
      within(
        run([{ op: 'wedge', edge: 'y+', from: 200, to: 240, apexAt: 240, depth: 30 }]).part.volume,
        V - 600 * T,
        1e-3,
      );
      within(
        run([{ op: 'wedge', edge: 'y-', from: 240, to: 200, apexAt: 240, depth: 30 }]).part.volume,
        V - 600 * T,
        1e-3,
      );
    });
    it('a birdsmouth with an impossible angle is skipped, not guessed', () => {
      const r = run([{ op: 'birdsmouth', at: 300, seatDepth: 20, plumbAngle: 0 }]);
      expect(r.skipped).toHaveLength(1);
      expect(r.skipped[0]!.reason).toContain('plumb angle');
      within(r.part.volume, V);
      expect(r.part.pendingOps).toBe(1);
    });
    it('a taper narrows the board between two positions', () => {
      // 100 wide until x=200, narrowing to 40 by x=600, then 40: removed = both sides' trapezoid + rectangle, × thickness
      const removed = (((100 - 40) * (600 - 200)) / 2 + (100 - 40) * (L - 600)) * T;
      within(
        run([{ op: 'taper', from: 200, to: 600, startWidth: 100, endWidth: 40 }]).part.volume,
        V - removed,
        1e-3,
      );
    });
    it('a cut plane removes what its normal points to', () => {
      // keep x ≤ 400
      const r = run([
        { op: 'cutPlane', plane: { origin: { x: 400, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 } } },
      ]);
      within(r.part.volume, 400 * W * T);
      expect(r.part.bbox.max.x).toBeCloseTo(400, 3);
    });
    it('a cut plane at an angle trims a corner (trim a board against an angled one)', () => {
      const r = run([
        { op: 'cutPlane', plane: { origin: { x: 900, y: 0, z: 0 }, normal: { x: 1, y: 1, z: 0 } } },
      ]);
      expect(r.part.volume).toBeLessThan(V);
      expect(r.part.volume).toBeGreaterThan(V * 0.85);
    });
    it('a plane with no direction is skipped', () => {
      expect(
        run([
          { op: 'cutPlane', plane: { origin: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 } } },
        ]).skipped,
      ).toHaveLength(1);
    });
    it('stored solids are not supported yet and say so', () => {
      const r = run([{ op: 'subtractSolid', solidRef: 'X' }]);
      expect(r.skipped[0]!.reason).toContain('not supported');
    });
  });

  describe('combining', () => {
    it('several ops apply in order', () => {
      const r = run([
        { op: 'miter', end: 'end', angle: rad(45), axis: 'width' },
        { op: 'hole', center: { x: 100, y: 0 }, face: 'top', diameter: 10 },
        { op: 'notch', at: 400, width: 50, depth: 10, face: 'top' },
      ]);
      expect(r.applied).toBe(3);
      expect(r.skipped).toEqual([]);
      const expected = V - 0.5 * W * W * T - Math.PI * 25 * T - 50 * 10 * W;
      within(r.part.volume, expected, 0.005);
    });
    it('works on a sheet too: a hole through plywood', () => {
      const sheet = {
        id: 'test.sheet',
        kind: 'sheet',
        sheet: { width: 1220, length: 2440, thickness: 18, grain: 'length' },
      } as unknown as CatalogItem;
      const d: PartDims = {
        kind: 'sheet',
        outline: {
          outer: [
            { x: 0, y: 0 },
            { x: 1220, y: 0 },
            { x: 1220, y: 2440 },
            { x: 0, y: 2440 },
          ],
        },
      };
      const r = run(
        [{ op: 'hole', center: { x: 600, y: 1000 }, face: 'top', diameter: 100 }],
        d,
        sheet,
      );
      // (sheet centre lines are not at zero, so this hole is measured from the part's start and centre line: just check it removed a cylinder)
      expect(r.part.volume).toBeLessThan(1220 * 2440 * 18);
    });
    it('the result is a closed mesh with outward faces and the right bounds', () => {
      const r = run([{ op: 'notch', at: 200, width: 100, depth: 20, face: 'top' }]);
      expect(r.part.volume).toBeGreaterThan(0);
      expect(r.part.bbox.max.x).toBeCloseTo(L, 3);
      expect(r.part.mesh.indices.length % 3).toBe(0);
    });
    it('repeated runs do not leak or drift', () => {
      const first = run([{ op: 'hole', center: { x: 500, y: 0 }, face: 'top', diameter: 20 }]).part
        .volume;
      for (let i = 0; i < 200; i++)
        run([{ op: 'hole', center: { x: 500, y: 0 }, face: 'top', diameter: 20 }]);
      expect(
        run([{ op: 'hole', center: { x: 500, y: 0 }, face: 'top', diameter: 20 }]).part.volume,
      ).toBe(first);
    });
  });

  describe('benchmark', () => {
    it('an op part takes well under 2 ms on average once warm (budget generous for slow CI)', () => {
      const base = buildPartMesh({ catalogItemId: board.id, dims, ops: [] }, board)!;
      const ops: PartOp[] = [{ op: 'miter', end: 'end', angle: rad(45), axis: 'width' }];
      for (let i = 0; i < 20; i++) applyOps(wasm, base, { dims, ops });
      const n = 200;
      const clock = (globalThis as unknown as { performance: { now(): number } }).performance;
      const t0 = clock.now();
      for (let i = 0; i < n; i++) applyOps(wasm, base, { dims, ops });
      const ms = (clock.now() - t0) / n;
      // 0.2 ms measured locally for one miter on a box; the budget in the plan is 2 ms
      expect(ms).toBeLessThan(BENCH ? 2 : 50);
    });
  });
});

describe('mesh conversion', () => {
  it('round-trips a box through manifold', () => {
    const base = buildPartMesh({ catalogItemId: board.id, dims, ops: [] }, board)!;
    const solid = toManifold(wasm, base.mesh);
    expect(solid.status()).toBe('NoError');
    expect(solid.volume()).toBeCloseTo(V, 0);
    const back = fromManifold(solid);
    expect(back.indices.length / 3).toBe(12);
    solid.delete();
  });
});
