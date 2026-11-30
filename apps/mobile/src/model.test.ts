import { describe, expect, it } from 'vitest';
import {
  arrange,
  matches,
  MOBILE_PREFIX,
  progress,
  qtyText,
  statusOf,
  stepQty,
  toggledQty,
  type Item,
} from './model';

const item = (over: Partial<Item>): Item => ({
  id: 'i',
  lineKey: 'k',
  origin: 'desktop',
  name: '2x4',
  variantLabel: '8 ft',
  category: 'lumber',
  department: 'Lumber',
  quantity: 10,
  purchaseUnit: 'each',
  unitPrice: null,
  extPrice: null,
  purchasedQty: 0,
  notes: null,
  userNotes: null,
  removedInRevision: null,
  sortOrder: 0,
  ...over,
});

const items = [
  item({ id: '1', name: '2x4', category: 'lumber', sortOrder: 1 }),
  item({
    id: '2',
    name: 'Screws',
    category: 'fastener',
    department: 'Hardware',
    quantity: 2,
    purchasedQty: 2,
    sortOrder: 2,
  }),
  item({
    id: '3',
    name: 'Joist hanger',
    category: 'hardware',
    department: 'Hardware',
    quantity: 28,
    purchasedQty: 10,
    sortOrder: 3,
  }),
  item({ id: '4', name: 'Old board', quantity: 4, purchasedQty: 3, removedInRevision: 2 }),
  item({ id: '5', name: 'Paint', category: null, department: null, sortOrder: 5 }),
  item({
    id: '6',
    lineKey: `${MOBILE_PREFIX}6`,
    origin: 'mobile',
    name: 'Tape measure',
    category: 'tools',
    sortOrder: 99,
  }),
];

describe('line status', () => {
  it('todo, partial, done, extra, removed', () => {
    expect(items.map(statusOf)).toEqual(['todo', 'done', 'partial', 'removed', 'todo', 'todo']);
    expect(statusOf(item({ quantity: 2, purchasedQty: 5 }))).toBe('extra');
  });
});

describe('arranging a list', () => {
  it('groups by category, with "Other" last and removed lines apart', () => {
    const a = arrange(items, { groupBy: 'category', search: '', hidePurchased: false });
    expect(a.sections.map((s) => s.key)).toEqual([
      'fastener',
      'hardware',
      'lumber',
      'tools',
      'Other',
    ]);
    expect(a.removed.map((i) => i.name)).toEqual(['Old board']);
    expect(a.sections.flatMap((s) => s.items).some((i) => i.removedInRevision !== null)).toBe(
      false,
    );
  });
  it('groups by department or not at all', () => {
    expect(
      arrange(items, { groupBy: 'department', search: '', hidePurchased: false }).sections.map(
        (s) => s.key,
      ),
    ).toEqual(['Hardware', 'Lumber', 'Other']);
    const flat = arrange(items, { groupBy: 'none', search: '', hidePurchased: false });
    expect(flat.sections).toHaveLength(1);
    expect(flat.sections[0]!.items.map((i) => i.id)).toEqual(['1', '2', '3', '5', '6']);
  });
  it('hides what is bought and says how many', () => {
    const a = arrange(items, { groupBy: 'none', search: '', hidePurchased: true });
    expect(a.sections[0]!.items.map((i) => i.id)).toEqual(['1', '3', '5', '6']);
    expect(a.hiddenCount).toBe(1);
  });
  it('searches by every word, across name, variant, category and notes', () => {
    expect(matches(items[0]!, '2x4 8')).toBe(true);
    expect(matches(items[0]!, '2x4 12')).toBe(false);
    expect(matches(item({ userNotes: 'at the Depot' }), 'depot')).toBe(true);
    const a = arrange(items, { groupBy: 'none', search: 'hanger', hidePurchased: false });
    expect(a.sections[0]!.items.map((i) => i.id)).toEqual(['3']);
    expect(a.removed).toEqual([]);
  });
});

describe('progress and steps', () => {
  it('counts lines bought in full, not counting the removed', () => {
    expect(progress(items)).toEqual({ done: 1, total: 5 });
  });
  it('a tap buys it all or clears it; a step goes up or down by one and not below nothing', () => {
    expect(toggledQty(items[0]!)).toBe(10);
    expect(toggledQty(item({ purchasedQty: 10 }))).toBe(0);
    expect(toggledQty(item({ purchasedQty: 4 }))).toBe(10);
    expect(stepQty(item({ purchasedQty: 0 }), -1)).toBe(0);
    expect(stepQty(item({ purchasedQty: 2.5 }), 1)).toBe(3.5);
  });
  it('shows quantities without trailing noise', () => {
    expect(qtyText(3)).toBe('3');
    expect(qtyText(3.456)).toBe('3.46');
  });
});
