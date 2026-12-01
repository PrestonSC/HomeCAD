import type { CatalogItem, CatalogVariant, Price } from '@homecad/core';
import { err, ok, type Result } from '@homecad/units';
import { catalogRef, type Catalog } from './catalog';
import { catalogError, type CatalogError } from './errors';
import {
  buildSearchIndex,
  matchesFilter,
  searchIndex,
  type ItemFilter,
  type SearchIndexEntry,
} from './search';

export type CatalogLayer = 'project' | 'user' | 'seed';

export interface ItemOrigin {
  readonly layer: CatalogLayer;
  /** `catalogId@version` for user/seed items. */
  readonly catalog?: string;
}

export interface PriceOverride {
  readonly catalogItemId: string;
  readonly variantId: string;
  readonly price: Price;
}

export interface CatalogSources {
  /** `document.catalog.items`: project-local items and frozen snapshots. Highest priority. */
  readonly project?: readonly CatalogItem[];
  readonly priceOverrides?: readonly PriceOverride[];
  /** User libraries, earlier entries win. */
  readonly user?: readonly Catalog[];
  /** Bundled catalogs, earlier entries win. Lowest priority. */
  readonly seed?: readonly Catalog[];
}

/**
 * Resolves catalog item ids with the precedence project > user > seed (docs/design/materials-catalog.md §3).
 * Immutable once built; rebuild when sources change.
 */
export class CatalogResolver {
  private readonly byId = new Map<string, { item: CatalogItem; origin: ItemOrigin }>();
  private readonly overrides = new Map<string, Price>();
  private readonly categoryDefaults = new Map<
    string,
    { wasteFactor?: number | undefined; department?: string | undefined }
  >();
  private index: SearchIndexEntry[] | null = null;

  constructor(readonly sources: CatalogSources = {}) {
    // Lowest priority first, so later layers overwrite earlier ones.
    const layers: Array<[CatalogLayer, readonly Catalog[]]> = [
      ['seed', [...(sources.seed ?? [])].reverse()],
      ['user', [...(sources.user ?? [])].reverse()],
    ];
    for (const [layer, catalogs] of layers) {
      for (const c of catalogs) {
        for (const [cat, d] of Object.entries(c.categoryDefaults ?? {}))
          this.categoryDefaults.set(cat, { ...this.categoryDefaults.get(cat), ...d });
        for (const item of c.items)
          this.byId.set(item.id, { item, origin: { layer, catalog: catalogRef(c) } });
      }
    }
    for (const item of sources.project ?? [])
      this.byId.set(item.id, { item, origin: { layer: 'project' } });
    for (const o of sources.priceOverrides ?? [])
      this.overrides.set(`${o.catalogItemId}|${o.variantId}`, o.price);
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  get(id: string): CatalogItem | undefined {
    return this.byId.get(id)?.item;
  }

  resolve(id: string): Result<CatalogItem, CatalogError> {
    const hit = this.byId.get(id);
    return hit
      ? ok(hit.item)
      : err(catalogError('UNKNOWN_ITEM', `Unknown catalog item '${id}'`, { itemId: id }));
  }

  origin(id: string): ItemOrigin | undefined {
    return this.byId.get(id)?.origin;
  }

  /** Every effective item (after precedence), sorted by id. */
  items(filter: ItemFilter = {}): CatalogItem[] {
    return [...this.byId.values()]
      .map((e) => e.item)
      .filter((i) => matchesFilter(i, filter))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  search(query: string, filter: ItemFilter = {}, limit = 50): CatalogItem[] {
    this.index ??= buildSearchIndex(this.items());
    return searchIndex(this.index, query, filter, limit);
  }

  // ───────────────────────────── variants ─────────────────────────────

  variant(itemId: string, variantId: string): Result<CatalogVariant, CatalogError> {
    const item = this.resolve(itemId);
    if (!item.ok) return item;
    const v = item.value.variants.find((x) => x.id === variantId);
    return v
      ? ok(v)
      : err(
          catalogError('UNKNOWN_VARIANT', `Item '${itemId}' has no variant '${variantId}'`, {
            itemId,
            variantId,
          }),
        );
  }

  defaultVariant(item: CatalogItem): CatalogVariant {
    return item.variants.find((v) => v.default) ?? item.variants[0]!;
  }

  /**
   * The cheapest/shortest linear stock that still covers `minLength` (mm). Variants without a `length`
   * are ignored. Cheapest wins; ties go to the shorter piece. `prefer` restricts to those variant ids first.
   */
  pickLinearVariant(
    itemId: string,
    minLength: number,
    prefer: readonly string[] = [],
  ): Result<CatalogVariant, CatalogError> {
    const item = this.resolve(itemId);
    if (!item.ok) return item;
    const sized = item.value.variants.filter((v) => v.length !== undefined);
    const pool =
      prefer.length > 0 && sized.some((v) => prefer.includes(v.id))
        ? sized.filter((v) => prefer.includes(v.id))
        : sized;
    const fits = pool.filter((v) => v.length! >= minLength - 1e-6);
    if (fits.length === 0) {
      const longest = Math.max(0, ...pool.map((v) => v.length!));
      return err(
        catalogError(
          'NO_SUITABLE_VARIANT',
          `No stock length of '${itemId}' covers ${minLength.toFixed(0)} mm (longest is ${longest.toFixed(0)} mm)`,
          { itemId },
        ),
      );
    }
    fits.sort(
      (a, b) =>
        (a.price?.amount ?? Infinity) - (b.price?.amount ?? Infinity) || a.length! - b.length!,
    );
    return ok(fits[0]!);
  }

  // ───────────────────────────── money & waste ─────────────────────────────

  /** Project price override first, then the variant's own price. */
  price(itemId: string, variantId: string): Price | undefined {
    return (
      this.overrides.get(`${itemId}|${variantId}`) ??
      this.get(itemId)?.variants.find((v) => v.id === variantId)?.price
    );
  }

  /** Item override → project setting for the category → catalog category default → 0. */
  wasteFactor(itemId: string, projectWaste: Readonly<Record<string, number>> = {}): number {
    const item = this.get(itemId);
    if (!item) return 0;
    return (
      item.wasteFactor ??
      projectWaste[item.category] ??
      this.categoryDefaults.get(item.category)?.wasteFactor ??
      0
    );
  }

  department(itemId: string): string | undefined {
    const item = this.get(itemId);
    return (
      item?.store?.department ??
      (item ? this.categoryDefaults.get(item.category)?.department : undefined)
    );
  }
}
