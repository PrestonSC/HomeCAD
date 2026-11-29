import type { MaterialLine } from '@homecad/bom';
import { describe, expect, it } from 'vitest';
import { arrangeLines, filterLines, groupKeyOf, sortLines } from './material-model';

const line = (over: Partial<MaterialLine>): MaterialLine => ({
  lineKey: 'a|b',
  catalogItemId: 'a',
  variantId: 'b',
  name: 'Stud',
  variantLabel: '8 ft',
  category: 'lumber',
  quantity: 1,
  purchaseUnit: 'each',
  netQuantity: 1,
  waste: 0.05,
  usage: [],
  partIds: [],
  ...over,
});

const lines = [
  line({
    lineKey: 'a|1',
    name: 'Stud',
    category: 'lumber',
    quantity: 4,
    unitPrice: 4,
    extPrice: 16,
    usage: [{ assemblyName: 'Deck 1', assemblyId: 'x', count: 4 }],
  }),
  line({
    lineKey: 'b|1',
    name: 'Plywood',
    category: 'sheet',
    quantity: 2,
    unitPrice: 46,
    extPrice: 92,
    department: 'Sheet goods',
  }),
  line({ lineKey: 'c|1', name: 'Screws', category: 'fastener', quantity: 1 }),
];

describe('material list arrangement', () => {
  it('filters by every word, across name, variant, category and assembly', () => {
    expect(filterLines(lines, '').length).toBe(3);
    expect(filterLines(lines, 'stud 8').map((l) => l.name)).toEqual(
      ['Stud', 'Plywood', 'Screws'].filter((n) => n === 'Stud'),
    );
    expect(filterLines(lines, 'deck 1').map((l) => l.name)).toEqual(['Stud']);
    expect(filterLines(lines, 'nothing here')).toEqual([]);
  });
  it('sorts, with unpriced lines last when descending by price', () => {
    expect(sortLines(lines, 'name', 'asc').map((l) => l.name)).toEqual([
      'Plywood',
      'Screws',
      'Stud',
    ]);
    expect(sortLines(lines, 'total', 'desc').map((l) => l.name)).toEqual([
      'Plywood',
      'Stud',
      'Screws',
    ]);
    expect(sortLines(lines, 'quantity', 'asc').map((l) => l.quantity)).toEqual([1, 2, 4]);
  });
  it('groups by category, department or assembly with a total each', () => {
    expect(groupKeyOf(lines[0]!, 'category')).toBe('lumber');
    expect(groupKeyOf(lines[1]!, 'department')).toBe('Sheet goods');
    expect(groupKeyOf(lines[2]!, 'department')).toBe('Other');
    expect(groupKeyOf(lines[0]!, 'assembly')).toBe('Deck 1');
    expect(groupKeyOf(lines[2]!, 'assembly')).toBe('Loose parts');
    const g = arrangeLines(lines, { text: '', sort: 'name', dir: 'asc', groupBy: 'category' });
    expect(g.map((x) => [x.key, x.total])).toEqual([
      ['fastener', 0],
      ['lumber', 16],
      ['sheet', 92],
    ]);
  });
});
