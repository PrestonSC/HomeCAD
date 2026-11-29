import deckJoists from '../../data/span-tables/irc-deck-joists.json';

export interface SpanTable {
  readonly source: string;
  /** `false` while the numbers have not been checked against the adopted code. */
  readonly verified: boolean;
  readonly groups: Readonly<
    Record<
      string,
      { label: string; spans: Readonly<Record<string, Readonly<Record<string, number>>>> }
    >
  >;
}

export const DECK_JOIST_TABLE: SpanTable = deckJoists;

/** Species groups a catalog item can belong to: the seed catalog's PT lumber is southern pine, other lumber is the SPF group. */
export function spanGroupFor(itemId: string): string {
  return itemId.startsWith('pt-lumber') ? 'southern-pine' : 'dfl-hem-fir-spf';
}

/** `'lumber.spf.2x8'` → `'2x8'`; `undefined` for anything that is not dimensional lumber. */
export function nominalOf(itemId: string): string | undefined {
  return /\.(\d+x\d+)$/.exec(itemId)?.[1];
}

/** How far a joist may span: the allowed span for the nearest listed spacing at or above the one asked for. */
export function maxSpan(
  table: SpanTable,
  group: string,
  size: string,
  spacing: number,
): number | undefined {
  const row = table.groups[group]?.spans[size];
  if (!row) return undefined;
  const listed = Object.keys(row)
    .map((k) => ({ inches: Number(k), span: row[k]! }))
    .sort((a, b) => a.inches - b.inches);
  const inches = spacing / 25.4;
  // a spacing between two listed values takes the tighter (shorter) span of the wider spacing
  const hit = listed.find((l) => l.inches + 0.01 >= inches);
  return hit?.span;
}
