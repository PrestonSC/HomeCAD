import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nestSheets, type PieceRequest, type SheetOption, type SheetPlan } from './sheet-nesting';

const sheet4x8: SheetOption = { variantId: '4x8', width: 1219.2, length: 2438.4, price: 40 };
const KERF = 3;
/** Set HOMECAD_BENCH=1 on a quiet machine to check the real time budgets; otherwise they are ten times looser. */
const BENCH =
  (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env?.['HOMECAD_BENCH'] === '1';
const piece = (id: string, width: number, height: number, canRotate = false): PieceRequest => ({
  id,
  width,
  height,
  canRotate,
});

/** Everything the design doc says must hold of any layout. */
function check(plan: SheetPlan, requests: readonly PieceRequest[], kerf: number): void {
  const placed = plan.sheets.flatMap((s) => s.placements.map((p) => p.id));
  const expected = requests
    .filter((r) => !plan.unplaceable.some((u) => u.id === r.id))
    .map((r) => r.id);
  expect([...placed].sort()).toEqual([...expected].sort()); // each piece exactly once
  const byId = new Map(requests.map((r) => [r.id, r]));
  for (const s of plan.sheets) {
    expect(s.utilization).toBeGreaterThan(0);
    expect(s.utilization).toBeLessThanOrEqual(1 + 1e-9);
    for (const p of s.placements) {
      // inside the sheet
      expect(p.x).toBeGreaterThanOrEqual(-1e-6);
      expect(p.y).toBeGreaterThanOrEqual(-1e-6);
      expect(p.x + p.width).toBeLessThanOrEqual(s.width + 1e-6);
      expect(p.y + p.height).toBeLessThanOrEqual(s.length + 1e-6);
      // grain respected: turned only if allowed, and the size matches
      const req = byId.get(p.id)!;
      if (p.rotated) {
        expect(req.canRotate).toBe(true);
        expect([p.width, p.height]).toEqual([req.height, req.width]);
      } else expect([p.width, p.height]).toEqual([req.width, req.height]);
    }
    // no two pieces overlap, and neighbours are a saw cut apart
    for (let i = 0; i < s.placements.length; i++)
      for (let j = i + 1; j < s.placements.length; j++) {
        const a = s.placements[i]!;
        const b = s.placements[j]!;
        const gapX = Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width));
        const gapY = Math.max(a.y - (b.y + b.height), b.y - (a.y + a.height));
        expect(Math.max(gapX, gapY)).toBeGreaterThanOrEqual(kerf - 1e-6);
      }
  }
}

