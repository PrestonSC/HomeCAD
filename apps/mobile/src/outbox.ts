import { MOBILE_PREFIX, type Item } from './model';

/** A change made on the phone that the server has not confirmed yet. */
export type Op =
  | { readonly kind: 'purchased'; readonly itemId: string; readonly qty: number }
  | { readonly kind: 'notes'; readonly itemId: string; readonly text: string }
  | {
      readonly kind: 'add';
      readonly listId: string;
      readonly key: string;
      readonly name: string;
      readonly quantity: number;
      /** Changes made to the item while it was still only on the phone. */
      readonly purchasedQty?: number;
      readonly note?: string;
    };

export const LOCAL_PREFIX = 'local:';
export const isLocalId = (id: string): boolean => id.startsWith(LOCAL_PREFIX);

/** True for errors that mean "no connection" rather than "the server said no". */
export const isNetworkError = (message: string): boolean =>
  /failed to fetch|network|load failed|offline|timed? ?out|ECONN/i.test(message);

/**
 * Adds a change. Of several changes to the same thing only the last matters, so earlier ones are replaced.
 * A change to an item that exists only on the phone is folded into the change that adds it.
 */
export function enqueue(queue: readonly Op[], op: Op): Op[] {
  if (op.kind === 'add') return [...queue, op];
  if (isLocalId(op.itemId)) {
    const key = op.itemId.slice(LOCAL_PREFIX.length);
    return queue.map((o) =>
      o.kind === 'add' && o.key === key
        ? op.kind === 'purchased'
          ? { ...o, purchasedQty: op.qty }
          : { ...o, note: op.text }
        : o,
    );
  }
  return [
    ...queue.filter((o) => o.kind === 'add' || o.kind !== op.kind || o.itemId !== op.itemId),
    op,
  ];
}

/** Takes back an offline-added item that was deleted before it ever reached the server. */
export const dropLocal = (queue: readonly Op[], itemId: string): Op[] =>
  queue.filter((o) => {
    const key = isLocalId(itemId) ? itemId.slice(LOCAL_PREFIX.length) : null;
    if (key === null) return true;
    return o.kind === 'add' ? o.key !== key : !('itemId' in o && o.itemId === itemId);
  });

/** What the screen shows: the server's items with the unconfirmed changes applied, so nothing seems to jump back. */
export function overlay(items: readonly Item[], queue: readonly Op[], listId: string): Item[] {
  let out = [...items];
  for (const op of queue) {
    if (op.kind === 'purchased')
      out = out.map((i) => (i.id === op.itemId ? { ...i, purchasedQty: op.qty } : i));
    else if (op.kind === 'notes')
      out = out.map((i) =>
        i.id === op.itemId ? { ...i, userNotes: op.text.trim() === '' ? null : op.text.trim() } : i,
      );
    else if (op.listId === listId && !out.some((i) => i.lineKey === `${MOBILE_PREFIX}${op.key}`))
      out.push({
        id: `${LOCAL_PREFIX}${op.key}`,
        lineKey: `${MOBILE_PREFIX}${op.key}`,
        origin: 'mobile',
        name: op.name,
        variantLabel: null,
        category: null,
        department: null,
        quantity: op.quantity,
        purchaseUnit: null,
        unitPrice: null,
        extPrice: null,
        purchasedQty: op.purchasedQty ?? 0,
        notes: null,
        userNotes: op.note && op.note.trim() !== '' ? op.note.trim() : null,
        removedInRevision: null,
        sortOrder: 10_000,
      });
  }
  return out;
}

export interface FlushResult {
  /** Changes still waiting (no connection, or stopped at the first failure to keep order). */
  readonly remaining: Op[];
  /** Changes the server refused: dropped, with the reason, so one bad change cannot block the rest. */
  readonly refused: string[];
  readonly sent: number;
}

/**
 * Sends the queued changes in order. A lost connection stops the run and keeps everything left;
 * a refusal drops just that change. `send` returns an error message or null.
 */
export async function flush(
  queue: readonly Op[],
  send: (op: Op) => Promise<string | null>,
): Promise<FlushResult> {
  const refused: string[] = [];
  let sent = 0;
  for (let i = 0; i < queue.length; i++) {
    const op = queue[i]!;
    const error = await send(op);
    if (error === null) sent++;
    else if (isNetworkError(error)) return { remaining: queue.slice(i), refused, sent };
    else refused.push(error);
  }
  return { remaining: [], refused, sent };
}
