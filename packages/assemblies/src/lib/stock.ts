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
  if (p?.type === 'polygon') {
    const xs = p.points.map((q) => q.x);
    const ys = p.points.map((q) => q.y);
    return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  }
  return [88.9, 38.1];
}

/**
 * Splits a run into pieces no longer than `max`, breaking at the supports (joists, posts) so that every joint has something to
 * rest on. `supports` are distances from the start of the run. `shift` shortens the first piece, to stagger neighbouring runs.
 * When no support lies within reach the break is made at the limit and `unsupported` counts it.
 */
export function splitAtSupports(
  length: number,
  supports: readonly number[],
  max: number,
  shift = 0,
): { pieces: Array<[number, number]>; unsupported: number } {
  if (length <= max + 1e-6) return { pieces: [[0, length]], unsupported: 0 }; // fits whole: nothing to stagger
  const sorted = [...supports].filter((s) => s > 1e-6 && s < length - 1e-6).sort((a, b) => a - b);
  const pieces: Array<[number, number]> = [];
  let unsupported = 0;
  let cur = 0;
  let first = true;
  while (cur < length - 1e-6) {
    const limit = cur + max - (first ? Math.min(shift, max / 2) : 0);
    first = false;
    if (length <= limit + 1e-6) {
      pieces.push([cur, length]);
      break;
    }
    let cut = -1;
    for (const s of sorted) if (s > cur + 1e-6 && s <= limit + 1e-6) cut = s;
    if (cut < 0) {
      cut = limit;
      unsupported++;
    }
    pieces.push([cur, cut]);
    cur = cut;
  }
  return { pieces, unsupported };
}
