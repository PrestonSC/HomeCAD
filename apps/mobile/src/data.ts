import type { Cloud } from '@homecad/sync';
import { MOBILE_PREFIX, type Item, type ListSummary } from './model';

type Fail = { ok: false; message: string };
export type Result<T> = { ok: true; value: T } | Fail;
const fail = (message: string): Fail => ({ ok: false, message });

/** The signed-in person's lists, newest first, with the name of the project each belongs to. */
export async function fetchLists(cloud: Cloud): Promise<Result<ListSummary[]>> {
  const { data, error } = await cloud
    .from('material_lists')
    .select(
      'id, name, scope_description, revision, status, total, currency, updated_at, cloud_projects(name)',
    )
    .order('updated_at', { ascending: false });
  if (error) return fail(error.message);
  return {
    ok: true,
    value: (data ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      scopeDescription: r.scope_description,
      revision: r.revision,
      status: r.status as ListSummary['status'],
      total: r.total === null ? null : Number(r.total),
      currency: r.currency,
      updatedAt: r.updated_at,
      projectName: (r.cloud_projects as { name?: string } | null)?.name ?? '',
    })),
  };
}

export async function fetchItems(cloud: Cloud, listId: string): Promise<Result<Item[]>> {
  const { data, error } = await cloud
    .from('material_list_items')
    .select('*')
    .eq('list_id', listId)
    .order('sort_order');
  if (error) return fail(error.message);
  return {
    ok: true,
    value: (data ?? []).map((r) => ({
      id: r.id,
      lineKey: r.line_key,
      origin: r.origin as Item['origin'],
      name: r.name,
      variantLabel: r.variant_label,
      category: r.category,
      department: r.department,
      quantity: Number(r.quantity),
      purchaseUnit: r.purchase_unit,
      unitPrice: r.unit_price === null ? null : Number(r.unit_price),
      extPrice: r.ext_price === null ? null : Number(r.ext_price),
      purchasedQty: Number(r.purchased_qty),
      notes: r.notes,
      userNotes: r.user_notes,
      removedInRevision: r.removed_in_revision,
      sortOrder: r.sort_order,
    })),
  };
}

/** Records how many have been bought. The server stamps who and when, and refuses what the person may not change. */
export async function setPurchased(
  cloud: Cloud,
  itemId: string,
  qty: number,
): Promise<Result<undefined>> {
  const { error } = await cloud
    .from('material_list_items')
    .update({ purchased_qty: qty, purchased_at: qty > 0 ? new Date().toISOString() : null })
    .eq('id', itemId);
  return error ? fail(error.message) : { ok: true, value: undefined };
}

export async function setNotes(
  cloud: Cloud,
  itemId: string,
  notes: string,
): Promise<Result<undefined>> {
  const { error } = await cloud
    .from('material_list_items')
    .update({ user_notes: notes.trim() === '' ? null : notes.trim() })
    .eq('id', itemId);
  return error ? fail(error.message) : { ok: true, value: undefined };
}

/** An item that is not on the plan (the tape you forgot): kept apart by its key, so a republish never touches it. */
export async function addAdHoc(
  cloud: Cloud,
  listId: string,
  item: { name: string; quantity: number; unit?: string; purchasedQty?: number; note?: string },
  newKey: () => string,
): Promise<Result<undefined>> {
  const name = item.name.trim();
  if (!name) return fail('Give the item a name');
  if (!(item.quantity > 0)) return fail('How many? Enter a number above zero');
  const { error } = await cloud.from('material_list_items').insert({
    list_id: listId,
    line_key: `${MOBILE_PREFIX}${newKey()}`,
    origin: 'mobile',
    name,
    quantity: item.quantity,
    purchase_unit: item.unit ?? null,
    sort_order: 10_000,
    ...(item.purchasedQty
      ? { purchased_qty: item.purchasedQty, purchased_at: new Date().toISOString() }
      : {}),
    ...(item.note && item.note.trim() !== '' ? { user_notes: item.note.trim() } : {}),
  });
  return error ? fail(error.message) : { ok: true, value: undefined };
}

export async function deleteAdHoc(cloud: Cloud, itemId: string): Promise<Result<undefined>> {
  const { error } = await cloud
    .from('material_list_items')
    .delete()
    .eq('id', itemId)
    .eq('origin', 'mobile');
  return error ? fail(error.message) : { ok: true, value: undefined };
}

export async function setListStatus(
  cloud: Cloud,
  listId: string,
  status: ListSummary['status'],
): Promise<Result<undefined>> {
  const { error } = await cloud.from('material_lists').update({ status }).eq('id', listId);
  return error ? fail(error.message) : { ok: true, value: undefined };
}
