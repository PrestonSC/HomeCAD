import type { CatalogItem } from '@homecad/core';

/** The longest stock length an item comes in, mm (for splitting runs that no single piece can span). */
export function longestStock(item: CatalogItem | undefined, fallback = 2438.4): number {
  const lengths = (item?.variants ?? []).flatMap((v) => (v.length ? [v.length] : []));
  return lengths.length ? Math.max(...lengths) : fallback;
}

/**
 * Splits a run into pieces no longer than `max`, each overlapping the next by `lap` (rebar laps, scarfed forms). Returns the
 * start and end of every piece along the run. A run that fits comes back as one piece.
 */
export function splitRun(length: number, max: number, lap = 0): Array<[number, number]> {
  if (length <= max + 1e-6) return [[0, length]];
  const out: Array<[number, number]> = [];
  let at = 0;
  while (at < length - 1e-6) {
    const end = Math.min(at + max, length);
    out.push([at, end]);
    if (end >= length - 1e-6) break;
    at = end - lap;
  }
  return out;
}

/** A catalog item's profile as `[wide, thin]` in mm (what a board lying flat shows), falling back to a 2x4. */
export function profileSize(item: CatalogItem | undefined): [number, number] {
  const p = item?.profile;
  if (p?.type === 'rect') return [p.width, p.thickness];
  if (p?.type === 'round') return [p.diameter, p.diameter];
  return [88.9, 38.1];
}
