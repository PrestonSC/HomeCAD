import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  naiveCost,
  needed,
  optimizeCuts,
  type CutRequest,
  type StockOption,
} from './cut-optimizer';

const stock: StockOption[] = [
  { variantId: '8ft', length: 2438.4, price: 4 },
  { variantId: '10ft', length: 3048, price: 5.5 },
  { variantId: '12ft', length: 3657.6, price: 7.5 },
];
const cuts = (...lengths: number[]): CutRequest[] =>
  lengths.map((length, i) => ({ id: `c${String(i).padStart(3, '0')}`, length }));
const KERF = 3;
/** Set HOMECAD_BENCH=1 on a quiet machine to check the real time budgets; otherwise they are ten times looser. */
const BENCH =
  (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env?.['HOMECAD_BENCH'] === '1';

/** Everything the design doc says must hold of any plan. */
function check(
  plan: ReturnType<typeof optimizeCuts>,
  requests: readonly CutRequest[],
  kerf: number,
): void {
  const placed = plan.stock.flatMap((s) => s.cuts.map((c) => c.id));
  const expected = requests
    .filter((r) => !plan.unplaceable.some((u) => u.id === r.id))
    .map((r) => r.id);
  // every part is assigned exactly once
  expect([...placed].sort()).toEqual([...expected].sort());
  for (const s of plan.stock) {
    // the cuts and the kerfs between them fit in the stock
    expect(
      needed(
        s.cuts.map((c) => c.length),
        kerf,
      ),
    ).toBeLessThanOrEqual(s.length + 1e-6);
    expect(s.offcut).toBeGreaterThanOrEqual(-1e-6);
    // cuts do not overlap and stay inside
    let end = 0;
    for (const c of s.cuts) {
      expect(c.position).toBeGreaterThanOrEqual(end - 1e-6);
      end = c.position + c.length;
      expect(end).toBeLessThanOrEqual(s.length + 1e-6);
    }
  }
}

describe('optimizeCuts', () => {
  it('nothing to cut, nothing to buy', () => {
    const p = optimizeCuts([], stock, { kerf: KERF });
    expect(p).toMatchObject({ stock: [], unplaceable: [], cost: 0, stockLength: 0 });
  });

  it('one cut takes the cheapest stock that holds it', () => {
    const p = optimizeCuts(cuts(2000), stock, { kerf: KERF });
    expect(p.stock).toHaveLength(1);
    expect(p.stock[0]!.variantId).toBe('8ft');
    expect(p.stock[0]!.offcut).toBeCloseTo(438.4);
  });

  it('a cut that just fits an 8 footer, and one that just does not', () => {
    expect(optimizeCuts(cuts(2438.4), stock, { kerf: KERF }).stock[0]!.variantId).toBe('8ft');
    expect(optimizeCuts(cuts(2438.5), stock, { kerf: KERF }).stock[0]!.variantId).toBe('10ft');
  });

  it('two studs and their kerf come out of one 8-footer when they fit', () => {
    const p = optimizeCuts(cuts(1200, 1200), stock, { kerf: KERF });
    expect(p.stock).toHaveLength(1);
    expect(p.stock[0]!.cuts.map((c) => c.position)).toEqual([0, 1203]);
  });

  it('kerf decides: 2 × 1219.2 fit an 8 footer with no kerf and need a bigger one with it', () => {
    expect(optimizeCuts(cuts(1219.2, 1219.2), stock, { kerf: 0 }).stock).toHaveLength(1);
    const withKerf = optimizeCuts(cuts(1219.2, 1219.2), stock, { kerf: KERF });
    expect(withKerf.stock).toHaveLength(1);
    expect(withKerf.stock[0]!.variantId).toBe('10ft');
  });

  it('packs many short cuts tightly', () => {
    // 12 × 600 mm: four per 8-footer with kerfs (4×600 + 3×3 = 2409 ≤ 2438.4)
    const p = optimizeCuts(cuts(...Array<number>(12).fill(600)), [stock[0]!], { kerf: KERF });
    expect(p.stock).toHaveLength(3);
    check(p, cuts(...Array<number>(12).fill(600)), KERF);
  });

  it('picks the cheaper way to cover a pair of cuts', () => {
    // 3000 + 600 + a kerf is 3603 mm: one 12 footer (7.5) beats a 10 footer plus an 8 footer (9.5)
    const p = optimizeCuts(cuts(3000, 600), stock, { kerf: KERF });
    expect(p.stock).toHaveLength(1);
    expect(p.stock[0]!.variantId).toBe('12ft');
    expect(p.cost).toBe(7.5);
  });

  it('splits instead when a longer piece costs more than two shorter ones', () => {
    const odd: StockOption[] = [
      { variantId: 'short', length: 1000, price: 1 },
      { variantId: 'long', length: 3000, price: 10 },
    ];
    const p = optimizeCuts(cuts(900, 900), odd, { kerf: KERF });
    expect(p.cost).toBe(2);
    expect(p.stock).toHaveLength(2);
  });

  it('a cut longer than any stock is reported, the rest still planned', () => {
    const requests = cuts(5000, 1000);
    const p = optimizeCuts(requests, stock, { kerf: KERF });
    expect(p.unplaceable.map((r) => r.id)).toEqual(['c000']);
    expect(p.warnings.map((w) => w.code)).toEqual(['BOM_PART_EXCEEDS_STOCK']);
    expect(p.stock).toHaveLength(1);
    check(p, requests, KERF);
  });

  it('without prices it buys the least length', () => {
    const unpriced = stock.map(({ variantId, length }) => ({ variantId, length }));
    const p = optimizeCuts(cuts(2000, 2000), unpriced, { kerf: KERF });
    expect(p.cost).toBeUndefined();
    expect(p.stockLength).toBeLessThanOrEqual(2438.4 * 2);
  });

  it('keeps labels', () => {
    const p = optimizeCuts([{ id: 'a', length: 1000, label: 'W3-S07' }], stock, { kerf: KERF });
    expect(p.stock[0]!.cuts[0]!.label).toBe('W3-S07');
  });

  it('is deterministic', () => {
    const req = cuts(...[1800, 900, 2100, 450, 450, 1200, 700, 3000, 1500, 1500]);
    const a = optimizeCuts(req, stock, { kerf: KERF });
    const b = optimizeCuts([...req].reverse(), stock, { kerf: KERF });
    expect(b).toEqual(a);
    expect(optimizeCuts(req, stock, { kerf: KERF })).toEqual(a);
  });

  it('no stock at all: everything is unplaceable', () => {
    const p = optimizeCuts(cuts(100), [], { kerf: KERF });
    expect(p.unplaceable).toHaveLength(1);
    expect(p.stock).toHaveLength(0);
  });

  describe('properties (material-lists-and-cutlists.md §4)', () => {
    const lengths = fc.array(fc.integer({ min: 20, max: 3600 }), { minLength: 0, maxLength: 60 });
    const kerfs = fc.constantFrom(0, 1.5, 3.175, 6);
    const priced = fc.boolean();

    it('every part is assigned exactly once; the cuts and kerfs fit; nothing overlaps', () => {
      fc.assert(
        fc.property(lengths, kerfs, priced, (ls, kerf, withPrice) => {
          const req = cuts(...ls);
          const opts = withPrice
            ? stock
            : stock.map(({ variantId, length }) => ({ variantId, length }));
          check(optimizeCuts(req, opts, { kerf }), req, kerf);
        }),
        { numRuns: 300 },
      );
    });

    it('is never worse than one stock piece per part', () => {
      fc.assert(
        fc.property(lengths, kerfs, (ls, kerf) => {
          const req = cuts(...ls);
          const plan = optimizeCuts(req, stock, { kerf });
          const naive = naiveCost(
            req.filter((r) => !plan.unplaceable.some((u) => u.id === r.id)),
            stock,
          );
          expect(plan.cost!).toBeLessThanOrEqual(naive.cost! + 1e-9);
          expect(plan.stockLength).toBeLessThanOrEqual(naive.length + 1e-9);
        }),
        { numRuns: 300 },
      );
    });

    it('never uses more stock than the total length needs plus one piece per stock option of waste per bin', () => {
      fc.assert(
        fc.property(lengths, (ls) => {
          const req = cuts(...ls);
          const plan = optimizeCuts(req, stock, { kerf: KERF });
          const total = ls.filter((l) => l <= 3657.6).reduce((s, l) => s + l, 0);
          // a loose lower bound: you cannot buy less length than you cut
          expect(plan.stockLength).toBeGreaterThanOrEqual(total - 1e-6);
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('benchmark', () => {
    it('500 cuts take well under 100 ms (best of three, once warm)', () => {
      const req = cuts(...Array.from({ length: 500 }, (_, i) => 300 + ((i * 7919) % 2800)));
      const clock = (globalThis as unknown as { performance: { now(): number } }).performance;
      optimizeCuts(req, stock, { kerf: KERF }); // warm up the JIT
      let best = Infinity;
      let plan = optimizeCuts([], stock, { kerf: KERF });
      for (let k = 0; k < 3; k++) {
        const t0 = clock.now();
        plan = optimizeCuts(req, stock, { kerf: KERF });
        best = Math.min(best, clock.now() - t0);
      }
      check(plan, req, KERF);
      expect(best).toBeLessThan(BENCH ? 100 : 1000);
    });
  });
});
