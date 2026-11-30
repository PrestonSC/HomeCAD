import { describe, expect, it } from 'vitest';
import type { Item } from './model';
import { dropLocal, enqueue, flush, isNetworkError, overlay, type Op } from './outbox';

const item = (id: string, over: Partial<Item> = {}): Item => ({
  id,
  lineKey: `k-${id}`,
  origin: 'desktop',
  name: id,
  variantLabel: null,
  category: null,
  department: null,
  quantity: 4,
  purchaseUnit: null,
  unitPrice: null,
  extPrice: null,
  purchasedQty: 0,
  notes: null,
  userNotes: null,
  removedInRevision: null,
  sortOrder: 0,
  ...over,
});

describe('enqueue', () => {
  it('keeps only the last change to the same item', () => {
    let q: Op[] = [];
    q = enqueue(q, { kind: 'purchased', itemId: 'a', qty: 1 });
    q = enqueue(q, { kind: 'purchased', itemId: 'b', qty: 2 });
    q = enqueue(q, { kind: 'purchased', itemId: 'a', qty: 4 });
    expect(q).toEqual([
      { kind: 'purchased', itemId: 'b', qty: 2 },
      { kind: 'purchased', itemId: 'a', qty: 4 },
    ]);
  });
  it('folds a change to an item that is only on the phone into the change that adds it', () => {
    let q: Op[] = [{ kind: 'add', listId: 'L', key: 'x', name: 'Tape', quantity: 2 }];
    q = enqueue(q, { kind: 'purchased', itemId: 'local:x', qty: 2 });
    q = enqueue(q, { kind: 'notes', itemId: 'local:x', text: 'blue' });
    expect(q).toEqual([
      {
        kind: 'add',
        listId: 'L',
        key: 'x',
        name: 'Tape',
        quantity: 2,
        purchasedQty: 2,
        note: 'blue',
      },
    ]);
  });
  it('removing an item that never reached the server removes its change', () => {
    const q: Op[] = [
      { kind: 'add', listId: 'L', key: 'x', name: 'Tape', quantity: 2 },
      { kind: 'purchased', itemId: 'a', qty: 1 },
    ];
    expect(dropLocal(q, 'local:x')).toEqual([{ kind: 'purchased', itemId: 'a', qty: 1 }]);
  });
});

describe('overlay', () => {
  it('shows unsent changes on top of what the server said', () => {
    const q: Op[] = [
      { kind: 'purchased', itemId: 'a', qty: 3 },
      { kind: 'notes', itemId: 'b', text: ' hi ' },
      { kind: 'add', listId: 'L', key: 'x', name: 'Tape', quantity: 1 },
      { kind: 'add', listId: 'OTHER', key: 'y', name: 'Nails', quantity: 1 },
    ];
    const out = overlay([item('a'), item('b')], q, 'L');
    expect(out.find((i) => i.id === 'a')?.purchasedQty).toBe(3);
    expect(out.find((i) => i.id === 'b')?.userNotes).toBe('hi');
    expect(out.map((i) => i.id)).toEqual(['a', 'b', 'local:x']);
  });
  it('does not show an added item twice once the server has it', () => {
    const q: Op[] = [{ kind: 'add', listId: 'L', key: 'x', name: 'Tape', quantity: 1 }];
    const out = overlay([item('real', { lineKey: 'mobile:x', origin: 'mobile' })], q, 'L');
    expect(out).toHaveLength(1);
  });
});

describe('flush', () => {
  const q: Op[] = [
    { kind: 'purchased', itemId: 'a', qty: 1 },
    { kind: 'purchased', itemId: 'b', qty: 1 },
    { kind: 'purchased', itemId: 'c', qty: 1 },
  ];
  it('sends everything in order', async () => {
    const seen: string[] = [];
    const r = await flush(q, async (op) => (seen.push((op as { itemId: string }).itemId), null));
    expect(seen).toEqual(['a', 'b', 'c']);
    expect(r).toEqual({ remaining: [], refused: [], sent: 3 });
  });
  it('stops at a lost connection and keeps the rest in order', async () => {
    let n = 0;
    const r = await flush(q, async () => (++n === 2 ? 'Failed to fetch' : null));
    expect(r.sent).toBe(1);
    expect(r.remaining.map((o) => (o as { itemId: string }).itemId)).toEqual(['b', 'c']);
  });
  it('drops a change the server refuses and carries on', async () => {
    let n = 0;
    const r = await flush(q, async () => (++n === 1 ? 'permission denied' : null));
    expect(r.refused).toEqual(['permission denied']);
    expect(r.sent).toBe(2);
    expect(r.remaining).toEqual([]);
  });
  it('tells connection problems from refusals', () => {
    expect(isNetworkError('TypeError: Failed to fetch')).toBe(true);
    expect(isNetworkError('permission denied for table')).toBe(false);
  });
});
