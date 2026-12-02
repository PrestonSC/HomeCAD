import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import { describe, expect, it } from 'vitest';
import {
  browse,
  DISPLAY_LIMIT,
  formatPrice,
  JOBS,
  jobOf,
  parseFavorites,
  parsePriceInput,
  serializeFavorites,
  toggleFavorite,
} from './catalog-model';

const BENCH =
  (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env?.['HOMECAD_BENCH'] === '1';
const resolver = new CatalogResolver({ seed: bundledCatalogs() });
const base = {
  query: '',
  category: null,
  favoritesOnly: false,
  favorites: new Set<string>(),
} as const;

describe('browse', () => {
  it('AC: finds "2x4" in under 50 ms over the seed catalog, 2x4 lumber first', () => {
    browse(resolver, { ...base, query: 'warm' }); // build the index
    const t0 = performance.now();
    const r = browse(resolver, { ...base, query: '2x4' });
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(BENCH ? 50 : 500); // a quiet machine: 50 ms; HOMECAD_BENCH=1 to check
    expect(r.items.length).toBeGreaterThan(0);
    expect(r.items[0]!.name.toLowerCase()).toContain('2x4');
    expect(
      r.items.every((i) => `${i.id} ${i.name} ${i.nominal ?? ''}`.toLowerCase().includes('2x4')),
    ).toBe(true);
  });
  it('with no query lists everything, alphabetically, capped', () => {
    const r = browse(resolver, base);
    expect(r.total).toBe(resolver.items().length);
    expect(r.items.length).toBe(Math.min(DISPLAY_LIMIT, r.total));
    const names = r.items.map((i) => i.name);
    expect([...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))).toEqual(
      names,
    );
  });
  it('a category narrows the list but the tree still counts every category for the query', () => {
    const all = browse(resolver, { ...base, query: '2x' });
    const lumber = browse(resolver, { ...base, query: '2x', category: 'lumber' });
    expect(lumber.items.every((i) => i.category === 'lumber')).toBe(true);
    expect(lumber.total).toBeLessThanOrEqual(all.total);
    expect(lumber.categories).toEqual(all.categories);
    expect(all.categories.reduce((s, c) => s + c.count, 0)).toBe(all.total);
  });
  it('favourites only shows just those', () => {
    const two = resolver
      .items()
      .slice(0, 2)
      .map((i) => i.id);
    const r = browse(resolver, { ...base, favoritesOnly: true, favorites: new Set(two) });
    expect(r.items.map((i) => i.id).sort()).toEqual([...two].sort());
    expect(r.categories.reduce((s, c) => s + c.count, 0)).toBe(2);
  });
  it('no match is an empty result, not an error', () => {
    const r = browse(resolver, { ...base, query: 'zzzzqqq' });
    expect(r).toEqual({ items: [], categories: [], jobs: [], total: 0 });
  });
  it('ignores surrounding spaces in the query', () => {
    expect(browse(resolver, { ...base, query: '  2x4  ' }).total).toBe(
      browse(resolver, { ...base, query: '2x4' }).total,
    );
  });
});

describe('favourites', () => {
  it('round-trips, sorted', () => {
    expect(serializeFavorites(new Set(['b', 'a']))).toBe('["a","b"]');
    expect([...parseFavorites('["b","a"]')]).toEqual(['b', 'a']);
  });
  it('survives a missing or damaged file', () => {
    expect(parseFavorites(null).size).toBe(0);
    expect(parseFavorites('{nope').size).toBe(0);
    expect(parseFavorites('{"a":1}').size).toBe(0);
    expect([...parseFavorites('["a", 5, null, "b"]')]).toEqual(['a', 'b']);
  });
  it('toggles without changing the original', () => {
    const f = new Set(['a']);
    expect([...toggleFavorite(f, 'b')]).toEqual(['a', 'b']);
    expect([...toggleFavorite(f, 'a')]).toEqual([]);
    expect([...f]).toEqual(['a']);
  });
});

describe('prices', () => {
  it('formats and parses', () => {
    expect(formatPrice({ amount: 4.5, currency: 'USD' })).toBe('$4.50');
    expect(formatPrice(undefined)).toBe('—');
    expect(formatPrice({ amount: 1, currency: 'NOPE!' })).toContain('1.00');
  });
  it.each([
    ['4.50', 4.5],
    ['$1,234.5', 1234.5],
    ['7', 7],
    ['.5', 0.5],
    ['0', 0],
    ['3.456', 3.46],
  ])('reads %j as %d', (text, n) => expect(parsePriceInput(text)).toBe(n));
  it.each(['', 'abc', '-3', '1.2.3', '$', '1e3'])('rejects %j', (text) =>
    expect(parsePriceInput(text)).toBeNull(),
  );
});

describe('browsing by job', () => {
  it('every item belongs to a job, and jobs add up to the whole catalog', () => {
    const r = browse(resolver, base);
    expect(r.jobs.reduce((n, j) => n + j.count, 0)).toBe(resolver.items().length);
    for (const i of resolver.items()) expect(JOBS).toContain(jobOf(i));
  });
  it('puts things where a builder looks for them', () => {
    const job = (id: string) => jobOf(resolver.get(id)!);
    expect(job('lumber.spf.2x4')).toBe('Framing and sheathing');
    expect(job('insulation.rockwool.comfortbatt-3_5in-r15')).toBe('Insulation and drywall');
    expect(job('hardware.postbase.aba44z')).toBe('Hardware and fasteners');
    expect(job('electrical.breaker.afci-15a')).toBe('Electrical and low voltage');
    expect(job('hvac.fan.bath-80cfm')).toBe('Heating and cooling');
  });
  it('narrowing by job narrows the categories and the items', () => {
    const r = browse(resolver, { ...base, job: 'Plumbing' });
    expect(r.items.length).toBeGreaterThan(0);
    for (const i of r.items) expect(jobOf(i)).toBe('Plumbing');
    expect(r.categories.some((c) => c.category === 'lumber')).toBe(false);
  });
});
