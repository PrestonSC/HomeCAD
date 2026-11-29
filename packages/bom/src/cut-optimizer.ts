import type { Diagnostic } from '@homecad/core';

/** One length of stock you can buy. */
export interface StockOption {
  readonly variantId: string;
  /** mm. */
  readonly length: number;
  /** Per piece. Without prices the cheapest plan is the one that buys the least length. */
  readonly price?: number;
}

export interface CutRequest {
  readonly id: string;
  readonly length: number;
  readonly label?: string;
}

export interface PlacedCut {
  readonly id: string;
  readonly length: number;
  readonly label?: string;
  /** Distance from the start of the stock piece, mm. */
  readonly position: number;
}

export interface StockPiece {
  readonly variantId: string;
  readonly length: number;
  readonly price?: number;
  readonly cuts: readonly PlacedCut[];
  /** What is left after the cuts and the kerfs between them. */
  readonly offcut: number;
}

export interface CutPlan {
  readonly stock: readonly StockPiece[];
  /** Cuts longer than the longest stock: they could not be placed. */
  readonly unplaceable: readonly CutRequest[];
  /** Σ price of the stock bought, or `undefined` if any option had no price. */
  readonly cost: number | undefined;
  /** Σ length of the stock bought, mm. */
  readonly stockLength: number;
  readonly warnings: readonly Diagnostic[];
}

export interface CutOptions {
  /** Width of the saw blade, mm. Each cut between two pieces uses this much. */
  readonly kerf: number;
  /** An offcut shorter than this counts as scrap. Informational only here. */
  readonly minOffcut?: number;
}

/** The length a set of cuts needs: their lengths plus a kerf between each pair. */
export const needed = (lengths: readonly number[], kerf: number): number =>
  lengths.reduce((s, l) => s + l, 0) + kerf * Math.max(0, lengths.length - 1);

interface Bin {
  option: StockOption;
  cuts: CutRequest[];
  used: number;
}

const EPS = 1e-9;

/**
 * What a stock piece costs for comparing plans: its price when every option has one, otherwise its length (so an unpriced
 * catalog still buys as little as it can).
 */
type Cost = (o: StockOption) => number;
const costFn = (options: readonly StockOption[]): Cost =>
  options.every((o) => o.price !== undefined) ? (o) => o.price! : (o) => o.length;

/** Whether option `a` costs less than `b` (the shorter wins a tie). */
const cheaperBy =
  (cost: Cost) =>
  (a: StockOption, b: StockOption): boolean =>
    cost(a) < cost(b) - 1e-12 || (Math.abs(cost(a) - cost(b)) <= 1e-12 && a.length < b.length);

/** The cheapest stock option that can hold `req` mm. */
function smallestFitting(
  options: readonly StockOption[],
  req: number,
  cheaper = cheaperBy(costFn(options)),
): StockOption | undefined {
  let best: StockOption | undefined;
  for (const o of options) if (o.length + EPS >= req && (!best || cheaper(o, best))) best = o;
  return best;
}

/**
 * Plans how to cut a set of pieces from the stock lengths you can buy (material-lists-and-cutlists.md §4): first-fit
 * decreasing, then a few passes that try to empty the emptiest piece into the others and to swap each piece for the cheapest
 * length that still holds its cuts. Fully deterministic (no clock, no randomness): the same request gives the same plan.
 */
