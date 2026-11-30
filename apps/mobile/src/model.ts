import { lineStatus, type LineStatus } from '@homecad/sync';

/** A line of a list as the screen needs it (the database row, in camelCase). */
export interface Item {
  readonly id: string;
  readonly lineKey: string;
  readonly origin: 'desktop' | 'mobile';
  readonly name: string;
  readonly variantLabel: string | null;
  readonly category: string | null;
  readonly department: string | null;
  readonly quantity: number;
  readonly purchaseUnit: string | null;
  readonly unitPrice: number | null;
  readonly extPrice: number | null;
  readonly purchasedQty: number;
  readonly notes: string | null;
  readonly userNotes: string | null;
  readonly removedInRevision: number | null;
  readonly sortOrder: number;
}

export interface ListSummary {
  readonly id: string;
  readonly name: string;
  readonly scopeDescription: string | null;
  readonly revision: number;
  readonly status: 'active' | 'completed' | 'archived';
  readonly total: number | null;
  readonly currency: string;
  readonly updatedAt: string;
  readonly projectName: string;
}

export const statusOf = (i: Item): LineStatus =>
  lineStatus({
    quantity: i.quantity,
    purchasedQty: i.purchasedQty,
    removed: i.removedInRevision !== null,
  });

export type GroupBy = 'category' | 'department' | 'none';

export interface Section {
  readonly key: string;
  readonly items: readonly Item[];
}

export interface Arranged {
  readonly sections: readonly Section[];
  /** Lines the desktop took off the plan on a later publish: shown apart, struck through, with what was already bought. */
  readonly removed: readonly Item[];
  readonly hiddenCount: number;
}

const OTHER = 'Other';

/** Searches by every word in the name, variant, category or notes. */
export function matches(i: Item, text: string): boolean {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = [i.name, i.variantLabel, i.category, i.department, i.userNotes, i.notes]
    .join(' ')
    .toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Groups, filters and orders a list's lines: done lines can be hidden, removed lines go to their own section. */
export function arrange(
  items: readonly Item[],
  opts: { groupBy: GroupBy; search: string; hidePurchased: boolean },
): Arranged {
  const live = items.filter((i) => i.removedInRevision === null);
  const removed = items
    .filter((i) => i.removedInRevision !== null && (i.purchasedQty > 0 || true))
    .filter((i) => matches(i, opts.search))
    .sort((a, b) => a.name.localeCompare(b.name));
  let hiddenCount = 0;
  const shown = live.filter((i) => {
    if (!matches(i, opts.search)) return false;
    if (opts.hidePurchased && (statusOf(i) === 'done' || statusOf(i) === 'extra')) {
      hiddenCount++;
      return false;
    }
    return true;
  });
  const key = (i: Item): string =>
    opts.groupBy === 'none'
      ? ''
      : ((opts.groupBy === 'department' ? i.department : i.category) ?? OTHER);
  const groups = new Map<string, Item[]>();
  for (const i of [...shown].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
  ))
    groups.set(key(i), [...(groups.get(key(i)) ?? []), i]);
  const sections = [...groups]
    .sort(([a], [b]) => (a === OTHER ? 1 : b === OTHER ? -1 : a.localeCompare(b)))
    .map(([k, v]) => ({ key: k, items: v }));
  return { sections, removed, hiddenCount };
}

/** Lines bought in full over lines in all (not counting what was removed); extra lines count as done. */
export function progress(items: readonly Item[]): { done: number; total: number } {
  const live = items.filter((i) => i.removedInRevision === null);
  return {
    total: live.length,
    done: live.filter((i) => ['done', 'extra'].includes(statusOf(i))).length,
  };
}

/** What a tap on a line's box does: bought in full, or back to nothing. */
export const toggledQty = (i: Item): number => (i.purchasedQty >= i.quantity ? 0 : i.quantity);

/** A step up or down, never below nothing; a fractional line (bags of sand) steps by 1 at most. */
export const stepQty = (i: Item, by: 1 | -1): number =>
  Math.max(0, Math.round((i.purchasedQty + by) * 1000) / 1000);

export const money = (n: number | null, currency = 'USD'): string =>
  n === null ? '' : new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);

export const qtyText = (n: number): string =>
  Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);

/** The desktop's line keys never start with this; ad-hoc lines made on the phone always do, so a republish never touches them. */
export const MOBILE_PREFIX = 'mobile:';
