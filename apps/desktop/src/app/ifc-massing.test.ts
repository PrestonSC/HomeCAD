import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createEmptyProject, createIdGenerator } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { convexHull, massingFromIfc, minRect } from './ifc-massing';
import { readIfc } from './ifc-read';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });
const doc = () => createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' });

describe('footprint geometry', () => {
  it('the hull of a square with points inside is the square', () => {
    const h = convexHull([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
      { x: 0, y: 4 },
      { x: 2, y: 2 },
      { x: 1, y: 3 },
    ]);
    expect(h).toHaveLength(4);
  });
  it('the smallest rectangle of a turned wall finds its length, thickness and angle', () => {
    const a = Math.PI / 6;
    const pts = [
      [0, -50],
      [3000, -50],
      [3000, 50],
      [0, 50],
    ].map(([x, y]) => ({
      x: x! * Math.cos(a) - y! * Math.sin(a),
      y: x! * Math.sin(a) + y! * Math.cos(a),
    }));
    const r = minRect(convexHull(pts));
    expect(r.long).toBeCloseTo(3000, 3);
    expect(r.short).toBeCloseTo(100, 3);
    expect(Math.cos(r.angle - a)).toBeCloseTo(1, 6);
  });
});

describe('the sample IFC house', () => {
  const file = fileURLToPath(new URL('../../../../examples/sample-house.ifc', import.meta.url));
  it('is read as four walls and a slab, in metres, Z up', async () => {
    const read = await readIfc(new Uint8Array(readFileSync(file)));
    expect(read.elements.filter((e) => e.kind === 'wall')).toHaveLength(4);
    expect(read.elements.filter((e) => e.kind === 'slab')).toHaveLength(1);
    const slab = read.elements.find((e) => e.kind === 'slab')!;
    const ys = slab.points.filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBeCloseTo(8, 3);
  });
  it('becomes massing walls and a slab in millimetres, standing where the model puts them', async () => {
    const read = await readIfc(new Uint8Array(readFileSync(file)));
    const made = massingFromIfc(read.elements, doc(), ids);
    expect(made.walls).toBe(4);
    expect(made.slabs).toBe(1);
    const walls = made.assemblies.filter((a) => a.type === 'wall');
    const lengths = walls
      .map((w) => Math.round(w.params['length'] as number))
      .sort((a, b) => a - b);
    expect(lengths).toEqual([8000, 8000, 10000, 10000]);
    expect(walls.every((w) => Math.abs((w.params['height'] as number) - 2700) < 1)).toBe(true);
    expect(walls.every((w) => w.lod === 'massing')).toBe(true);
    const slab = made.assemblies.find((a) => a.type === 'slab')!;
    expect(slab.params['thickness']).toBeCloseTo(200, 0);
    expect(slab.placement.position.z).toBeCloseTo(-200, 0);
  });
});
