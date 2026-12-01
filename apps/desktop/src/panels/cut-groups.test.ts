import { describe, expect, it } from 'vitest';
import { cutSummary, rangeText, sheetPatterns, stockPatterns } from './cut-groups';

const board = (cuts: number[], length = 2438, offcut = 10) =>
  ({
    variantId: '8ft',
    length,
    offcut,
    cuts: cuts.map((l, i) => ({ id: `c${i}`, length: l, position: 0 })),
  }) as never;

describe('cut list patterns', () => {
  it('boards cut the same way are one entry with a count', () => {
    const stock = [
      board([1200, 1200]),
      ...Array.from({ length: 52 }, () => board([2400])),
      board([1200, 1200]),
    ];
    const p = stockPatterns(stock);
    expect(p).toHaveLength(2);
    expect(p[0]!.count).toBe(2);
    expect(p[0]!.numbers).toEqual([1, 54]);
    expect(p[1]!.count).toBe(52);
  });
  it('different lengths or leftovers are different patterns', () => {
    expect(
      stockPatterns([board([1200]), board([1200], 3048), board([1200], 2438, 200)]),
    ).toHaveLength(3);
  });
  it('sheets laid out the same are one entry', () => {
    const sheet = (x: number) =>
      ({
        variantId: 's',
        width: 1220,
        length: 2440,
        utilization: 1,
        full: false,
        placements: [{ id: 'a', x, y: 0, width: 600, height: 600, rotated: false }],
      }) as never;
    expect(sheetPatterns([sheet(0), sheet(0), sheet(10)]).map((g) => g.count)).toEqual([2, 1]);
  });
  it('says numbers and cuts briefly', () => {
    expect(rangeText([1, 2, 3, 4, 7, 9, 10])).toBe('1–4, 7, 9, 10');
    expect(cutSummary([{ length: 1500 }, { length: 1500 }, { length: 900.4 }])).toBe(
      '2 × 1500 mm, 900 mm',
    );
  });
});
