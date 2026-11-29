import type { MaterialLine } from '@homecad/bom';

export type SortKey = 'name' | 'quantity' | 'price' | 'total';
export type GroupBy = 'category' | 'department' | 'assembly' | 'phase';

export interface LineGroup {
  readonly key: string;
  readonly lines: readonly MaterialLine[];
  /** Σ of the priced lines in the group. */
  readonly total: number;
}

const OTHER = 'Other';
const LOOSE = 'Loose parts';

/** The group a line is shown under. For assemblies, the one that uses the most of it. */
export function groupKeyOf(line: MaterialLine, groupBy: GroupBy): string {
  switch (groupBy) {
    case 'department':
      return line.department ?? OTHER;
    case 'assembly': {
      const top = [...line.usage].sort((a, b) => b.count - a.count)[0];
      return top ? (top.assemblyName ?? LOOSE) : LOOSE;
    }
    default:
      return line.category;
  }
}

/** Lines that match what was typed: every word must appear in the name, variant, category or an assembly it is used in. */
export function filterLines(lines: readonly MaterialLine[], text: string): MaterialLine[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...lines];
  return lines.filter((l) => {
    const hay = [
      l.name,
      l.variantLabel,
      l.category,
      l.department ?? '',
      ...l.usage.map((u) => u.assemblyName ?? ''),
    ]
      .join(' ')
      .toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

const VALUE: Record<SortKey, (l: MaterialLine) => string | number> = {
  name: (l) => l.name.toLowerCase(),
  quantity: (l) => l.quantity,
  price: (l) => l.unitPrice ?? -1,
  total: (l) => l.extPrice ?? -1,
};

/** Sorted copy. Ties keep the line key order, so the table never shuffles. */
export function sortLines(
  lines: readonly MaterialLine[],
  key: SortKey,
  dir: 'asc' | 'desc',
): MaterialLine[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...lines].sort((a, b) => {
    const x = VALUE[key](a);
    const y = VALUE[key](b);
    const c = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number);
    return c * sign || a.lineKey.localeCompare(b.lineKey);
  });
}

/** Filters, sorts and groups the lines for display. Groups are in alphabetical order. */
export function arrangeLines(
  lines: readonly MaterialLine[],
  opts: {
    readonly text: string;
    readonly sort: SortKey;
    readonly dir: 'asc' | 'desc';
    readonly groupBy: GroupBy;
  },
): LineGroup[] {
  const groups = new Map<string, MaterialLine[]>();
  for (const l of sortLines(filterLines(lines, opts.text), opts.sort, opts.dir)) {
    const key = groupKeyOf(l, opts.groupBy);
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, ls]) => ({
      key,
      lines: ls,
      total: Math.round(ls.reduce((s, l) => s + (l.extPrice ?? 0), 0) * 100) / 100,
    }));
}

export const money = (n: number, currency = 'USD'): string =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);
