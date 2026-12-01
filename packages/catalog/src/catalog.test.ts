import { describe, expect, it } from 'vitest';
import { catalogRef, parseCatalog, parseCatalogRef } from './catalog';

const item = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: id,
  category: 'lumber',
  kind: 'bulk',
  variants: [{ id: 'each', label: 'each', purchaseUnit: 'each' }],
  ...extra,
});
const file = (items: unknown[], extra: Record<string, unknown> = {}) => ({
  catalogId: 'test.lib',
  version: 2,
  units: 'mm',
  items,
  ...extra,
});

describe('parseCatalog', () => {
  it('accepts a valid catalog', () => {
    const r = parseCatalog(file([item('a.b'), item('a.c')]));
    expect(r.ok && r.value.items.map((i) => i.id)).toEqual(['a.b', 'a.c']);
  });
  it.each([
    ['wrong units', file([item('a.b')], { units: 'in' })],
    ['bad catalogId', file([item('a.b')], { catalogId: 'Bad Id' })],
    ['version 0', file([item('a.b')], { version: 0 })],
    ['missing items', { catalogId: 'x', version: 1, units: 'mm' }],
    ['bad item', file([{ id: 'nodot' }])],
    ['extra key', file([item('a.b')], { bogus: 1 })],
    ['not an object', 42],
  ])('rejects %s', (_n, input) => {
    const r = parseCatalog(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('INVALID_CATALOG');
  });
  it('rejects duplicate item ids', () => {
    const r = parseCatalog(file([item('a.b'), item('a.b')]));
    expect(!r.ok && r.error).toMatchObject({ code: 'DUPLICATE_ITEM', itemId: 'a.b' });
  });
  it('rejects unknown categories in categoryDefaults', () => {
    expect(
      parseCatalog(file([item('a.b')], { categoryDefaults: { lumber: { wasteFactor: 0.05 } } })).ok,
    ).toBe(true);
    const r = parseCatalog(
      file([item('a.b')], { categoryDefaults: { unobtainium: { wasteFactor: 0.05 } } }),
    );
    expect(!r.ok && r.error.message).toMatch(/unobtainium/);
  });
  it('explains where validation failed', () => {
    const r = parseCatalog(file([item('a.b', { appearance: { color: 'red' } })]));
    expect(!r.ok && r.error.message).toMatch(/items\.0\.appearance\.color/);
  });
});

describe('catalog refs', () => {
  it('parses and formats', () => {
    expect(parseCatalogRef('seed.us-core@1')).toEqual({ catalogId: 'seed.us-core', version: 1 });
    expect(catalogRef({ catalogId: 'seed.us-core', version: 12 })).toBe('seed.us-core@12');
  });
  it.each(['', 'seed.us-core', 'seed.us-core@', '@1', 'Seed@1', 'a@b'])('rejects %j', (s) => {
    expect(parseCatalogRef(s)).toBeNull();
  });
});
