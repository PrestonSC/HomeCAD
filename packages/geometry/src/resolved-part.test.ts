import { createEmptyProject, createIdGenerator, type CatalogItem, type Part } from '@homecad/core';
import { bundledCatalogs } from '@homecad/catalog';
import { describe, expect, it } from 'vitest';
import { geometryHashOf, PartsDerivation, resolvePart, unionBounds } from './resolved-part';

const items = new Map<string, CatalogItem>(
  bundledCatalogs().flatMap((c) => c.items.map((i) => [i.id, i] as const)),
);
const lookup = (id: string): CatalogItem | undefined => items.get(id);
const first = (kind: CatalogItem['kind']): CatalogItem =>
  // the first of its kind that is drawn (some units are modelled by their assembly and tagged not to be drawn as blocks)
  [...items.values()].find((i) => i.kind === kind && !i.tags?.includes('nodraw'))!;

const ids = createIdGenerator({ now: () => 1, random: () => 0.5 });
const doc = createEmptyProject({ name: 't', ids, now: '2026-11-29T00:00:00Z' });
const phase = doc.phases[0]!.id;

const mk = (id: string, item: CatalogItem, dims: Part['dims'], x = 0): Part => ({
  id,
  phaseCreatedId: phase,
  catalogItemId: item.id,
  transform: { position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
  dims,
  ops: [],
});

describe('resolvePart', () => {
  it('a linear part runs along +X with the catalog profile', () => {
    const item = [...items.values()].find(
      (i) => i.kind === 'linear' && i.profile?.type === 'rect',
    )!;
    const p = resolvePart(mk('a', item, { kind: 'linear', length: 2438.4 }), item)!;
    const prof = item.profile as { width: number; thickness: number };
    expect(p.localBounds.max.x).toBeCloseTo(2438.4);
    expect(p.localBounds.max.y - p.localBounds.min.y).toBeCloseTo(prof.width);
    expect(p.localBounds.max.z - p.localBounds.min.z).toBeCloseTo(prof.thickness);
  });

  it('a rip overrides the profile', () => {
    const item = [...items.values()].find(
      (i) => i.kind === 'linear' && i.profile?.type === 'rect',
    )!;
    const p = resolvePart(mk('a', item, { kind: 'linear', length: 1000, ripWidth: 50 }), item)!;
    expect(p.localBounds.max.y - p.localBounds.min.y).toBeCloseTo(50);
  });

  it('a sheet covers its outline and has the catalog thickness', () => {
    const item = first('sheet');
    const outline = {
      outer: [
        { x: 0, y: 0 },
        { x: 1219.2, y: 0 },
        { x: 1219.2, y: 2438.4 },
        { x: 0, y: 2438.4 },
      ],
    };
    const p = resolvePart(mk('s', item, { kind: 'sheet', outline }), item)!;
    expect(p.localBounds.max.x).toBeCloseTo(1219.2);
    expect(p.localBounds.max.y).toBeCloseTo(2438.4);
    expect(p.localBounds.max.z).toBeCloseTo(item.sheet!.thickness);
  });

  it('world bbox follows the transform', () => {
    const item = first('unit');
    const p = resolvePart(mk('u', item, { kind: 'unit' }, 5000), item)!;
    expect(p.bbox.min.x).toBeGreaterThan(4000);
    expect(p.worldTransform[12]).toBe(5000);
  });

  it('bulk and coverage are measured, not drawn: they resolve, but with nothing to show', () => {
    const bulk = resolvePart(
      mk('b', first('bulk'), { kind: 'bulk', volume: { mode: 'explicit', mm3: 1 } }),
      first('bulk'),
    );
    const cover = resolvePart(
      mk('c', first('coverage'), { kind: 'coverage', area: 1 }),
      first('coverage'),
    );
    expect(bulk.drawn).toBe(false);
    expect(cover.drawn).toBe(false);
    expect(resolvePart(mk('u', first('unit'), { kind: 'unit' }), first('unit')).drawn).toBe(true);
  });

  it('an unknown catalog item still shows as a placeholder box', () => {
    const p = resolvePart(mk('x', first('unit'), { kind: 'unit' }), undefined)!;
    expect(p.localBounds.max.z).toBe(100);
  });

  it('geometry hash ignores placement and variant, not dims or ops', () => {
    const item = first('unit');
    const a = resolvePart(mk('a', item, { kind: 'unit' }, 0), item)!;
    const b = resolvePart({ ...mk('b', item, { kind: 'unit' }, 900), variantId: 'zz' }, item)!;
    expect(a.geometryHash).toBe(b.geometryHash);
    expect(a.materialKey).toBe(b.materialKey);
    expect(geometryHashOf('i', { kind: 'linear', length: 1 }, [])).not.toBe(
      geometryHashOf('i', { kind: 'linear', length: 2 }, []),
    );
    expect(geometryHashOf('i', { kind: 'unit' }, [])).toBe(
      geometryHashOf('i', { kind: 'unit' }, []),
    );
  });
});

describe('PartsDerivation', () => {
  it('reuses the result for parts that did not change', () => {
    const item = first('unit');
    const p1 = mk('p1', item, { kind: 'unit' });
    const p2 = mk('p2', item, { kind: 'unit' }, 100);
    const d = new PartsDerivation();
    const a = d.resolve({ parts: { p1, p2 } }, lookup);
    const p2b = { ...p2, transform: { ...p2.transform, position: { x: 7, y: 0, z: 0 } } };
    const b = d.resolve({ parts: { p1, p2: p2b } }, lookup);
    expect(b.find((p) => p.id === 'p1')).toBe(a.find((p) => p.id === 'p1'));
    expect(b.find((p) => p.id === 'p2')).not.toBe(a.find((p) => p.id === 'p2'));
  });

  it('re-resolves when the catalog item changes', () => {
    const item = first('unit');
    const p = mk('p', item, { kind: 'unit' });
    const d = new PartsDerivation();
    const a = d.resolve({ parts: { p } }, lookup);
    const b = d.resolve({ parts: { p } }, () => ({ ...item, appearance: { color: '#123456' } }));
    expect(b[0]).not.toBe(a[0]);
    expect(b[0]!.color).toBe('#123456');
  });
});

describe('unionBounds', () => {
  it('is null for nothing', () => expect(unionBounds([])).toBeNull());
  it('covers every part', () => {
    const item = first('unit');
    const ps = [0, 3000].map((x, i) => resolvePart(mk(`p${i}`, item, { kind: 'unit' }, x), item)!);
    const u = unionBounds(ps)!;
    expect(u.min.x).toBeLessThan(0);
    expect(u.max.x).toBeGreaterThan(3000);
  });
});
