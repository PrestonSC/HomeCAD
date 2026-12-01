import type { PlannedSheet, StockPiece } from '@homecad/bom';

const r = (n: number): number => Math.round(n);

export interface Pattern<T> {
  /** The first one of its kind: what is drawn. */
  readonly piece: T;
  /** How many identical ones there are. */
  readonly count: number;
  /** Their positions in the plan, 1-based, in order. */
  readonly numbers: readonly number[];
}

function group<T>(items: readonly T[], signature: (t: T) => string): Pattern<T>[] {
  const by = new Map<string, { piece: T; numbers: number[] }>();
  items.forEach((t, i) => {
    const key = signature(t);
    const g = by.get(key);
    if (g) g.numbers.push(i + 1);
    else by.set(key, { piece: t, numbers: [i + 1] });
  });
  return [...by.values()].map((g) => ({
    piece: g.piece,
    count: g.numbers.length,
    numbers: g.numbers,
  }));
}

/** Boards that are bought the same length and cut the same way are one entry with a count, not a page of repeats. */
export function stockPatterns(stock: readonly StockPiece[]): Pattern<StockPiece>[] {
  return group(
    stock,
    (s) =>
      `${s.variantId}|${r(s.length)}|${s.cuts.map((c) => r(c.length)).join(',')}|${r(s.offcut)}`,
  );
}

/** Sheets cut the same way (the same pieces in the same places) are one entry with a count. */
export function sheetPatterns(sheets: readonly PlannedSheet[]): Pattern<PlannedSheet>[] {
  return group(
    sheets,
    (s) =>
      `${s.variantId}|${r(s.width)}x${r(s.length)}|` +
      s.placements.map((p) => `${r(p.x)},${r(p.y)},${r(p.width)},${r(p.height)}`).join(';'),
  );
}

/** `1, 4–9, 12`: a run of numbers as short as it can be said. */
export function rangeText(numbers: readonly number[]): string {
  const out: string[] = [];
  for (let i = 0; i < numbers.length;) {
    let j = i;
    while (j + 1 < numbers.length && numbers[j + 1] === numbers[j]! + 1) j++;
    out.push(
      j > i
        ? j > i + 1
          ? `${numbers[i]}–${numbers[j]}`
          : `${numbers[i]}, ${numbers[j]}`
        : `${numbers[i]}`,
    );
    i = j + 1;
  }
  return out.join(', ');
}

/** The cuts of a board by size: `3 × 1500 mm, 1 × 900 mm` (or in whatever units `fmt` writes). */
export function cutSummary(
  cuts: ReadonlyArray<{ length: number }>,
  fmt: (mm: number) => string = (mm) => `${r(mm)} mm`,
): string {
  const by = new Map<number, number>();
  for (const c of cuts) by.set(r(c.length), (by.get(r(c.length)) ?? 0) + 1);
  return [...by]
    .sort((a, b) => b[0] - a[0])
    .map(([len, n]) => (n > 1 ? `${n} × ${fmt(len)}` : fmt(len)))
    .join(', ');
}
