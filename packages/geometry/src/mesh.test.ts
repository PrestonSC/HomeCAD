import { bundledCatalogs } from '@homecad/catalog';
import type { CatalogItem, PartDims } from '@homecad/core';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildPartMesh } from './build-part-mesh';
import {
  featureEdges,
  MeshBuilder,
  meshArea,
  meshBounds,
  meshVolume,
  extrude,
  MAP_XY_Z,
} from './mesh';

const items = new Map<string, CatalogItem>(
  bundledCatalogs().flatMap((c) => c.items.map((i) => [i.id, i] as const)),
);
const item = (id: string): CatalogItem =>
  items.get(id) ??
  (() => {
    throw new Error(`no ${id}`);
  })();
const IN = 25.4;
const build = (id: string, dims: PartDims, ops: never[] = []) =>
  buildPartMesh({ catalogItemId: id, dims, ops }, item(id))!;

describe('a 2x4', () => {
  const two4 = [...items.values()].find(
    (i) => i.kind === 'linear' && i.profile?.type === 'rect' && i.nominal === '2x4',
  )!;
  const length = 92.625 * IN; // a precut stud, 92-5/8"
  const m = buildPartMesh(
    { catalogItemId: two4.id, dims: { kind: 'linear', length }, ops: [] },
    two4,
  )!;
  const p = two4.profile as { width: number; thickness: number };

  it('AC: volume is exact (well within 0.1%)', () => {
    const exact = p.width * p.thickness * length;
    expect(Math.abs(m.volume - exact) / exact).toBeLessThan(0.001);
  });
  it('has the bounding box of a board lying along +X', () => {
    expect(m.bbox.min.x).toBeCloseTo(0);
    expect(m.bbox.max.x).toBeCloseTo(length, 3);
    expect(m.bbox.max.y - m.bbox.min.y).toBeCloseTo(p.width, 4);
    expect(m.bbox.max.z - m.bbox.min.z).toBeCloseTo(p.thickness, 4);
    expect(m.bbox.min.y).toBeCloseTo(-p.width / 2, 4);
  });
  it('snapshot: 12 triangles, 36 vertices (three per triangle)', () => {
    expect(m.mesh.positions.length / 3).toBe(36);
    expect(m.mesh.indices.length / 3).toBe(12);
    expect(m.mesh.normals.length).toBe(m.mesh.positions.length);
  });
  it('face areas are the six faces of a box', () => {
    expect(m.faceAreas.top).toBeCloseTo(length * p.width, 1);
    expect(m.faceAreas.start).toBeCloseTo(p.width * p.thickness, 1);
    expect(Object.keys(m.faceAreas).sort()).toEqual([
      'bottom',
      'end',
      'left',
      'right',
      'start',
      'top',
    ]);
  });
  it('has 12 feature edges (a box)', () => expect(m.featureEdges.length / 6).toBe(12));
  it('is a closed, outward-facing solid: area = 2(wt + wL + tL)', () => {
    expect(meshArea(m.mesh)).toBeCloseTo(
      2 * (p.width * p.thickness + p.width * length + p.thickness * length),
      1,
    );
  });
});

describe('hash', () => {
  it('is stable, ignores nothing that matters, and changes with the length', () => {
    const a = build('lumber.spf.2x4', { kind: 'linear', length: 1000 });
    expect(build('lumber.spf.2x4', { kind: 'linear', length: 1000 }).geometryHash).toBe(
      a.geometryHash,
    );
    expect(build('lumber.spf.2x4', { kind: 'linear', length: 1001 }).geometryHash).not.toBe(
      a.geometryHash,
    );
  });
});