describe('nestSheets', () => {
  it('nothing to nest', () =>
    expect(nestSheets([], [sheet4x8], { kerf: KERF })).toMatchObject({
      sheets: [],
      unplaceable: [],
      cost: 0,
      utilization: 0,
    }));

  it('a whole sheet needs no nesting and is 100% used', () => {
    const p = nestSheets([piece('a', 1219.2, 2438.4)], [sheet4x8], { kerf: KERF });
    expect(p.sheets).toHaveLength(1);
    expect(p.sheets[0]).toMatchObject({ full: true, utilization: 1 });
    expect(p.cost).toBe(40);
  });
  it('a whole sheet turned the other way round only counts if it may turn', () => {
    expect(
      nestSheets([piece('a', 2438.4, 1219.2, true)], [sheet4x8], { kerf: KERF }).sheets[0]!.full,
    ).toBe(true);
    const stuck = nestSheets([piece('a', 2438.4, 1219.2, false)], [sheet4x8], { kerf: KERF });
    expect(stuck.unplaceable).toHaveLength(1); // 2438 wide does not fit across 1219 and may not turn
  });

  it('four quarters fit one sheet, with saw cuts between them', () => {
    // 4 × (600 × 1200): two across, two along (2 × 600 + 3 = 1203 ≤ 1219.2; 2 × 1200 + 3 = 2403 ≤ 2438.4)
    const req = [1, 2, 3, 4].map((i) => piece(`q${i}`, 600, 1200));
    const p = nestSheets(req, [sheet4x8], { kerf: KERF });
    expect(p.sheets).toHaveLength(1);
    check(p, req, KERF);
    expect(p.sheets[0]!.utilization).toBeCloseTo((4 * 600 * 1200) / (1219.2 * 2438.4), 6);
  });

  it('kerf decides whether a pair fits: 2 × 609.6 across 1219.2', () => {
    const req = [piece('a', 609.6, 2000), piece('b', 609.6, 2000)];
    expect(nestSheets(req, [sheet4x8], { kerf: 0 }).sheets).toHaveLength(1);
    expect(nestSheets(req, [sheet4x8], { kerf: KERF }).sheets).toHaveLength(2);
  });

  it('opens a second sheet when the first is full', () => {
    const req = [piece('a', 1200, 2400), piece('b', 1200, 2400)];
    const p = nestSheets(req, [sheet4x8], { kerf: KERF });
    expect(p.sheets).toHaveLength(2);
    expect(p.cost).toBe(80);
    check(p, req, KERF);
  });

  it('turns a piece to make it fit, but only when allowed', () => {
    // a 2000-wide piece does not fit across a 1219 sheet: it can only go if it may turn
    const turn = nestSheets([piece('a', 2000, 1000, true)], [sheet4x8], { kerf: KERF });
    expect(turn.sheets[0]!.placements[0]).toMatchObject({
      rotated: true,
      width: 1000,
      height: 2000,
    });
    const noTurn = nestSheets([piece('a', 2000, 1000, false)], [sheet4x8], { kerf: KERF });
    expect(noTurn.unplaceable).toHaveLength(1);
    expect(noTurn.warnings[0]!.code).toBe('BOM_PIECE_EXCEEDS_SHEET');
  });

  it('a piece bigger than a sheet is reported and the rest are still nested', () => {
    const req = [piece('big', 3000, 3000, true), piece('ok', 500, 500)];
    const p = nestSheets(req, [sheet4x8], { kerf: KERF });
    expect(p.unplaceable.map((x) => x.id)).toEqual(['big']);
    expect(p.sheets).toHaveLength(1);
    check(p, req, KERF);
  });

  it('chooses the size that is cheapest per area among those that hold everything', () => {
    const sizes: SheetOption[] = [
      { variantId: '4x8', width: 1219.2, length: 2438.4, price: 40 },
      { variantId: '4x4', width: 1219.2, length: 1219.2, price: 25 },
      { variantId: '5x5', width: 1524, length: 1524, price: 30 },
    ];
    // per m²: 4x4 is 16.8, 4x8 is 13.5, 5x5 is 12.9 → the 5x5 is the cheapest way to buy sheet
    expect(nestSheets([piece('a', 500, 500)], sizes, { kerf: KERF }).sheets[0]!.variantId).toBe(
      '5x5',
    );
    // a piece too long for the small ones forces the 4x8
    expect(nestSheets([piece('a', 1200, 2400)], sizes, { kerf: KERF }).sheets[0]!.variantId).toBe(
      '4x8',
    );
  });

  it('without prices it takes the biggest sheet', () => {
    const p = nestSheets(
      [piece('a', 100, 100)],
      [
        { variantId: 's', width: 1000, length: 1000 },
        { variantId: 'l', width: 2000, length: 2000 },
      ],
      { kerf: 0 },
    );
    expect(p.sheets[0]!.variantId).toBe('l');
    expect(p.cost).toBeUndefined();
  });

  it('no sheet sizes at all: everything is unplaceable', () => {
    const p = nestSheets([piece('a', 100, 100)], [], { kerf: KERF });
    expect(p.unplaceable).toHaveLength(1);
    expect(p.sheets).toHaveLength(0);
  });

  it('is deterministic and independent of the order given', () => {
    const req = [
      piece('a', 700, 900),
      piece('b', 500, 500),
      piece('c', 1100, 300, true),
      piece('d', 400, 1500),
      piece('e', 600, 600),
    ];
    const one = nestSheets(req, [sheet4x8], { kerf: KERF });
    expect(nestSheets([...req].reverse(), [sheet4x8], { kerf: KERF })).toEqual(one);
    expect(nestSheets(req, [sheet4x8], { kerf: KERF })).toEqual(one);
  });

  it('keeps labels', () => {
    const p = nestSheets([{ ...piece('a', 500, 500), label: 'W3-sheathing' }], [sheet4x8], {
      kerf: KERF,
    });
    expect(p.sheets[0]!.placements[0]!.label).toBe('W3-sheathing');
  });

  describe('properties (material-lists-and-cutlists.md §5)', () => {
    const pieces = fc.array(
      fc.record({
        w: fc.integer({ min: 50, max: 1200 }),
        h: fc.integer({ min: 50, max: 2400 }),
        r: fc.boolean(),
      }),
      { minLength: 0, maxLength: 40 },
    );
    const kerfs = fc.constantFrom(0, 1.5, 3.175, 6);

    it('no overlaps, inside the sheet, grain respected, every piece exactly once', () => {
      fc.assert(
        fc.property(pieces, kerfs, (ps, kerf) => {
          const req = ps.map((p, i) => piece(`p${String(i).padStart(3, '0')}`, p.w, p.h, p.r));
          check(nestSheets(req, [sheet4x8], { kerf }), req, kerf);
        }),
        { numRuns: 300 },
      );
    });

    it('never needs more sheets than pieces, and utilization is a fraction', () => {
      fc.assert(
        fc.property(pieces, (ps) => {
          const req = ps.map((p, i) => piece(`p${i}`, p.w, p.h, p.r));
          const plan = nestSheets(req, [sheet4x8], { kerf: KERF });
          expect(plan.sheets.length).toBeLessThanOrEqual(req.length);
          expect(plan.utilization).toBeLessThanOrEqual(1 + 1e-9);
          const total = req.reduce((s, r) => s + r.width * r.height, 0);
          // you cannot use less sheet than the pieces' area
          expect(plan.sheets.length * 1219.2 * 2438.4).toBeGreaterThanOrEqual(total - 1e-6);
        }),
        { numRuns: 200 },
      );
    });
  });

  it('200 pieces nest in well under half a second', () => {
    const req = Array.from({ length: 200 }, (_, i) =>
      piece(
        `p${String(i).padStart(3, '0')}`,
        150 + ((i * 97) % 900),
        200 + ((i * 193) % 1500),
        i % 3 === 0,
      ),
    );
    const clock = (globalThis as unknown as { performance: { now(): number } }).performance;
    const t0 = clock.now();
    const plan = nestSheets(req, [sheet4x8], { kerf: KERF });
    expect(clock.now() - t0).toBeLessThan(BENCH ? 500 : 5000);
    check(plan, req, KERF);
  });
});
