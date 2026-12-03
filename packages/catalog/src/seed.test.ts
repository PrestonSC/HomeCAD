import { describe, expect, it } from 'vitest';
import { bundledCatalogs, lookupBundled } from './seed';

describe('bundled seed catalog (P1-07 acceptance)', () => {
  const seed = bundledCatalogs()[0]!;
  const items = seed.items;

  it('loads and validates', () => {
    expect(seed.catalogId).toBe('seed.us-core');
    expect(seed.version).toBe(1);
  });
  it('has at least 250 items', () => {
    expect(items.length).toBeGreaterThanOrEqual(250);
  });
  it('every item has at least one variant and an appearance color', () => {
    for (const i of items) {
      expect(i.variants.length, i.id).toBeGreaterThanOrEqual(1);
      expect(i.appearance?.color, i.id).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });
  it('every item has exactly one default variant, unique variant ids, and a placeholder price', () => {
    for (const i of items) {
      expect(i.variants.filter((v) => v.default).length, `${i.id} defaults`).toBe(1);
      expect(new Set(i.variants.map((v) => v.id)).size, `${i.id} variant ids`).toBe(
        i.variants.length,
      );
      for (const v of i.variants) {
        // pieces that only draw something (a tree's discs) are never bought, so they cost nothing
        if (!i.tags?.includes('display'))
          expect(v.price?.amount, `${i.id}/${v.id} price`).toBeGreaterThan(0);
        expect(v.price?.source, `${i.id}/${v.id} source`).toBe('placeholder');
      }
    }
  });
  it('stock lengths and sheet sizes are real physical sizes', () => {
    for (const i of items) {
      for (const v of i.variants) {
        if (v.length !== undefined) expect(v.length, i.id).toBeGreaterThan(100);
      }
      // a panel is thin (R-sheathing with foam bonded on is up to about 2-5/8"); a batt cut to fit a joist bay can be a foot thick
      if (i.sheet) expect(i.sheet.thickness, i.id).toBeLessThan(i.category === 'insulation' ? 320 : i.tags?.includes('r-sheathing') ? 80 : 60);
    }
  });
  it('linear lumber uses actual (not nominal) dimensions', () => {
    const two4 = items.find((i) => i.id === 'lumber.spf.2x4')!;
    expect(two4.profile).toEqual({ type: 'rect', width: 88.9, thickness: 38.1 }); // 3-1/2" x 1-1/2"
    const post = items.find((i) => i.id === 'pt-lumber.gc.6x6')!;
    expect(post.profile).toMatchObject({ width: 139.7, thickness: 139.7 });
  });
  it('covers every category the design calls for', () => {
    const cats = new Set(items.map((i) => i.category));
    for (const c of [
      'lumber',
      'pt-lumber',
      'engineered',
      'sheet',
      'drywall',
      'decking',
      'fastener',
      'hardware',
      'masonry',
      'concrete',
      'aggregate',
      'roofing',
      'siding',
      'insulation',
      'paint',
      'flooring',
      'tile',
      'door',
      'window',
      'landscape',
      'plumbing',
      'electrical',
      'pool',
      'trim',
    ] as const) {
      expect(cats.has(c), c).toBe(true);
    }
  });
  it('covers the item kinds the BOM pipeline needs', () => {
    expect(new Set(items.map((i) => i.kind))).toEqual(
      new Set(['linear', 'sheet', 'unit', 'bulk', 'coverage']),
    );
  });
  it('is cached', () => {
    expect(bundledCatalogs()).toBe(bundledCatalogs());
  });
  it('molded trim has a real profile: a simple outline that stays inside its own box and is mostly solid', () => {
    const trims = items.filter((i) => i.category === 'trim' && i.profile?.type === 'polygon');
    expect(trims.length).toBeGreaterThanOrEqual(25);
    for (const t of trims) {
      const pts = (t.profile as { points: Array<{ x: number; y: number }> }).points;
      let a = 0;
      pts.forEach((p, k) => {
        const n = pts[(k + 1) % pts.length]!;
        a += p.x * n.y - n.x * p.y;
      });
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const box = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
      // drawn from the bottom edge up, so it is counter-clockwise, and a moulding fills at least a third of its box
      expect(a, t.id).toBeGreaterThan(0);
      expect(Math.abs(a / 2) / box, t.id).toBeGreaterThan(0.33);
      // the u values of the face run left to right, so the outline never doubles back
      const face = pts.slice(2);
      face.forEach((p, k) => {
        if (k > 0) expect(p.x, `${t.id} ${k}`).toBeLessThanOrEqual(face[k - 1]!.x + 1e-6);
      });
    }
  });
  it('has the whole house: trim, door hardware, window treatments, fans, bath, stair and smart-home items', () => {
    const has = (re: RegExp) => items.filter((i) => re.test(i.id)).length;
    expect(has(/^trim\.casing/)).toBeGreaterThanOrEqual(6);
    expect(has(/^trim\.baseboard/)).toBeGreaterThanOrEqual(5);
    expect(has(/^trim\.crown/)).toBeGreaterThanOrEqual(3);
    expect(has(/^hardware\.door\./)).toBeGreaterThanOrEqual(40);
    expect(has(/^window\.(treatment|shutter)/)).toBeGreaterThanOrEqual(30);
    expect(has(/fan/)).toBeGreaterThanOrEqual(7);
    expect(has(/^bath\./)).toBeGreaterThanOrEqual(25);
    expect(has(/^stair\./)).toBeGreaterThanOrEqual(5);
    expect(has(/^smart\./)).toBeGreaterThanOrEqual(6);
  });
});

describe('lookupBundled', () => {
  it('finds enabled catalogs', () => {
    const r = lookupBundled(['seed.us-core@1']);
    expect(r.catalogs).toHaveLength(1);
    expect(r.missing).toEqual([]);
    expect(r.versionMismatch).toEqual([]);
  });
  it('reports missing catalogs and malformed refs', () => {
    const r = lookupBundled(['seed.metric@1', 'garbage']);
    expect(r.catalogs).toEqual([]);
    expect(r.missing).toEqual(['seed.metric@1', 'garbage']);
  });
  it('reports a version mismatch but still returns what we have', () => {
    const r = lookupBundled(['seed.us-core@7']);
    expect(r.catalogs).toHaveLength(1);
    expect(r.versionMismatch).toEqual([{ ref: 'seed.us-core@7', have: 'seed.us-core@1' }]);
  });
});
