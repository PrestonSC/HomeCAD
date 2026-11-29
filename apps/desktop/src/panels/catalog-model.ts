import type { CatalogResolver } from '@homecad/catalog';
import type { CatalogItem } from '@homecad/core';

export interface BrowseOptions {
  readonly query: string;
  readonly category: CatalogItem['category'] | null;
  readonly favoritesOnly: boolean;
  readonly favorites: ReadonlySet<string>;
}

export interface CategoryCount {
  readonly category: CatalogItem['category'];
  readonly count: number;
}

export interface BrowseResult {
  /** Matching items, best first, favorites ahead of the rest on equal footing. */
  readonly items: readonly CatalogItem[];
  /** How many items match the query in each category (ignoring the category filter, so the tree can show where else to look). */
  readonly categories: readonly CategoryCount[];
  /** Items matching before the display limit. */
  readonly total: number;
}

export const DISPLAY_LIMIT = 200;

/** Pure: the catalog browser's results for a search box, a category and the favourites toggle. */
export function browse(resolver: CatalogResolver, o: BrowseOptions): BrowseResult {
  const q = o.query.trim();
  // with no query show everything, alphabetically; with one, ranked
  const everything = q === '' ? resolver.items() : resolver.search(q, {}, 5000);
  const byQuery = o.favoritesOnly ? everything.filter((i) => o.favorites.has(i.id)) : everything;
  const counts = new Map<CatalogItem['category'], number>();
  for (const i of byQuery) counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
  const categories = [...counts]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => a.category.localeCompare(b.category));
  const shown = o.category ? byQuery.filter((i) => i.category === o.category) : byQuery;
  const sorted =
    q === ''
      ? [...shown].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      : shown;
  return { items: sorted.slice(0, DISPLAY_LIMIT), categories, total: sorted.length };
}

// ───────────────────────────── favourites ─────────────────────────────

export const FAVORITES_FILE = 'favorites.json';

export function parseFavorites(text: string | null): Set<string> {
  if (!text) return new Set();
  try {
    const v: unknown = JSON.parse(text);
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export const serializeFavorites = (f: ReadonlySet<string>): string => JSON.stringify([...f].sort());

export function toggleFavorite(f: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(f);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** A price for display: `$4.50`, or `—` when there is none. */
export function formatPrice(p: { amount: number; currency: string } | undefined): string {
  if (!p) return '—';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: p.currency }).format(
      p.amount,
    );
  } catch {
    return `${p.amount.toFixed(2)} ${p.currency}`;
  }
}

/** Reads a typed price like `4.50` or `$4,50`: a non-negative number, or `null`. */
export function parsePriceInput(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, '');
  if (cleaned === '' || !/^\d*\.?\d+$|^\d+\.$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}
