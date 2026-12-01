import { bundledCatalogs, resolverForProject } from '@homecad/catalog';
import { describe, expect, it } from 'vitest';
import { AppController } from './app-controller';
import { fakePlatform } from './test-platform';
import { priceSourceText, pricesCsv, pricesFromCsv } from './price-csv';

const resolver = () =>
  resolverForProject(new AppController(fakePlatform().platform).store.getDoc());

describe('prices: where they come from, and a sheet to update them', () => {
  it('says what a price is', () => {
    expect(priceSourceText({ source: 'placeholder', asOf: '2026-11' })).toMatch(
      /Placeholder estimate \(2026-11\).*not a live store price/,
    );
    expect(priceSourceText({ source: 'user' })).toBe('Entered by you');
    expect(priceSourceText(undefined, true)).toBe('Your price for this project');
  });
  it('writes every variant, and reads back only what changed', () => {
    const r = resolver();
    const csv = pricesCsv(r);
    expect(csv.split('\n')[0]).toBe('item,variant,name,label,price,currency,source');
    expect(csv.split('\n').length).toBeGreaterThan(1000);
    expect(pricesFromCsv(csv, r).changes).toEqual([]);
    const edited = csv.replace(
      /^(lumber\.spf\.2x4,[^,]+,[^\n]*?,)([\d.]+)(,USD)/m,
      '$1' + '99.5' + '$3',
    );
    const back = pricesFromCsv(edited, r);
    expect(back.changes).toHaveLength(1);
    expect(back.changes[0]).toMatchObject({
      item: 'lumber.spf.2x4',
      amount: 99.5,
      currency: 'USD',
    });
  });
  it('skips rows it cannot place or read', () => {
    const r = resolver();
    const out = pricesFromCsv('item,variant,price\nnot.there,x,1\nlumber.spf.2x4,8ft,abc\n', r);
    expect(out.changes).toEqual([]);
    expect(out.skipped).toBe(2);
    expect(bundledCatalogs().length).toBeGreaterThan(0);
  });
});

describe('importing prices into a project', () => {
  it('makes the changed prices the project’s own, in one undo step', () => {
    const app = new AppController(fakePlatform().platform);
    const csv = pricesCsv(resolverForProject(app.store.getDoc())).replace(
      /^(lumber\.spf\.2x4,[^,]+,[^\n]*?,)([\d.]+)(,USD)/m,
      '$1' + '12.34' + '$3',
    );
    app.importPrices(new TextEncoder().encode(csv));
    const r = resolverForProject(app.store.getDoc());
    const v = r.get('lumber.spf.2x4')!.variants[0]!;
    expect(r.price('lumber.spf.2x4', v.id)!.amount).toBe(12.34);
    expect(app.store.getDoc().catalog.priceOverrides).toHaveLength(1);
    app.undo();
    expect(app.store.getDoc().catalog.priceOverrides ?? []).toHaveLength(0);
  });
});
