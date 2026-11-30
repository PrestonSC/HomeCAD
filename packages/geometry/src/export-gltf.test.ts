import type { CatalogItem, Part } from '@homecad/core';
import { TRANSFORM_IDENTITY } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { exportGlb, exportStl } from './export-gltf';
import { resolvePart } from './resolved-part';

const item = {
  id: 't.stud',
  kind: 'linear',
  category: 'lumber',
  profile: { type: 'rect', width: 100, thickness: 50 },
  appearance: { color: '#c8a56a', roughness: 0.8 },
} as unknown as CatalogItem;
const lookup = (id: string) => (id === item.id ? item : undefined);
const part = (id: string, x: number, z = 0): Part =>
  ({
    id,
    phaseCreatedId: 'p',
    catalogItemId: item.id,
    transform: { ...TRANSFORM_IDENTITY, position: { x, y: 0, z } },
    dims: { kind: 'linear', length: 1000 },
    ops: [],
  }) as Part;
const resolved = [part('a', 0), part('b', 2000), part('c', 4000, 3000)].map((p) =>
  resolvePart(p, item),
);

function readGlb(bytes: Uint8Array) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(String.fromCharCode(...bytes.subarray(20, 20 + jsonLen)));
  const binLen = dv.getUint32(20 + jsonLen, true);
  return {
    dv,
    json,
    jsonLen,
    binLen,
    total: dv.getUint32(8, true),
    magic: dv.getUint32(0, true),
    version: dv.getUint32(4, true),
    binType: dv.getUint32(24 + jsonLen, true),
  };
}

describe('exportGlb', () => {
  const { bytes, stats } = exportGlb(resolved, lookup);
  const g = readGlb(bytes);
  it('is a well-formed GLB: header, JSON chunk, BIN chunk, lengths that add up', () => {
    expect(g.magic).toBe(0x46546c67);
    expect(g.version).toBe(2);
    expect(g.total).toBe(bytes.byteLength);
    expect(g.jsonLen % 4).toBe(0);
    expect(g.binLen % 4).toBe(0);
    expect(g.binType).toBe(0x004e4942);
    expect(12 + 8 + g.jsonLen + 8 + g.binLen).toBe(bytes.byteLength);
    expect(g.json.buffers[0].byteLength).toBe(g.binLen);
  });
  it('three identical studs share one mesh and are three nodes under a root', () => {
    expect(stats).toMatchObject({ parts: 3, meshes: 1, skipped: 0 });
    expect(g.json.meshes).toHaveLength(1);
    expect(g.json.nodes).toHaveLength(4);
    expect(g.json.nodes[0].children).toEqual([1, 2, 3]);
    expect(g.json.materials).toHaveLength(1);
  });
  it('the root turns Z up to Y up and millimetres to metres', () => {
    const root = g.json.nodes[0];
    expect(root.scale).toEqual([0.001, 0.001, 0.001]);
    // apply the root to a point 3000 mm up (z) and 2000 mm along (x): it must land 3 m up in y, 2 m along in x
    const [qx, , , qw] = root.rotation as number[];
    expect(qx).toBeCloseTo(-Math.SQRT1_2);
    expect(qw).toBeCloseTo(Math.SQRT1_2);
    // quarter turn about x by −90°: (x, y, z) → (x, z, −y)
    const rot = (v: number[]): number[] => [v[0]!, v[2]!, -v[1]!];
    expect(rot([2000, 0, 3000]).map((n) => n * 0.001)).toEqual([2, 3, -0]);
  });
  it('the mesh bounds are the stud’s: 1000 long, 100 wide, 50 thick, with min and max given', () => {
    const acc = g.json.accessors[0];
    const size = acc.max.map((m: number, i: number) => m - acc.min[i]);
    expect(size.map((n: number) => Math.round(n)).sort((a: number, b: number) => a - b)).toEqual([
      50, 100, 1000,
    ]);
    expect(acc.count).toBeGreaterThan(0);
  });
  it('each node carries its part’s place, in millimetres', () => {
    expect(g.json.nodes[3].matrix[12]).toBe(4000);
    expect(g.json.nodes[3].matrix[14]).toBe(3000);
  });
  it('colours are linear', () => {
    const c = g.json.materials[0].pbrMetallicRoughness.baseColorFactor;
    expect(c[0]).toBeCloseTo(0.578, 2); // 0xc8 → 0.578 linear
    expect(g.json.materials[0].pbrMetallicRoughness.roughnessFactor).toBe(0.8);
  });
  it('leaves out parts that are not drawn', () => {
    const hidden = { ...resolved[0]!, drawn: false };
    expect(exportGlb([hidden, resolved[1]!], lookup).stats).toMatchObject({ parts: 1, skipped: 1 });
  });
});

describe('exportStl', () => {
  const { bytes, triangles } = exportStl(resolved, lookup);
  it('writes 12 triangles for each stud box, 50 bytes each', () => {
    expect(triangles).toBe(36);
    expect(bytes.byteLength).toBe(84 + 36 * 50);
    expect(new DataView(bytes.buffer).getUint32(80, true)).toBe(36);
  });
  it('is in world millimetres, Z up: the third stud’s highest point is 3000 + its height', () => {
    const dv = new DataView(bytes.buffer);
    let zmax = -Infinity;
    let xmax = -Infinity;
    for (let t = 0; t < 36; t++)
      for (let v = 0; v < 3; v++) {
        const o = 84 + t * 50 + 12 + v * 12;
        xmax = Math.max(xmax, dv.getFloat32(o, true));
        zmax = Math.max(zmax, dv.getFloat32(o + 8, true));
      }
    expect(xmax).toBeCloseTo(5000, 0); // x 4000 + the 1000 long stud
    expect(zmax).toBeGreaterThan(3000);
  });
});
