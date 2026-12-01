import type { CatalogItem, ProjectDocument } from '@homecad/core';
import { catalogRef } from './catalog';
import type { Catalog } from './catalog';
import { CatalogResolver } from './resolver';
import { lookupBundled } from './seed';

export interface ProjectResolverOptions {
  /** User libraries (from app data). */
  readonly user?: readonly Catalog[];
}

/** Builds the resolver a project should use: its own items, user libraries, and the catalogs it enables. */
export function resolverForProject(
  doc: ProjectDocument,
  options: ProjectResolverOptions = {},
): CatalogResolver {
  const seed = lookupBundled(doc.settings.catalogIds).catalogs;
  return new CatalogResolver({
    project: doc.catalog.items,
    priceOverrides: doc.catalog.priceOverrides ?? [],
    user: options.user ?? [],
    seed,
  });
}

/**
 * Ids of every catalog item the document refers to. Assembly params are generator-specific, so this scans all
 * strings (and object keys, e.g. `preferVariants`) under the sections that can reference items and keeps those
 * that resolve. Generators that pick items implicitly must declare them separately (P5-01).
 */
export function collectReferencedItemIds(
  doc: ProjectDocument,
  resolver: CatalogResolver,
): Set<string> {
  const used = new Set<string>();
  const visit = (v: unknown): void => {
    if (typeof v === 'string') {
      if (resolver.has(v)) used.add(v);
    } else if (Array.isArray(v)) {
      for (const x of v) visit(x);
    } else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (resolver.has(k)) used.add(k);
        visit(x);
      }
    }
  };
  visit(doc.assemblies);
  visit(doc.parts);
  visit(doc.materialScopes);
  visit(doc.annotations);
  for (const o of doc.catalog.priceOverrides ?? []) visit(o.catalogItemId);
  return used;
}

/**
 * Returns the document with `catalog.items` rebuilt for saving (docs/design/materials-catalog.md §6):
 *  - project-local items (`source` other than `snapshot`) are always kept untouched;
 *  - every other referenced item is copied in as a frozen snapshot (`source: 'snapshot'`, `snapshotOf: id@version`),
 *    so the file opens identically on a machine without the same library;
 *  - snapshots nothing refers to any more are dropped.
 * Pure: the input document is not modified.
 */
export function snapshotCatalog(
  doc: ProjectDocument,
  resolver: CatalogResolver,
  extraIds: Iterable<string> = [],
): ProjectDocument {
  const used = collectReferencedItemIds(doc, resolver);
  for (const id of extraIds) if (resolver.has(id)) used.add(id);

  const items = new Map<string, CatalogItem>();
  for (const item of doc.catalog.items) {
    if (item.source !== 'snapshot') items.set(item.id, item);
  }
  for (const id of [...used].sort()) {
    if (items.has(id)) continue;
    const existing = doc.catalog.items.find((i) => i.id === id);
    const origin = resolver.origin(id);
    if (existing && existing.source === 'snapshot') {
      items.set(id, existing); // keep the frozen copy: it is what the project was designed with
    } else if (origin && origin.layer !== 'project') {
      const item = resolver.get(id)!;
      items.set(id, {
        ...item,
        source: 'snapshot',
        ...(origin.catalog ? { snapshotOf: origin.catalog } : {}),
      });
    }
  }
  const sorted = [...items.values()].sort((a, b) => a.id.localeCompare(b.id));
  return { ...doc, catalog: { ...doc.catalog, items: sorted } };
}

export interface SnapshotDiff {
  readonly id: string;
  readonly snapshotOf: string | undefined;
  readonly libraryCatalog: string;
  /** Anything differs. */
  readonly changed: boolean;
  /** Profile, sheet size, unit size or stock lengths differ, so parts must be regenerated. */
  readonly geometryChanged: boolean;
  readonly priceChanged: boolean;
}

/** For the "Update materials" dialog: compares frozen snapshots with what the libraries offer now. */
export function diffSnapshots(doc: ProjectDocument, library: CatalogResolver): SnapshotDiff[] {
  const out: SnapshotDiff[] = [];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  for (const snap of doc.catalog.items) {
    if (snap.source !== 'snapshot') continue;
    const lib = library.get(snap.id);
    const origin = library.origin(snap.id);
    if (!lib || !origin || origin.layer === 'project' || !origin.catalog) continue;
    const lengths = (i: CatalogItem) => i.variants.map((v) => [v.id, v.length, v.sheetSize]);
    const prices = (i: CatalogItem) => i.variants.map((v) => [v.id, v.price?.amount]);
    const geometryChanged = !same(
      [snap.profile, snap.sheet, snap.unit?.size, lengths(snap)],
      [lib.profile, lib.sheet, lib.unit?.size, lengths(lib)],
    );
    const priceChanged = !same(prices(snap), prices(lib));
    const { source: _s, snapshotOf: _o, ...snapRest } = snap;
    const { source: _s2, snapshotOf: _o2, ...libRest } = lib;
    const changed = !same(snapRest, libRest) || snap.snapshotOf !== origin.catalog;
    if (changed)
      out.push({
        id: snap.id,
        snapshotOf: snap.snapshotOf,
        libraryCatalog: origin.catalog,
        changed,
        geometryChanged,
        priceChanged,
      });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export { catalogRef };
