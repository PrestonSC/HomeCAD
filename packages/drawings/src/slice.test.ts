import { MeshBuilder, extrude, MAP_XY_Z, polygonArea } from '@homecad/geometry';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@homecad/core';
import { sliceAtZ } from './slice';

function tris(
  outline: { x: number; y: number }[],
  z0: number,
  h: number,
  holes: { x: number; y: number }[][] = [],
): Vec3[] {
  const b = new MeshBuilder();
  extrude(b, { outer: outline, holes }, h, MAP_XY_Z);
  const m = b.build();
  const out: Vec3[] = [];
  for (const i of m.indices)
    out.push({
      x: m.positions[i * 3]!,
      y: m.positions[i * 3 + 1]!,
      z: m.positions[i * 3 + 2]! + z0,
    });
  return out;
}
const rect = (x0: number, y0: number, x1: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

describe('sliceAtZ', () => {
  it('cuts a box into its footprint', () => {
    const polys = sliceAtZ(tris(rect(0, 0, 100, 50), 0, 200), 100);
    expect(polys).toHaveLength(1);
    expect(polygonArea(polys[0]!)).toBeCloseTo(5000, 0);
  });
  it('gives nothing above or below the solid', () => {
    const t = tris(rect(0, 0, 100, 50), 0, 200);
    expect(sliceAtZ(t, 300)).toEqual([]);
    expect(sliceAtZ(t, -5)).toEqual([]);
  });
  it('keeps a hole as a hole', () => {
    const polys = sliceAtZ(tris(rect(0, 0, 100, 100), 0, 50, [rect(40, 40, 60, 60).reverse()]), 25);
    expect(polys).toHaveLength(1);
    expect(polygonArea(polys[0]!)).toBeCloseTo(10000 - 400, 0);
  });
  it('is not fooled by a face lying exactly on the plane', () => {
    const polys = sliceAtZ(tris(rect(0, 0, 100, 50), 0, 200), 200);
    expect(polys.length === 0 || polygonArea(polys[0]!) > 0).toBe(true);
  });
});
