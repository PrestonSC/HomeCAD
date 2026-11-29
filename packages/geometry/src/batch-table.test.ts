import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BatchTable, batchKeyOf, GROWTH } from './batch-table';
import type { ResolvedPart } from './resolved-part';

const box = { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } };

function part(id: string, o: { hash?: string; color?: string; x?: number } = {}): ResolvedPart {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  m[12] = o.x ?? 0;
  const color = o.color ?? '#aaaaaa';
  return {
    id,
    source: 'explicit',
    catalogItemId: 'x.y',
    worldTransform: m,
    dims: { kind: 'unit' },
    ops: [],
    geometryHash: o.hash ?? 'h1',
    materialKey: color,
    color,
    roughness: 0.8,
    metalness: 0,
    drawn: true,
    localBounds: box,
    bbox: box,
    phaseCreatedId: 'p',
    phaseDemolishedId: null,
    optionId: null,
  };
}
const many = (n: number, from = 0, o: Parameters<typeof part>[1] = {}): ResolvedPart[] =>
  Array.from({ length: n }, (_, i) => part(`p${from + i}`, { x: from + i, ...o }));

/** Every invariant a consumer relies on. */
function check(t: BatchTable, expected: readonly ResolvedPart[]): void {
  expect(t.partCount).toBe(expected.length);
  let total = 0;
  for (const b of t.batches.values()) {
    expect(b.count).toBeGreaterThan(0);
    expect(b.ids.length).toBe(b.count);
    expect(b.capacity).toBeGreaterThanOrEqual(b.count);
    expect(b.matrices.length).toBe(b.capacity * 16);
    total += b.count;
  }
  expect(total).toBe(expected.length);
  for (const p of expected) {
    const at = t.locate(p.id);
    expect(at, p.id).toBeDefined();
    expect(at!.batch.key).toBe(batchKeyOf(p));
    expect(at!.batch.ids[at!.index]).toBe(p.id);
    expect(at!.batch.matrices[at!.index * 16 + 12]).toBe(Math.fround(p.worldTransform[12]!));
  }
}

describe('BatchTable', () => {
  it('groups parts by geometry and material', () => {
    const t = new BatchTable();
    t.sync([part('a'), part('b'), part('c', { hash: 'h2' }), part('d', { color: '#ff0000' })]);
    expect(t.batches.size).toBe(3);
    expect(t.locate('a')!.batch).toBe(t.locate('b')!.batch);
    expect(t.locate('a')!.batch).not.toBe(t.locate('c')!.batch);
  });

  it('syncing the same parts again does nothing', () => {
    const t = new BatchTable();
    const parts = many(100);
    t.sync(parts);
    const again = t.sync(parts);
    expect(again).toMatchObject({
      added: 0,
      removed: 0,
      moved: 0,
      unchanged: 100,
      matricesWritten: 0,
    });
  });

  it('an equal-valued copy of a part is detected as unchanged without a write', () => {
    const t = new BatchTable();
    t.sync([part('a', { x: 5 })]);
    const s = t.sync([part('a', { x: 5 })]);
    expect(s).toMatchObject({ unchanged: 1, moved: 0, matricesWritten: 0 });
  });

  it('moving a part writes exactly one matrix and marks only its slot dirty', () => {
    const t = new BatchTable();
    t.sync(many(50));
    for (const b of t.batches.values()) t.clearDirty(b);
    const s = t.sync([...many(50).slice(0, 10), part('p10', { x: 999 }), ...many(39, 11)]);
    expect(s).toMatchObject({ moved: 1, matricesWritten: 1, added: 0, removed: 0 });
    const b = t.locate('p10')!;
    expect(b.batch.dirtyStart).toBe(b.index);
    expect(b.batch.dirtyEnd).toBe(b.index + 1);
    expect(b.batch.matrices[b.index * 16 + 12]).toBe(999);
  });

  it('changing a part to another shape moves it between batches', () => {
    const t = new BatchTable();
    t.sync([part('a'), part('b')]);
    const s = t.sync([part('a'), part('b', { hash: 'h9' })]);
    expect(s.rebatched).toBe(1);
    expect(t.batches.size).toBe(2);
    check(t, [part('a'), part('b', { hash: 'h9' })]);
  });

  it('an emptied batch is dropped', () => {
    const t = new BatchTable();
    t.sync([part('a', { hash: 'x' }), part('b')]);
    const s = t.sync([part('b')]);
    expect(s.removedBatches).toBe(1);
    expect(t.batches.size).toBe(1);
  });

  it('removal fills the hole with the last instance', () => {
    const t = new BatchTable();
    const all = many(5);
    t.sync(all);
    t.sync(all.filter((p) => p.id !== 'p1'));
    expect(t.locate('p4')!.index).toBe(1);
    check(
      t,
      all.filter((p) => p.id !== 'p1'),
    );
  });

  it('grows by 1.5× only when full, and keeps existing matrices', () => {
    const t = new BatchTable();
    t.sync(many(16));
    const b = t.locate('p0')!.batch;
    expect(b.capacity).toBe(16);
    const gen = b.generation;
    const s = t.sync(many(17));
    expect(s.reallocatedBatches).toBe(1);
    expect(b.capacity).toBe(Math.ceil(16 * GROWTH));
    expect(b.generation).toBe(gen + 1);
    check(t, many(17));
  });

  it('PERF/AC: adding then removing 1,000 parts to a 10,000-part scene never rebuilds the existing ones', () => {
    const t = new BatchTable();
    const base = many(10_000);
    t.sync(base);
    const grown = [...base, ...many(1000, 10_000)];
    const add = t.sync(grown);
    expect(add).toMatchObject({
      added: 1000,
      unchanged: 10_000,
      moved: 0,
      removed: 0,
      createdBatches: 0,
    });
    expect(add.matricesWritten).toBe(1000); // not 11,000
    check(t, grown);

    for (const b of t.batches.values()) t.clearDirty(b);
    const rem = t.sync(base);
    expect(rem).toMatchObject({ removed: 1000, added: 0, unchanged: 10_000, moved: 0 });
    // removals from the tail need no copying at all
    expect(rem.matricesWritten).toBe(0);
    check(t, base);
  });

  it('removing from the front writes at most one matrix per removed part', () => {
    const t = new BatchTable();
    const base = many(5000);
    t.sync(base);
    const s = t.sync(base.slice(1000));
    expect(s.removed).toBe(1000);
    expect(s.matricesWritten).toBeLessThanOrEqual(1000);
    check(t, base.slice(1000));
  });

  it('property: any sequence of syncs leaves a consistent table', () => {
    const op = fc.record({
      ids: fc.uniqueArray(fc.integer({ min: 0, max: 40 }), { maxLength: 30 }),
      hashes: fc.array(fc.constantFrom('h1', 'h2', 'h3'), { minLength: 41, maxLength: 41 }),
      xs: fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 41, maxLength: 41 }),
    });
    fc.assert(
      fc.property(fc.array(op, { minLength: 1, maxLength: 8 }), (steps) => {
        const t = new BatchTable();
        for (const s of steps) {
          const parts = s.ids.map((i) => part(`p${i}`, { hash: s.hashes[i]!, x: s.xs[i]! }));
          t.sync(parts);
          check(t, parts);
        }
      }),
      { numRuns: 300 },
    );
  });
});
