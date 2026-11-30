import type { MaterialLine, MaterialList } from './material-list';

export type DiffKind = 'added' | 'removed' | 'changed' | 'same';

/** One item of two lists side by side. */
export interface DiffRow {
  readonly lineKey: string;
  readonly name: string;
  readonly variantLabel: string;
  readonly kind: DiffKind;
  /** What to buy in each list (0 when the list does not have it). */
  readonly quantityA: number;
  readonly quantityB: number;
  readonly purchaseUnit: string;
  /** Price of the line in each list. */
  readonly costA: number;
  readonly costB: number;
  /** `costB − costA`: positive when B costs more. */
  readonly delta: number;
}

export interface ListDiff {
  readonly rows: readonly DiffRow[];
  readonly totalA: number;
  readonly totalB: number;
  readonly delta: number;
  readonly counts: Readonly<Record<DiffKind, number>>;
  /** Lines in either list that have no price, so the totals may be low. */
  readonly unpriced: number;
}

const cost = (l: MaterialLine | undefined): number => l?.extPrice ?? 0;

/**
 * Two material lists compared line by line (design options, or the same plan before and after an edit): what only one has, what
 * changes in quantity, and the difference in cost. Rows are sorted with the biggest cost change first.
 */
export function diffMaterialLists(a: MaterialList, b: MaterialList): ListDiff {
  const byKeyA = new Map(a.lines.map((l) => [l.lineKey, l] as const));
  const byKeyB = new Map(b.lines.map((l) => [l.lineKey, l] as const));
  const keys = new Set([...byKeyA.keys(), ...byKeyB.keys()]);
  const rows: DiffRow[] = [];
  for (const key of keys) {
    const la = byKeyA.get(key);
    const lb = byKeyB.get(key);
    const any = (lb ?? la)!;
    const kind: DiffKind = !la
      ? 'added'
      : !lb
        ? 'removed'
        : la.quantity !== lb.quantity
          ? 'changed'
          : 'same';
    rows.push({
      lineKey: key,
      name: any.name,
      variantLabel: any.variantLabel,
      kind,
      quantityA: la?.quantity ?? 0,
      quantityB: lb?.quantity ?? 0,
      purchaseUnit: any.purchaseUnit,
      costA: cost(la),
      costB: cost(lb),
      delta: cost(lb) - cost(la),
    });
  }
  rows.sort((p, q) => Math.abs(q.delta) - Math.abs(p.delta) || p.name.localeCompare(q.name));
  const counts: Record<DiffKind, number> = { added: 0, removed: 0, changed: 0, same: 0 };
  for (const r of rows) counts[r.kind]++;
  return {
    rows,
    totalA: a.total,
    totalB: b.total,
    delta: b.total - a.total,
    counts,
    unpriced: a.unpricedLines + b.unpricedLines,
  };
}
