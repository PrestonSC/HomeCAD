import type { CatalogItem } from '@homecad/core';

export interface ItemFilter {
  readonly category?: CatalogItem['category'];
  readonly kind?: CatalogItem['kind'];
  readonly tag?: string;
  readonly department?: string;
}

export function matchesFilter(item: CatalogItem, f: ItemFilter): boolean {
  if (f.category && item.category !== f.category) return false;
  if (f.kind && item.kind !== f.kind) return false;
  if (f.tag && !(item.tags ?? []).includes(f.tag)) return false;
  if (f.department && item.store?.department !== f.department) return false;
  return true;
}

export interface SearchIndexEntry {
  readonly item: CatalogItem;
  readonly name: string;
  readonly haystack: string;
}

export function buildSearchIndex(items: readonly CatalogItem[]): SearchIndexEntry[] {
  return items.map((item) => ({
    item,
    name: item.name.toLowerCase(),
    haystack: [
      item.id,
      item.name,
      item.nominal,
      item.category,
      item.kind,
      item.store?.department,
      ...(item.tags ?? []),
      item.spec?.species,
      item.spec?.grade,
      item.spec?.treatment,
    ]
      .filter((s): s is string => typeof s === 'string')
      .join(' ')
      .toLowerCase(),
  }));
}

/**
 * Every whitespace-separated token must appear somewhere (AND). Ranking: whole-name match, then name starts
 * with the query, then token hits in the name, then everything else; ties break alphabetically by name.
 */
export function searchIndex(
  index: readonly SearchIndexEntry[],
  query: string,
  filter: ItemFilter = {},
  limit = 50,
): CatalogItem[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const scored: Array<{ item: CatalogItem; score: number }> = [];
  for (const e of index) {
    if (!matchesFilter(e.item, filter)) continue;
    if (!tokens.every((t) => e.haystack.includes(t))) continue;
    const q = tokens.join(' ');
    let score = 0;
    if (tokens.length > 0) {
      if (e.name === q) score += 100;
      else if (e.name.startsWith(q)) score += 60;
      score += 5 * tokens.filter((t) => e.name.includes(t)).length;
      score +=
        2 *
        tokens.filter((t) =>
          new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(e.name),
        ).length;
    }
    scored.push({ item: e.item, score });
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.item.name.localeCompare(b.item.name) ||
      a.item.id.localeCompare(b.item.id),
  );
  return scored.slice(0, limit).map((s) => s.item);
}
