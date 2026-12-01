import {
  createEmptyProject,
  createIdGenerator,
  type CatalogItem,
  type ProjectDocument,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { CatalogResolver } from './resolver';
import { bundledCatalogs } from './seed';
import {
  collectReferencedItemIds,
  diffSnapshots,
  resolverForProject,
  snapshotCatalog,
} from './project';

let n = 3;
const ids = createIdGenerator({
  now: () => 1_764_000_000_000,
  random: () => ((n = (n * 13 + 7) % 89) % 32) / 32 + 0.01,
});
const base = (): ProjectDocument =>
  createEmptyProject({ name: 'T', ids, now: '2026-11-29T12:00:00Z' });
const IDENT = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };

function docUsing(): ProjectDocument {
  const d = base();
  const partId = ids();
  const asmId = ids();
  return {
    ...d,
    parts: {
      [partId]: {
        id: partId,
        phaseCreatedId: d.phases[1]!.id,
        catalogItemId: 'lumber.spf.2x4',
        transform: IDENT,
        dims: { kind: 'linear', length: 2000 },
        ops: [],
        fastening: {
          rules: [{ catalogItemId: 'fastener.nail.framing-16d', pattern: 'count', value: 2 }],
        },
      },
    },
    assemblies: {
      [asmId]: {
        id: asmId,
        phaseCreatedId: d.phases[1]!.id,
        type: 'deck',
        typeVersion: 1,
        host: { kind: 'site' },
        placement: IDENT,
        relations: [],
        params: {
          joists: { item: 'pt-lumber.gc.2x8', hangers: 'hardware.hanger.2x8' },
          label: 'not an item',
          note: 'lumber.spf.2x4 is great',
        },
        overrides: { 'joists/0': { catalogItemId: 'engineered.lvl.1_75x9_25' } },
      },
    },
  };
}
const resolver = (doc: ProjectDocument) => resolverForProject(doc);

describe('resolverForProject', () => {
  it('uses the bundled catalogs the project enables', () => {
    const r = resolver(base());
    expect(r.has('lumber.spf.2x4')).toBe(true);
    expect(r.origin('lumber.spf.2x4')).toEqual({ layer: 'seed', catalog: 'seed.us-core@1' });
  });
  it('gives project items and price overrides precedence', () => {
    const d = base();
    const local: CatalogItem = {
      id: 'lumber.spf.2x4',
      name: 'My 2x4',
      category: 'lumber',
      kind: 'linear',
      profile: { type: 'rect', width: 90, thickness: 40 },
      variants: [{ id: '8ft', label: '8 ft', purchaseUnit: 'piece', length: 2438.4 }],
    };
    const r = resolverForProject({
      ...d,
      catalog: {
        items: [local],
        priceOverrides: [
          {
            catalogItemId: 'lumber.spf.2x4',
            variantId: '8ft',
            price: { amount: 1, currency: 'USD' },
          },
        ],
      },
    });
    expect(r.get('lumber.spf.2x4')?.name).toBe('My 2x4');
    expect(r.price('lumber.spf.2x4', '8ft')?.amount).toBe(1);
  });
  it('ignores catalogs it does not ship', () => {
    const d = base();
    expect(
      resolverForProject({ ...d, settings: { ...d.settings, catalogIds: ['nope@1'] } }).items(),
    ).toEqual([]);
  });
});

describe('collectReferencedItemIds', () => {
  it('finds ids in parts, fastening, assembly params and overrides, and ignores prose', () => {
    const d = docUsing();
    const used = collectReferencedItemIds(d, resolver(d));
    expect([...used].sort()).toEqual([
      'engineered.lvl.1_75x9_25',
      'fastener.nail.framing-16d',
      'hardware.hanger.2x8',
      'lumber.spf.2x4',
      'pt-lumber.gc.2x8',
    ]);
  });
  it('finds ids used as object keys (preferVariants) and price overrides', () => {
    const d = base();
    const r = resolver(d);
    const scopeId = ids();
    const doc: ProjectDocument = {
      ...d,
      materialScopes: {
        [scopeId]: {
          id: scopeId,
          name: 's',
          include: { kind: 'all' },
          phaseFilter: 'all',
          groupBy: 'category',
          optimizer: {
            kerf: 3,
            minOffcut: 100,
            allowMixedLengths: true,
            preferVariants: { 'lumber.spf.2x6': ['12ft'] },
          },
        },
      },
      catalog: {
        items: [],
        priceOverrides: [
          {
            catalogItemId: 'sheet.osb.7_16',
            variantId: '4x8',
            price: { amount: 1, currency: 'USD' },
          },
        ],
      },
    };
    expect([...collectReferencedItemIds(doc, r)].sort()).toEqual([
      'lumber.spf.2x6',
      'sheet.osb.7_16',
    ]);
  });
  it('is empty for an empty project', () => {
    expect(collectReferencedItemIds(base(), resolver(base())).size).toBe(0);
  });
});