export function optimizeCuts(
  requests: readonly CutRequest[],
  options: readonly StockOption[],
  opts: CutOptions,
): CutPlan {
  const kerf = Math.max(0, opts.kerf);
  const cost = costFn(options);
  const cheaper = cheaperBy(cost);
  const rate = (o: StockOption): number => cost(o) / o.length;
  const stocks = [...options]
    .filter((o) => o.length > 0)
    .sort((a, b) => a.length - b.length || a.variantId.localeCompare(b.variantId));
  const longest = stocks.reduce((m, o) => Math.max(m, o.length), 0);
  const warnings: Diagnostic[] = [];
  const unplaceable: CutRequest[] = [];
  const todo: CutRequest[] = [];
  for (const r of requests) {
    if (r.length > longest + EPS) {
      unplaceable.push(r);
      warnings.push({
        severity: 'error',
        code: 'BOM_PART_EXCEEDS_STOCK',
        message: `${r.label ?? r.id}: ${Math.round(r.length)} mm is longer than the longest stock (${Math.round(longest)} mm)`,
        entityId: r.id,
      });
    } else todo.push(r);
  }
  todo.sort((a, b) => b.length - a.length || a.id.localeCompare(b.id));

  // the stock to open when nothing fits: the lowest cost per mm among those long enough
  const opener = (len: number): StockOption => {
    let best: StockOption | undefined;
    for (const o of stocks)
      if (
        o.length + EPS >= len &&
        (!best ||
          rate(o) < rate(best) - 1e-12 ||
          (Math.abs(rate(o) - rate(best)) <= 1e-12 && o.length < best.length))
      )
        best = o;
    return best!;
  };

  const bins: Bin[] = [];
  const fits = (b: Bin, len: number): boolean =>
    b.used + (b.cuts.length > 0 ? kerf : 0) + len <= b.option.length + EPS;
  const add = (b: Bin, r: CutRequest): void => {
    b.used += (b.cuts.length > 0 ? kerf : 0) + r.length;
    b.cuts.push(r);
  };

  for (const r of todo) {
    // best fit: the bin that ends up with the least room left
    let target: Bin | undefined;
    for (const b of bins)
      if (
        fits(b, r.length) &&
        (!target || b.option.length - b.used < target.option.length - target.used)
      )
        target = b;
    if (target) add(target, r);
    else {
      const b: Bin = { option: opener(r.length), cuts: [], used: 0 };
      add(b, r);
      bins.push(b);
    }
  }

  // improvement: empty the emptiest bin into the others; repeat while it helps. A fixed number of passes, so it is deterministic.
  for (let pass = 0; pass < 20; pass++) {
    let improved = false;
    const order = [...bins].sort((a, b) => a.used - b.used);
    // the most room any piece has for one more cut: a victim whose longest cut is longer than that cannot move anywhere
    let maxRoom = 0;
    for (const b of bins)
      maxRoom = Math.max(maxRoom, b.option.length - b.used - (b.cuts.length > 0 ? kerf : 0));
    for (const victim of order) {
      if (victim.cuts.some((c) => c.length > maxRoom + EPS)) continue;
      // try to place every cut of the victim elsewhere. Only the bins that receive a cut are tracked, so a failed attempt (the
      // usual case: the longest cut fits nowhere) costs one scan and no copying
      const usedNow = new Map<Bin, number>();
      const countNow = new Map<Bin, number>();
      const moves: Array<[CutRequest, Bin]> = [];
      let ok = true;
      for (const c of [...victim.cuts].sort(
        (a, b) => b.length - a.length || a.id.localeCompare(b.id),
      )) {
        let t: Bin | undefined;
        let tRoom = 0;
        for (const b of bins) {
          if (b === victim) continue;
          const used = usedNow.get(b) ?? b.used;
          const extra = ((countNow.get(b) ?? b.cuts.length) > 0 ? kerf : 0) + c.length;
          const room = b.option.length - used;
          if (used + extra <= b.option.length + EPS && (!t || room < tRoom)) {
            t = b;
            tRoom = room;
          }
        }
        if (!t) {
          ok = false;
          break;
        }
        const n = countNow.get(t) ?? t.cuts.length;
        usedNow.set(t, (usedNow.get(t) ?? t.used) + (n > 0 ? kerf : 0) + c.length);
        countNow.set(t, n + 1);
        moves.push([c, t]);
      }
      if (ok && victim.cuts.length > 0) {
        for (const [c, t] of moves) add(t, c);
        bins.splice(bins.indexOf(victim), 1);
        improved = true;
        break;
      }
    }
    if (!improved) break;
  }

  // every bin gets the cheapest stock that still holds its cuts
  const downsize = (): void => {
    for (const b of bins) {
      const best = smallestFitting(
        stocks,
        needed(
          b.cuts.map((c) => c.length),
          kerf,
        ),
        cheaper,
      );
      if (best && cheaper(best, b.option)) b.option = best;
    }
  };
  downsize();

  // two pieces whose cuts fit one longer, cheaper piece are replaced by it
  for (let pass = 0; pass < 4; pass++) {
    let merged = false;
    for (let i = 0; i < bins.length; i++)
      for (let j = i + 1; j < bins.length; j++) {
        const a = bins[i]!;
        const b = bins[j]!;
        // both pieces' cuts together need this much (a piece's `used` already counts the kerfs between its cuts); nothing is
        // copied until a merge is certain, because this runs for every pair of pieces
        const req = a.used + b.used + (a.cuts.length > 0 && b.cuts.length > 0 ? kerf : 0);
        if (req > longest + EPS) continue;
        const best = smallestFitting(stocks, req, cheaper);
        if (best && cost(best) < cost(a.option) + cost(b.option) - 1e-12) {
          bins[i] = { option: best, cuts: [...a.cuts, ...b.cuts], used: req };
          bins.splice(j, 1);
          j--;
          merged = true;
        }
      }
    if (!merged) break;
  }
  downsize();

  const stock: StockPiece[] = bins
    .map((b) => {
      const cuts = [...b.cuts].sort((x, y) => y.length - x.length || x.id.localeCompare(y.id));
      let at = 0;
      const placed: PlacedCut[] = cuts.map((c) => {
        const p: PlacedCut = {
          id: c.id,
          length: c.length,
          ...(c.label !== undefined ? { label: c.label } : {}),
          position: at,
        };
        at += c.length + kerf;
        return p;
      });
      return {
        variantId: b.option.variantId,
        length: b.option.length,
        ...(b.option.price !== undefined ? { price: b.option.price } : {}),
        cuts: placed,
        offcut:
          b.option.length -
          needed(
            cuts.map((c) => c.length),
            kerf,
          ),
      };
    })
    .sort(
      (a, b) =>
        b.length - a.length ||
        a.variantId.localeCompare(b.variantId) ||
        a.cuts[0]!.id.localeCompare(b.cuts[0]!.id),
    );

  const priced = stock.every((s) => s.price !== undefined);
  return {
    stock,
    unplaceable,
    cost: priced ? stock.reduce((sum, s) => sum + s.price!, 0) : undefined,
    stockLength: stock.reduce((sum, s) => sum + s.length, 0),
    warnings,
  };
}

/** What buying one stock piece per cut would cost: the plan must never be worse than this. */
export function naiveCost(
  requests: readonly CutRequest[],
  options: readonly StockOption[],
): { cost: number | undefined; length: number } {
  let cost: number | undefined = 0;
  let length = 0;
  for (const r of requests) {
    const o = smallestFitting(options, r.length);
    if (!o) continue;
    length += o.length;
    cost = cost === undefined || o.price === undefined ? undefined : cost + o.price;
  }
  return { cost, length };
}
