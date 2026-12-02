import type { CatalogResolver } from '@homecad/catalog';
import type { CatalogItem } from '@homecad/core';

/** What you are building when you reach for something: the Catalog can be narrowed by job as well as by category. */
export const JOBS = [
  'Site and concrete',
  'Framing and sheathing',
  'Roofing and exterior',
  'Insulation and drywall',
  'Plumbing',
  'Electrical and low voltage',
  'Heating and cooling',
  'Doors, windows and trim',
  'Floors and tile',
  'Kitchen, bath and closets',
  'Furniture and appliances',
  'Outdoors and pool',
  'Hardware and fasteners',
  'Paint and finishes',
  'Other',
] as const;
export type Job = (typeof JOBS)[number];

const BY_CATEGORY: Readonly<Record<string, Job>> = {
  concrete: 'Site and concrete',
  aggregate: 'Site and concrete',
  masonry: 'Site and concrete',
  lumber: 'Framing and sheathing',
  'pt-lumber': 'Framing and sheathing',
  engineered: 'Framing and sheathing',
  sheet: 'Framing and sheathing',
  roofing: 'Roofing and exterior',
  siding: 'Roofing and exterior',
  insulation: 'Insulation and drywall',
  drywall: 'Insulation and drywall',
  plumbing: 'Plumbing',
  electrical: 'Electrical and low voltage',
  door: 'Doors, windows and trim',
  window: 'Doors, windows and trim',
  trim: 'Doors, windows and trim',
  flooring: 'Floors and tile',
  tile: 'Floors and tile',
  appliance: 'Furniture and appliances',
  furniture: 'Furniture and appliances',
  landscape: 'Outdoors and pool',
  pool: 'Outdoors and pool',
  decking: 'Outdoors and pool',
  paint: 'Paint and finishes',
  fastener: 'Hardware and fasteners',
  hardware: 'Hardware and fasteners',
};

/** The job an item belongs to: its category's, except where the store department says better (a vent is heating, a cabinet is a kitchen). */
export function jobOf(item: CatalogItem): Job {
  const dept = (item.store?.department ?? '').toLowerCase();
  if (/hvac|energy|fans/.test(dept)) return 'Heating and cooling';
  if (/kitchen|bath|closet|cabinet|laundry/.test(dept)) return 'Kitchen, bath and closets';
  if (/gutter|exterior|outdoor|garden|fencing/.test(dept)) return 'Outdoors and pool';
  if (/window treatments|home decor|bedding/.test(dept)) return 'Furniture and appliances';
  if (/stair|railing/.test(dept)) return 'Framing and sheathing';
  if (/lighting|smart home/.test(dept)) return 'Electrical and low voltage';
  return BY_CATEGORY[item.category] ?? 'Other';
}

export interface BrowseOptions {
  readonly query: string;
  /** Narrow to one job (see `JOBS`). */
  readonly job?: Job | null;
  readonly category: CatalogItem['category'] | null;
  readonly favoritesOnly: boolean;
  readonly favorites: ReadonlySet<string>;
}

export interface CategoryCount {
  readonly category: CatalogItem['category'];
  readonly count: number;
}

export interface JobCount {
  readonly job: Job;
  readonly count: number;
}

export interface BrowseResult {
  /** How many items match the query in each job. */
  readonly jobs: readonly JobCount[];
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
  const jobCounts = new Map<Job, number>();
  for (const i of byQuery) jobCounts.set(jobOf(i), (jobCounts.get(jobOf(i)) ?? 0) + 1);
  const jobs = JOBS.filter((j) => jobCounts.has(j)).map((job) => ({
    job,
    count: jobCounts.get(job)!,
  }));
  const inJob = o.job ? byQuery.filter((i) => jobOf(i) === o.job) : byQuery;
  const counts = new Map<CatalogItem['category'], number>();
  for (const i of inJob) counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
  const categories = [...counts]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => a.category.localeCompare(b.category));
  const shown = o.category ? inJob.filter((i) => i.category === o.category) : inJob;
  const sorted =
    q === ''
      ? [...shown].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      : shown;
  return { items: sorted.slice(0, DISPLAY_LIMIT), categories, jobs, total: sorted.length };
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
