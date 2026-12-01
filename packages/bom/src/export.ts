import type { CutListEntry, MaterialList, SheetListEntry } from './material-list';

/** A CSV field: quoted when it holds a comma, quote, or line break; formulas are defused so a spreadsheet never runs one. */
export function csvField(value: string | number | undefined): string {
  if (value === undefined) return '';
  let s = typeof value === 'number' ? String(value) : value;
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s))
    s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

const row = (fields: readonly (string | number | undefined)[]): string =>
  fields.map(csvField).join(',');

/** The material list as CSV: one row per line, then the totals. Opens in Excel and Numbers. */
export function materialListCsv(list: MaterialList): string {
  const out = [
    row([
      'Item',
      'Variant',
      'Category',
      'Quantity',
      'Unit',
      'Needed',
      'Waste %',
      'Unit price',
      'Line total',
      'Used in',
    ]),
  ];
  for (const l of list.lines)
    out.push(
      row([
        l.name,
        l.variantLabel,
        l.category,
        l.quantity,
        l.purchaseUnit,
        l.netQuantity,
        Math.round(l.waste * 1000) / 10,
        l.unitPrice,
        l.extPrice,
        l.usage.map((u) => `${u.assemblyName ?? 'loose parts'} ×${u.count}`).join('; '),
      ]),
    );
  out.push(row([]));
  out.push(row(['Total', '', '', '', '', '', '', '', list.total]));
  if (list.tax !== undefined) out.push(row(['Tax', '', '', '', '', '', '', '', list.tax]));
  if (list.totalWithTax !== undefined)
    out.push(row(['Total with tax', '', '', '', '', '', '', '', list.totalWithTax]));
  return out.join('\r\n') + '\r\n';
}

/** The cut list as CSV: one row per cut, with the stock piece it comes from. */
export function cutListCsv(
  cuts: readonly CutListEntry[],
  sheets: readonly SheetListEntry[],
  /** How a length is written (the project's units); millimetres to the whole millimetre when not given. */
  fmt: (mm: number) => string | number = (mm) => Math.round(mm),
): string {
  const out = [row(['Item', 'Stock', 'Stock #', 'Label', 'Length', 'Width', 'Position'])];
  for (const c of cuts)
    c.plan.stock.forEach((s, i) => {
      for (const cut of s.cuts)
        out.push(
          row([
            c.name,
            `${s.variantId} (${fmt(s.length)})`,
            i + 1,
            cut.label,
            fmt(cut.length),
            '',
            fmt(cut.position),
          ]),
        );
    });
  for (const c of sheets)
    c.plan.sheets.forEach((s, i) => {
      for (const p of s.placements)
        out.push(
          row([
            c.name,
            `${s.variantId} (${fmt(s.width)} × ${fmt(s.length)})`,
            i + 1,
            p.label,
            fmt(p.height),
            fmt(p.width),
            `${fmt(p.x)}, ${fmt(p.y)}${p.rotated ? ' (turned)' : ''}`,
          ]),
        );
    });
  return out.join('\r\n') + '\r\n';
}

/** The material list as JSON, the same shape the sync package publishes. Fields in a fixed order, so the file is stable. */
export function materialListJson(list: MaterialList): string {
  return JSON.stringify(list, null, 2) + '\n';
}