describe('other kinds', () => {
  it('a sheet covers its outline at its thickness', () => {
    const sheet = [...items.values()].find((i) => i.kind === 'sheet')!;
    const w = sheet.sheet!.width,
      l = sheet.sheet!.length,
      t = sheet.sheet!.thickness;
    const m = buildPartMesh(
      {
        catalogItemId: sheet.id,
        dims: {
          kind: 'sheet',
          outline: {
            outer: [
              { x: 0, y: 0 },
              { x: w, y: 0 },
              { x: w, y: l },
              { x: 0, y: l },
            ],
          },
        },
        ops: [],
      },
      sheet,
    )!;
    expect(Math.abs(m.volume - w * l * t) / (w * l * t)).toBeLessThan(1e-6);
    expect(m.bbox.max.z).toBeCloseTo(t, 4);
    expect(Math.abs(m.faceAreas.top! - w * l) / (w * l)).toBeLessThan(1e-6);
  });
  it('a sheet with a hole has less volume and more edges', () => {
    const sheet = [...items.values()].find((i) => i.kind === 'sheet')!;
    const outer = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
      { x: 0, y: 1000 },
    ];
    const hole = [
      { x: 400, y: 400 },
      { x: 400, y: 600 },
      { x: 600, y: 600 },
      { x: 600, y: 400 },
    ];
    const t = sheet.sheet!.thickness;
    const m = buildPartMesh(
      {
        catalogItemId: sheet.id,
        dims: { kind: 'sheet', outline: { outer, holes: [hole] } },
        ops: [],
      },
      sheet,
    )!;
    expect(m.volume).toBeCloseTo((1000 * 1000 - 200 * 200) * t, 0);
    expect(m.featureEdges.length / 6).toBe(24); // 12 on the outside, 12 around the hole
  });
  it('a brick is its box, bottom-centred', () => {
    const brick = item('masonry.brick.modular');
    const m = build(brick.id, { kind: 'unit' });
    const s = brick.unit!.size;
    expect(Math.abs(m.volume - s.x * s.y * s.z) / (s.x * s.y * s.z)).toBeLessThan(1e-6);
    expect(m.bbox.min.z).toBeCloseTo(0);
    expect(m.bbox.min.x).toBeCloseTo(-s.x / 2, 4);
  });
  it('a concrete block is hollow: two cores straight through, between its shells and web', () => {
    const cmu = item('masonry.cmu.8x8x16');
    const s = cmu.unit!.size;
    const h = cmu.unit!.hollow!;
    const m = build(cmu.id, { kind: 'unit' });
    const coreLen = (s.x - 2 * h.endShell - h.web) / 2;
    const cores = 2 * coreLen * (s.y - 2 * h.faceShell) * s.z;
    expect(m.volume).toBeCloseTo(s.x * s.y * s.z - cores, -1);
    // about 48% solid: a real 8 inch block is a little over half
    expect(m.volume / (s.x * s.y * s.z)).toBeGreaterThan(0.45);
    expect(m.volume / (s.x * s.y * s.z)).toBeLessThan(0.6);
    // its outside is still the block, bottom-centred
    expect(m.bbox.min.x).toBeCloseTo(-s.x / 2, 4);
    expect(m.bbox.max.x).toBeCloseTo(s.x / 2, 4);
    expect(m.bbox.min.z).toBeCloseTo(0);
    expect(m.bbox.max.z).toBeCloseTo(s.z, 4);
    // the half block has one core
    const half = item('masonry.cmu.8x8x8-half');
    const hm = build(half.id, { kind: 'unit' });
    const hs = half.unit!.size;
    const hh = half.unit!.hollow!;
    expect(hh.cores).toBe(1);
    expect(hm.volume).toBeCloseTo(
      hs.x * hs.y * hs.z - (hs.x - 2 * hh.endShell) * (hs.y - 2 * hh.faceShell) * hs.z,
      -1,
    );
  });
  it('a cut brick is its outline at the brick height', () => {
    const brick = item('masonry.brick.modular');
    const outline = {
      outer: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 0, y: 50 },
      ],
    };
    const m = buildPartMesh(
      { catalogItemId: brick.id, dims: { kind: 'cutUnit', outline }, ops: [] },
      brick,
    )!;
    expect(m.volume).toBeCloseTo(2500 * brick.unit!.size.z, 1);
  });
  it('a round post is a many-sided prism inside its circle', () => {
    const round = [...items.values()].find(
      (i) => i.kind === 'linear' && i.profile?.type === 'round' && !i.profile.wall,
    );
    if (!round) return;
    const m = buildPartMesh(
      { catalogItemId: round.id, dims: { kind: 'linear', length: 1000 }, ops: [] },
      round,
    )!;
    const r = (round.profile as { diameter: number }).diameter / 2;
    expect(m.volume).toBeLessThanOrEqual(Math.PI * r * r * 1000 + 1e-6);
    expect(m.volume).toBeGreaterThan(Math.PI * r * r * 1000 * 0.97);
  });
  it('a screw fits its size box, with a head wider than the shank', () => {
    const screw = [...items.values()].find((i) => i.unit?.shape === 'fastener')!;
    const m = buildPartMesh({ catalogItemId: screw.id, dims: { kind: 'unit' }, ops: [] }, screw)!;
    expect(m.bbox.max.z).toBeCloseTo(screw.unit!.size.z, 3);
    expect(m.bbox.max.x).toBeLessThanOrEqual(screw.unit!.size.x / 2 + 1e-6);
    expect(m.volume).toBeGreaterThan(0);
  });
  it('bulk and coverage are not solids', () => {
    expect(
      buildPartMesh(
        {
          catalogItemId: 'x',
          dims: { kind: 'bulk', volume: { mode: 'explicit', mm3: 5 } },
          ops: [],
        },
        undefined,
      ),
    ).toBeNull();
    expect(
      buildPartMesh(
        { catalogItemId: 'x', dims: { kind: 'coverage', area: 5 }, ops: [] },
        undefined,
      ),
    ).toBeNull();
  });
  it('an unknown item is a placeholder cube; pending ops are counted', () => {
    const m = buildPartMesh(
      {
        catalogItemId: 'x',
        dims: { kind: 'unit' },
        ops: [{ op: 'hole', center: { x: 1, y: 1 }, face: 'top', diameter: 5 }],
      },
      undefined,
    )!;
    expect(m.bbox.max.z).toBe(100);
    expect(m.pendingOps).toBe(1);
  });
  it('a fixture model is flagged as approximated', () => {
    const fixture = {
      ...item('masonry.brick.modular'),
      unit: { ...item('masonry.brick.modular').unit!, shape: 'mesh' as const },
    };
    expect(
      buildPartMesh({ catalogItemId: fixture.id, dims: { kind: 'unit' }, ops: [] }, fixture)!
        .approximated,
    ).toContain('bounding box');
  });
});

