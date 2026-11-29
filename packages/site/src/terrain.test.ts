import { describe, expect, it } from 'vitest';
import { contoursOf, createTerrain } from './terrain';

const plane = (x: number, y: number) => 2 * x + 3 * y + 5;
const grid = (n: number, step: number, f: (x: number, y: number) => number) => {
  const pts = [];
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) pts.push({ x: i * step, y: j * step, z: f(i * step, j * step) });
  return pts;
};

describe('terrain', () => {
  it('flat and planar terrains answer exactly, with normals and slopes', () => {
    const flat = createTerrain({ kind: 'flat', elevation: 120 });
    expect(flat.elevationAt(5, 9)).toBe(120);
    expect(flat.slopeAt(0, 0)).toBe(0);
    expect(flat.normalAt(0, 0)).toEqual({ x: -0, y: -0, z: 1 });
    const p = createTerrain({
      kind: 'plane',
      origin: { x: 100, y: 0, z: 1000 },
      slopeX: 0.1,
      slopeY: -0.05,
    });
    expect(p.elevationAt(100, 0)).toBe(1000);
    expect(p.elevationAt(1100, 2000)).toBeCloseTo(1000 + 100 - 100, 9);
    expect(p.slopeAt(0, 0)).toBeCloseTo(Math.hypot(0.1, 0.05), 9);
    const n = p.normalAt(0, 0);
    expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 9);
    expect(n.x).toBeLessThan(0); // the ground rises toward +x, so the normal leans back toward -x
  });

  it("a TIN of points on a plane gives the plane's elevation everywhere inside", () => {
    const t = createTerrain({ kind: 'tin', points: grid(6, 1000, plane) });
    for (const [x, y] of [
      [0, 0],
      [500, 500],
      [1234, 4321],
      [5999, 10],
      [3000, 3000],
    ] as const)
      expect(t.elevationAt(x, y)).toBeCloseTo(plane(x, y), 6);
    expect(t.slopeAt(2500, 2500)).toBeCloseTo(Math.hypot(2, 3), 6);
    const n = t.normalAt(2500, 2500);
    expect(n.z).toBeCloseTo(1 / Math.hypot(2, 3, 1), 6);
  });

  it('outside the survey the height is that of the nearest point', () => {
    const t = createTerrain({ kind: 'tin', points: grid(2, 1000, plane) });
    expect(t.elevationAt(-5000, 0)).toBe(plane(0, 0));
    expect(t.elevationAt(9000, 2000)).toBe(plane(2000, 2000));
  });

  it('a boundary leaves out the triangles beyond it', () => {
    const t = createTerrain({
      kind: 'tin',
      points: grid(4, 1000, plane),
      boundary: [
        { x: 0, y: 0 },
        { x: 2000, y: 0 },
        { x: 2000, y: 2000 },
        { x: 0, y: 2000 },
      ],
    });
    expect(t.mesh().indices.length / 3).toBeLessThan(2 * 16);
    expect(t.mesh().indices.length / 3).toBeGreaterThanOrEqual(8);
  });

  it('breaklines add points along a ridge so the surface follows it', () => {
    const base = grid(4, 1000, () => 0);
    const without = createTerrain({ kind: 'tin', points: base });
    const ridge = [
      { x: 0, y: 2000, z: 800 },
      { x: 4000, y: 2000, z: 800 },
    ];
    const withRidge = createTerrain({ kind: 'tin', points: base, breaklines: [ridge] });
    expect(without.elevationAt(2000, 2000)).toBe(0);
    // the ridge is sampled every 500 mm, so its sample points are exact and the ground between them is close
    expect(withRidge.elevationAt(1500, 2000)).toBeCloseTo(800, 6);
    expect(withRidge.elevationAt(1700, 2000)).toBeGreaterThan(400);
    expect(withRidge.elevationAt(1700, 1000)).toBeLessThan(800);
  });

  it('profiles along a path', () => {
    const t = createTerrain({ kind: 'tin', points: grid(4, 1000, plane) });
    const prof = t.profileAlong(
      [
        { x: 0, y: 0 },
        { x: 3000, y: 0 },
      ],
      1000,
    );
    expect(prof.map((p) => p.s)).toEqual([0, 1000, 2000, 3000]);
    expect(prof.map((p) => p.z)).toEqual([5, 2005, 4005, 6005].map((v) => expect.closeTo(v, 6)));
    const bent = t.profileAlong(
      [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
        { x: 1000, y: 1000 },
      ],
      500,
    );
    expect(bent.at(-1)!.s).toBe(2000);
    expect(bent).toHaveLength(5);
  });

  it('contours: a plane has one straight line per level; a cone has rings', () => {
    const t = createTerrain({ kind: 'tin', points: grid(10, 1000, (x, y) => (x + y) / 10) });
    const lines = t.contours(100);
    // heights run 0 to 2000; the levels at the two corners touch the surface at one point and make no line
    expect(lines.map((l) => l.elevation)).toEqual(
      Array.from({ length: 19 }, (_, i) => (i + 1) * 100),
    );
    const mid = lines.find((l) => l.elevation === 1000)!;
    for (const [a, b] of mid.segments) {
      expect(a.x + a.y).toBeCloseTo(10000, 3);
      expect(b.x + b.y).toBeCloseTo(10000, 3);
    }
    expect(() => t.contours(0)).toThrow();
    expect(t.heightRange()).toEqual({ min: 0, max: 2000 });
  });

  it('contours of a planar terrain over a given area', () => {
    const t = createTerrain({
      kind: 'plane',
      origin: { x: 0, y: 0, z: 0 },
      slopeX: 0.1,
      slopeY: 0,
    });
    const lines = t.contours(500, { x0: 0, y0: 0, x1: 10000, y1: 1000 });
    expect(lines.map((l) => l.elevation)).toEqual([500, 1000]); // level 0 is a single point at the corner; 1000 runs along the far edge

    expect(lines.some((l) => l.elevation === 500)).toBe(true);
  });

  it('contoursOf keeps a level at a vertex from making empty lines', () => {
    const mesh = {
      positions: new Float32Array([0, 0, 0, 10, 0, 10, 0, 10, 10]),
      indices: new Uint32Array([0, 1, 2]),
    };
    for (const l of contoursOf(mesh, 5))
      for (const [a, b] of l.segments) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0);
  });

  it('handles 5,000 points: every survey point is answered with its own height', () => {
    const pts = grid(70, 100, (x, y) => Math.sin(x / 700) * 300 + y / 20);
    const t = createTerrain({ kind: 'tin', points: pts });
    for (let i = 0; i < pts.length; i += 97)
      expect(t.elevationAt(pts[i]!.x, pts[i]!.y)).toBeCloseTo(pts[i]!.z, 6);
  });
});
