import { describe, expect, it } from 'vitest';
import type { CatalogItem } from '@homecad/core';
import { mergeLibrary, parseLibrary, serializeLibrary } from './user-library';

const item = (id: string, name = id): CatalogItem => ({
  id,
  name,
  category: 'furniture',
  kind: 'unit',
  unit: { shape: 'box', size: { x: 900, y: 500, z: 800 } },
  variants: [{ id: 'each', label: 'each', purchaseUnit: 'each' }],
});

describe('the personal library', () => {
  it('round-trips through its file, marked as the person’s own', () => {
    const text = serializeLibrary([item('custom.a'), item('custom.b')]);
    const r = parseLibrary(text);
    expect(r.ok && r.items.map((i) => i.id)).toEqual(['custom.a', 'custom.b']);
    expect(r.ok && r.items.every((i) => i.source === 'user')).toBe(true);
  });
  it('skips items that are not valid, and says how many, and refuses a file that is not a library', () => {
    const text = JSON.stringify({
      format: 'homecad-library',
      version: 1,
      items: [item('custom.a'), { id: 'bad id' }, item('custom.a')],
    });
    const r = parseLibrary(text);
    expect(r.ok && r.items).toHaveLength(1);
    expect(r.ok && r.skipped).toBe(2);
    expect(parseLibrary('not json')).toMatchObject({ ok: false });
    expect(parseLibrary('{"items":[]}')).toMatchObject({ ok: false });
  });
  it('merging replaces an item with the same id and keeps the rest', () => {
    const m = mergeLibrary([item('custom.a', 'old'), item('custom.b')], [item('custom.a', 'new')]);
    expect(m.map((i) => i.name)).toEqual(['custom.b', 'new']);
  });
});
