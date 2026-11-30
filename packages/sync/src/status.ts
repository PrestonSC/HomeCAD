import type { Cloud } from './client';
import { friendly, type AuthResult } from './auth';

/** Where a line stands, from what was asked for and what is bought. */
export type LineStatus = 'todo' | 'partial' | 'done' | 'extra' | 'removed';

export function lineStatus(line: {
  quantity: number;
  purchasedQty: number;
  removed: boolean;
}): LineStatus {
  if (line.removed) return 'removed';
  if (line.purchasedQty <= 0) return 'todo';
  if (line.purchasedQty < line.quantity) return 'partial';
  return line.purchasedQty > line.quantity ? 'extra' : 'done';
}

export interface PurchaseState {
  readonly lineKey: string;
  readonly quantity: number;
  readonly purchasedQty: number;
  readonly notes: string | null;
  readonly origin: 'desktop' | 'mobile';
  readonly status: LineStatus;
}

/** What has been bought on a published list, line by line (read-only on the desktop). */
export async function fetchPurchaseStatus(
  cloud: Cloud,
  listId: string,
): Promise<AuthResult<PurchaseState[]>> {
  const { data, error } = await cloud
    .from('material_list_items')
    .select('line_key, quantity, purchased_qty, user_notes, origin, removed_in_revision')
    .eq('list_id', listId)
    .order('sort_order');
  if (error) return { ok: false, message: friendly(error.message) };
  return {
    ok: true,
    value: (data ?? []).map((r) => {
      const purchasedQty = Number(r.purchased_qty ?? 0);
      const quantity = Number(r.quantity ?? 0);
      const removed = r.removed_in_revision !== null && r.removed_in_revision !== undefined;
      return {
        lineKey: r.line_key,
        quantity,
        purchasedQty,
        notes: r.user_notes ?? null,
        origin: r.origin as 'desktop' | 'mobile',
        status: lineStatus({ quantity, purchasedQty, removed }),
      };
    }),
  };
}