describe('mesh utilities', () => {
  it('extruding any simple polygon gives a closed solid whose volume is area × depth', () => {
    const poly = fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 3, maxLength: 12 });
    fc.assert(
      fc.property(poly, fc.integer({ min: 1, max: 50 }), (radii, depth) => {
        // a star-shaped polygon (always simple): one point per angle step at a random radius
        const ring = radii.map((r, i) => ({
          x: r * Math.cos((2 * Math.PI * i) / radii.length),
          y: r * Math.sin((2 * Math.PI * i) / radii.length),
        }));
        const b = new MeshBuilder();
        extrude(b, { outer: ring }, depth, MAP_XY_Z);
        const m = b.build();
        let area = 0;
        for (let i = 0; i < ring.length; i++) {
          const p = ring[i]!,
            q = ring[(i + 1) % ring.length]!;
          area += p.x * q.y - q.x * p.y;
        }
        expect(meshVolume(m)).toBeCloseTo((Math.abs(area) / 2) * depth, 1);
      }),
      { numRuns: 100 },
    );
  });
  it('an empty mesh has zero size', () => {
    const m = new MeshBuilder().build();
    expect(meshBounds(m).max).toEqual({ x: 0, y: 0, z: 0 });
    expect(meshVolume(m)).toBe(0);
    expect(featureEdges(m)).toHaveLength(0);
  });
  it('smooth surfaces have no feature edges along their sides', () => {
    const b = new MeshBuilder();
    const ring = Array.from({ length: 64 }, (_, i) => ({
      x: 10 * Math.cos((2 * Math.PI * i) / 64),
      y: 10 * Math.sin((2 * Math.PI * i) / 64),
    }));
    extrude(b, { outer: ring }, 20, MAP_XY_Z);
    // only the two circular rims, not the 64 vertical seams
    expect(featureEdges(b.build()).length / 6).toBe(128);
  });
  it('an open surface reports its boundary', () => {
    const b = new MeshBuilder();
    b.triangle({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    expect(featureEdges(b.build()).length / 6).toBe(3);
  });
  it('ignores zero-area triangles', () => {
    const b = new MeshBuilder();
    b.triangle({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 2, y: 0, z: 0 });
    expect(b.vertexCount).toBe(0);
  });
});
