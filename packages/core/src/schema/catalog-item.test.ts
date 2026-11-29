import { describe, expect, it } from 'vitest';
import { CatalogItem } from './catalog-item';

const base = {
  id: 'lumber.spf.2x4',
  name: '2x4',
  category: 'lumber',
  variants: [{ id: '8ft', label: '8 ft', purchaseUnit: 'piece', length: 2438.4 }],
};
const rect = { type: 'rect', width: 88.9, thickness: 38.1 };

describe('CatalogItem', () => {
  it('accepts a linear item with a profile', () => {
    expect(CatalogItem.safeParse({ ...base, kind: 'linear', profile: rect }).success).toBe(true);
  });
  it.each([
    ['linear', 'profile'],
    ['sheet', 'sheet'],
    ['unit', 'unit'],
  ])('requires %s items to have %s', (kind, field) => {
    const r = CatalogItem.safeParse({ ...base, kind });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual([field]);
  });
  it('does not require geometry for bulk and coverage items', () => {
    expect(CatalogItem.safeParse({ ...base, kind: 'bulk' }).success).toBe(true);
    expect(CatalogItem.safeParse({ ...base, kind: 'coverage' }).success).toBe(true);
  });
  it('requires at least one variant and valid ids/colors', () => {
    expect(CatalogItem.safeParse({ ...base, kind: 'bulk', variants: [] }).success).toBe(false);
    expect(CatalogItem.safeParse({ ...base, kind: 'bulk', id: 'nodots' }).success).toBe(false);
    expect(
      CatalogItem.safeParse({ ...base, kind: 'bulk', appearance: { color: 'red' } }).success,
    ).toBe(false);
    expect(
      CatalogItem.safeParse({ ...base, kind: 'bulk', appearance: { color: '#aabbcc' } }).success,
    ).toBe(true);
  });
  it('rejects an empty yield', () => {
    const v = { id: 'bag', label: 'bag', purchaseUnit: 'bag', yield: {} };
    expect(CatalogItem.safeParse({ ...base, kind: 'bulk', variants: [v] }).success).toBe(false);
  });
});
