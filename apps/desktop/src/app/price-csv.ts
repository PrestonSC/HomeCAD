import type { CatalogResolver } from '@homecad/catalog';

/** Where a price comes from, in words a person can act on. */
export function priceSourceText(
  price: { source?: string | undefined; asOf?: string | undefined } | undefined,
  overridden = false,
): string {
  if (overridden) return 'Your price for this project';
  if (!price) return 'No price';
  const when = price.asOf ? ` (${price.asOf})` : '';
  switch (price.source) {
    case 'placeholder':
      return `Placeholder estimate${when}: not a live store price`;
    case 'user':
      return `Entered by you${when}`;
    case undefined:
      return `Catalog price${when}`;
    default:
      return `${price.source}${when}`;
  }
}

const quote = (s: string): string => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** Every item and variant with the price in use, as a spreadsheet to edit and bring back. */
export function pricesCsv(resolver: CatalogResolver): string {
  const rows = ['item,variant,name,label,price,currency,source'];
  for (const item of resolver.items()) {
    for (const v of item.variants) {
      const effective = resolver.price(item.id, v.id);
      const own = effective !== v.price;
      rows.push(
        [
          item.id,
          v.id,
          item.name,
          v.label,
          effective ? String(effective.amount) : '',
          effective?.currency ?? v.price?.currency ?? 'USD',
          own ? 'project' : (v.price?.source ?? 'catalog'),
        ]
          .map(quote)
          .join(','),
      );
    }
  }
  return rows.join('\n') + '\n';
}

/** Splits one CSV line, with quotes. */
function cells(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

export interface PriceChange {
  readonly item: string;
  readonly variant: string;
  readonly amount: number;
  readonly currency: string;
}

/**
 * The prices in an edited sheet that differ from the ones in use. Only `item`, `variant` and `price` matter (and `currency`, if there);
 * rows for items or variants that do not exist are counted as skipped.
 */
export function pricesFromCsv(
  text: string,
  resolver: CatalogResolver,
): { changes: PriceChange[]; skipped: number; unchanged: number } {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '');
  const head = cells(lines[0] ?? '').map((h) => h.trim().toLowerCase());
  const col = (n: string): number => head.indexOf(n);
  const [ci, cv, cp, cc] = [col('item'), col('variant'), col('price'), col('currency')];
  const changes: PriceChange[] = [];
  let skipped = 0;
  let unchanged = 0;
  if (ci < 0 || cv < 0 || cp < 0)
    return { changes, skipped: Math.max(0, lines.length - 1), unchanged };
  for (const line of lines.slice(1)) {
    const c = cells(line);
    const item = resolver.get(c[ci] ?? '');
    const variant = item?.variants.find((v) => v.id === (c[cv] ?? ''));
    const raw = (c[cp] ?? '').replace(/[$,\s]/g, '');
    const amount = Number(raw);
    if (!item || !variant || raw === '' || !Number.isFinite(amount) || amount < 0) {
      skipped++;
      continue;
    }
    const now = resolver.price(item.id, variant.id);
    if (now && Math.abs(now.amount - amount) < 0.005) {
      unchanged++;
      continue;
    }
    changes.push({
      item: item.id,
      variant: variant.id,
      amount,
      currency: (cc >= 0 ? c[cc] : '') || now?.currency || 'USD',
    });
  }
  return { changes, skipped, unchanged };
}
