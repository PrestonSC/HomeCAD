import type { CatalogItem } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { parseCatalog, type Catalog } from './catalog';
import { CatalogResolver } from './resolver';
import { bundledCatalogs } from './seed';

const mk = (id: string, patch: Partial<CatalogItem> = {}): CatalogItem => ({
  id,
  name: id,
  category: 'lumber',
  kind: 'linear',
  profile: { type: 'rect', width: 88.9, thickness: 38.1 },
  variants: [{ id: 'default', label: 'x', purchaseUnit: 'each', default: true }],
  ...patch,
});
const lib = (
  catalogId: string,
  version: number,
  items: CatalogItem[],
  extra: Record<string, unknown> = {},
): Catalog => {
  const r = parseCatalog({ catalogId, version, units: 'mm', items, ...extra });
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const seed = bundledCatalogs();

describe('precedence', () => {
  const a = lib('lib.a', 1, [mk('x.one', { name: 'seed one' }), mk('x.two', { name: 'seed two' })]);
  const b = lib('lib.b', 3, [mk('x.one', { name: 'user one' })]);
  const c = lib('lib.c', 1, [mk('x.one', { name: 'user c one' })]);

  it('project beats user beats seed', () => {
    const r = new CatalogResolver({
      seed: [a],
      user: [b],
      project: [mk('x.one', { name: 'project one' })],
    });
    expect(r.get('x.one')?.name).toBe('project one');
    expect(r.origin('x.one')).toEqual({ layer: 'project' });
    const noProject = new CatalogResolver({ seed: [a], user: [b] });
    expect(noProject.get('x.one')?.name).toBe('user one');
    expect(noProject.origin('x.one')).toEqual({ layer: 'user', catalog: 'lib.b@3' });
    expect(noProject.get('x.two')?.name).toBe('seed two');
    expect(noProject.origin('x.two')).toEqual({ layer: 'seed', catalog: 'lib.a@1' });
  });
  it('earlier catalogs in a layer win', () => {
    expect(new CatalogResolver({ user: [b, c] }).get('x.one')?.name).toBe('user one');
    expect(new CatalogResolver({ user: [c, b] }).get('x.one')?.name).toBe('user c one');
  });
  it('lists effective items once each, sorted by id', () => {
    const r = new CatalogResolver({ seed: [a], user: [b] });
    expect(r.items().map((i) => i.id)).toEqual(['x.one', 'x.two']);
  });
  it('an empty resolver is fine', () => {
    const r = new CatalogResolver();
    expect(r.items()).toEqual([]);
    expect(r.has('x')).toBe(false);
    expect(r.search('x')).toEqual([]);
    expect(r.wasteFactor('x')).toBe(0);
    expect(r.price('x', 'y')).toBeUndefined();
    expect(r.department('x')).toBeUndefined();
  });
});

describe('typed errors', () => {
  const r = new CatalogResolver({ seed });
  it('unknown item', () => {
    const res = r.resolve('nope.item');
    expect(!res.ok && res.error).toMatchObject({ code: 'UNKNOWN_ITEM', itemId: 'nope.item' });
  });
  it('unknown variant', () => {
    expect(r.variant('lumber.spf.2x4', '99ft')).toMatchObject({
      ok: false,
      error: { code: 'UNKNOWN_VARIANT', variantId: '99ft' },
    });
    expect(r.variant('nope.item', 'x')).toMatchObject({
      ok: false,
      error: { code: 'UNKNOWN_ITEM' },
    });
    expect(r.variant('lumber.spf.2x4', '8ft')).toMatchObject({ ok: true, value: { id: '8ft' } });
  });
});

describe('pickLinearVariant', () => {
  const r = new CatalogResolver({ seed });
  it('picks the shortest stock that covers the cut', () => {
    // 2x8 comes in plain lengths: 8 ft (2438 mm) is too short for 2500 mm, so 10 ft it is.
    expect(r.pickLinearVariant('lumber.spf.2x8', 2500)).toMatchObject({
      ok: true,
      value: { id: '10ft' },
    });
    expect(r.pickLinearVariant('lumber.spf.2x8', 2400)).toMatchObject({
      ok: true,
      value: { id: '8ft' },
    });
  });
  it('prefers a cheaper precut stud over a longer board when it covers the cut', () => {
    // 2x4 has 92-5/8" and 104-5/8" precut studs that cost less than 8/10 ft boards.
    expect(r.pickLinearVariant('lumber.spf.2x4', 2300)).toMatchObject({
      ok: true,
      value: { id: 'stud-92_625in' },
    });
    expect(r.pickLinearVariant('lumber.spf.2x4', 2500)).toMatchObject({
      ok: true,
      value: { id: 'stud-104_625in' },
    });
  });
  it('accepts an exact fit', () => {
    expect(r.pickLinearVariant('lumber.spf.2x4', 2438.4)).toMatchObject({
      ok: true,
      value: { id: '8ft' },
    });
  });
  it('picks the cheapest covering variant, not just the shortest', () => {
    const c = new CatalogResolver({
      project: [
        mk('x.cheap', {
          variants: [
            {
              id: 'short-pricey',
              label: 's',
              purchaseUnit: 'piece',
              length: 1000,
              price: { amount: 9, currency: 'USD' },
            },
            {
              id: 'long-cheap',
              label: 'l',
              purchaseUnit: 'piece',
              length: 2000,
              price: { amount: 5, currency: 'USD' },
            },
          ],
        }),
      ],
    });
    expect(c.pickLinearVariant('x.cheap', 900)).toMatchObject({
      ok: true,
      value: { id: 'long-cheap' },
    });
  });
  it('honors preferred variants when any cover', () => {
    expect(r.pickLinearVariant('lumber.spf.2x4', 1000, ['12ft'])).toMatchObject({
      ok: true,
      value: { id: '12ft' },
    });
    // preference is ignored when it names nothing that exists: back to the cheapest cover (precut stud)
    expect(r.pickLinearVariant('lumber.spf.2x4', 1000, ['99ft'])).toMatchObject({
      ok: true,
      value: { id: 'stud-92_625in' },
    });
  });
  it('fails clearly when nothing is long enough', () => {
    const res = r.pickLinearVariant('lumber.spf.2x4', 6000);
    expect(!res.ok && res.error.code).toBe('NO_SUITABLE_VARIANT');
    expect(!res.ok && res.error.message).toMatch(/longest is \d+ mm/);
  });
  it('propagates unknown items', () => {
    expect(r.pickLinearVariant('nope.x', 1)).toMatchObject({
      ok: false,
      error: { code: 'UNKNOWN_ITEM' },
    });
  });
  it('defaultVariant falls back to the first variant', () => {
    expect(
      r.defaultVariant(
        mk('x.y', {
          variants: [
            { id: 'a', label: 'a', purchaseUnit: 'each' },
            { id: 'b', label: 'b', purchaseUnit: 'each' },
          ],
        }),
      ).id,
    ).toBe('a');
    expect(r.defaultVariant(r.get('lumber.spf.2x4')!).default).toBe(true);
  });
});

describe('price, waste and department', () => {
  const lib1 = lib(
    'lib.p',
    1,
    [
      mk('p.a', {
        variants: [
          { id: 'v', label: 'v', purchaseUnit: 'each', price: { amount: 10, currency: 'USD' } },
        ],
      }),
      mk('p.b', { wasteFactor: 0.2 }),
      mk('p.c', { category: 'tile', store: { department: 'Aisle 9' } }),
    ],
    {
      categoryDefaults: {
        lumber: { wasteFactor: 0.04 },
        tile: { wasteFactor: 0.12, department: 'Flooring' },
      },
    },
  );
  it('project price overrides win over the variant price', () => {
    const r = new CatalogResolver({
      seed: [lib1],
      priceOverrides: [
        {
          catalogItemId: 'p.a',
          variantId: 'v',
          price: { amount: 12.5, currency: 'USD', source: 'user' },
        },
      ],
    });
    expect(r.price('p.a', 'v')?.amount).toBe(12.5);
    expect(new CatalogResolver({ seed: [lib1] }).price('p.a', 'v')?.amount).toBe(10);
    expect(r.price('p.a', 'missing')).toBeUndefined();
  });
  it('waste: item > project setting > catalog category default > 0', () => {
    const r = new CatalogResolver({ seed: [lib1] });
    expect(r.wasteFactor('p.b', { lumber: 0.5 })).toBe(0.2); // item override
    expect(r.wasteFactor('p.a', { lumber: 0.5 })).toBe(0.5); // project setting
    expect(r.wasteFactor('p.a')).toBe(0.04); // catalog default
    expect(r.wasteFactor('p.c')).toBe(0.12);
    expect(
      new CatalogResolver({ project: [mk('q.z', { category: 'misc' })] }).wasteFactor('q.z'),
    ).toBe(0);
  });
  it('department: item, then category default', () => {
    const r = new CatalogResolver({ seed: [lib1] });
    expect(r.department('p.c')).toBe('Aisle 9');
    expect(r.department('p.a')).toBeUndefined();
    const d = lib('lib.d', 1, [mk('d.a', { category: 'tile' })], {
      categoryDefaults: { tile: { department: 'Flooring' } },
    });
    expect(new CatalogResolver({ seed: [d] }).department('d.a')).toBe('Flooring');
  });
});

describe('search', () => {
  const r = new CatalogResolver({ seed });
  it('finds 2x4s first', () => {
    const hits = r.search('2x4');
    expect(hits.length).toBeGreaterThan(3);
    expect(
      hits.every((i) => `${i.id} ${i.name} ${i.nominal ?? ''}`.toLowerCase().includes('2x4')),
    ).toBe(true);
  });
  it('ranks by name match', () => {
    expect(r.search('2x4 spf')[0]?.id).toBe('lumber.spf.2x4');
  });
  it('requires every token (AND)', () => {
    const hits = r.search('pressure treated 4x4');
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits)
      expect(
        `${h.id} ${h.name} ${h.nominal ?? ''} ${h.spec?.treatment ?? ''}`.toLowerCase(),
      ).toMatch(/4x4/);
    expect(r.search('2x4 zzzznotathing')).toEqual([]);
  });
  it('matches tags, specs and departments', () => {
    expect(r.search('drywall screw').some((i) => i.id.startsWith('fastener.screw.drywall'))).toBe(
      true,
    );
    expect(r.search('cedar').some((i) => i.spec?.species?.includes('Cedar'))).toBe(true);
  });
  it('filters by category, kind, tag and department', () => {
    expect(r.search('', { category: 'door' }).every((i) => i.category === 'door')).toBe(true);
    expect(r.search('', { kind: 'sheet' }, 100).every((i) => i.kind === 'sheet')).toBe(true);
    expect(r.search('', { tag: 'deck' }, 200).every((i) => i.tags?.includes('deck'))).toBe(true);
    expect(r.items({ department: 'Drywall' }).every((i) => i.store?.department === 'Drywall')).toBe(
      true,
    );
  });
  it('limits results and is case-insensitive', () => {
    expect(r.search('', {}, 5)).toHaveLength(5);
    expect(r.search('LUMBER.SPF.2X4').map((i) => i.id)).toContain('lumber.spf.2x4');
  });
  it('treats regex characters in the query literally', () => {
    expect(() => r.search('2x4 (')).not.toThrow();
    expect(r.search('.*')).toEqual([]);
  });
});