describe('snapshotCatalog', () => {
  it('copies exactly the used library items, marked as snapshots of their catalog', () => {
    const d = docUsing();
    const saved = snapshotCatalog(d, resolver(d));
    expect(saved.catalog.items.map((i) => i.id)).toEqual([
      'engineered.lvl.1_75x9_25',
      'fastener.nail.framing-16d',
      'hardware.hanger.2x8',
      'lumber.spf.2x4',
      'pt-lumber.gc.2x8',
    ]);
    for (const i of saved.catalog.items) {
      expect(i.source).toBe('snapshot');
      expect(i.snapshotOf).toBe('seed.us-core@1');
    }
  });
  it('does not mutate its input', () => {
    const d = docUsing();
    const before = JSON.stringify(d);
    snapshotCatalog(d, resolver(d));
    expect(JSON.stringify(d)).toBe(before);
  });
  it('is idempotent', () => {
    const d = docUsing();
    const once = snapshotCatalog(d, resolver(d));
    expect(snapshotCatalog(once, resolver(once))).toEqual(once);
  });
  it('makes the file portable: resolves everything with no library at all', () => {
    const d = docUsing();
    const saved = snapshotCatalog(d, resolver(d));
    const bare = new CatalogResolver({ project: saved.catalog.items }); // a machine without any library
    for (const id of collectReferencedItemIds(saved, resolver(d))) {
      expect(bare.has(id), id).toBe(true);
      expect(bare.get(id)).toEqual(
        resolver(d).get(id) && {
          ...resolver(d).get(id)!,
          source: 'snapshot',
          snapshotOf: 'seed.us-core@1',
        },
      );
    }
  });
  it('keeps project-local items even when nothing uses them', () => {
    const d = base();
    const local: CatalogItem = {
      id: 'user.custom-board',
      name: 'Custom',
      category: 'lumber',
      kind: 'linear',
      profile: { type: 'rect', width: 50, thickness: 20 },
      variants: [{ id: 'a', label: 'a', purchaseUnit: 'piece', length: 1000 }],
      source: 'project',
    };
    const saved = snapshotCatalog(
      { ...d, catalog: { items: [local] } },
      resolver({ ...d, catalog: { items: [local] } }),
    );
    expect(saved.catalog.items).toEqual([local]);
  });
  it('drops snapshots that nothing references any more', () => {
    const d = docUsing();
    const saved = snapshotCatalog(d, resolver(d));
    const trimmed: ProjectDocument = { ...saved, parts: {}, assemblies: {} };
    expect(snapshotCatalog(trimmed, resolver(trimmed)).catalog.items).toEqual([]);
  });
  it('keeps an existing frozen snapshot even if the library has moved on', () => {
    const d = docUsing();
    const saved = snapshotCatalog(d, resolver(d));
    const frozen = saved.catalog.items.find((i) => i.id === 'lumber.spf.2x4')!;
    const edited: ProjectDocument = {
      ...saved,
      catalog: {
        items: saved.catalog.items.map((i) =>
          i.id === frozen.id ? { ...i, name: 'FROZEN NAME' } : i,
        ),
      },
    };
    const again = snapshotCatalog(edited, resolver(edited));
    expect(again.catalog.items.find((i) => i.id === frozen.id)?.name).toBe('FROZEN NAME');
  });
  it('includes extra ids that generators pick implicitly', () => {
    const d = base();
    const saved = snapshotCatalog(d, resolver(d), ['sheet.osb.7_16', 'not.in.catalog']);
    expect(saved.catalog.items.map((i) => i.id)).toEqual(['sheet.osb.7_16']);
  });
});

describe('diffSnapshots', () => {
  const frozen = () => {
    const d = docUsing();
    return snapshotCatalog(d, resolver(d));
  };
  it('reports nothing when snapshots match the library', () => {
    const d = frozen();
    expect(diffSnapshots(d, new CatalogResolver({ seed: bundledCatalogs() }))).toEqual([]);
  });
  it('detects price-only and geometry changes separately', () => {
    const d = frozen();
    const seed = bundledCatalogs()[0]!;
    const changed = {
      ...seed,
      version: 2,
      items: seed.items.map((i) => {
        if (i.id === 'lumber.spf.2x4')
          return {
            ...i,
            variants: i.variants.map((v) => ({ ...v, price: { amount: 99, currency: 'USD' } })),
          };
        if (i.id === 'hardware.hanger.2x8' && i.unit)
          return { ...i, unit: { ...i.unit, size: { x: 99, y: 99, z: 99 } } };
        return i;
      }),
    };
    const diffs = diffSnapshots(d, new CatalogResolver({ seed: [changed] }));
    const byId = Object.fromEntries(diffs.map((x) => [x.id, x]));
    expect(byId['lumber.spf.2x4']).toMatchObject({
      priceChanged: true,
      geometryChanged: false,
      libraryCatalog: 'seed.us-core@2',
    });
    expect(byId['hardware.hanger.2x8']).toMatchObject({ geometryChanged: true });
    expect(byId['pt-lumber.gc.2x8']).toMatchObject({
      changed: true,
      priceChanged: false,
      geometryChanged: false,
    }); // only the catalog version moved
  });
  it('skips snapshots whose item the library no longer has, and project-local items', () => {
    const d = frozen();
    expect(diffSnapshots(d, new CatalogResolver())).toEqual([]);
  });
});
