import type { Json } from './database.types';
import type { Cloud } from './client';
import { friendly, type AuthResult } from './auth';

/** The parts of a material list the cloud keeps. `MaterialList` from `@homecad/bom` has every one of these fields. */
export interface PublishableLine {
  readonly lineKey: string;
  readonly catalogItemId?: string;
  readonly variantId?: string;
  readonly name: string;
  readonly variantLabel?: string;
  readonly category?: string;
  readonly department?: string;
  readonly quantity: number;
  readonly netQuantity?: number;
  readonly purchaseUnit?: string;
  readonly unitPrice?: number;
  readonly extPrice?: number;
  readonly usage?: ReadonlyArray<{ readonly assemblyName?: string; readonly count: number }>;
  readonly notes?: string;
}
export interface PublishableList {
  readonly lines: readonly PublishableLine[];
  readonly total: number;
  readonly currency: string;
  readonly generatedAt: string;
  readonly subtotals?: Readonly<Record<string, number>>;
}

export interface PublishInput {
  readonly list: PublishableList;
  /** The scope's name: becomes the list's name on the phone. */
  readonly name: string;
  /** What the scope covers, in words, for the list card. */
  readonly scopeDescription?: string;
  /** The local project's id (`ProjectDocument.id`) and name. */
  readonly localProjectId: string;
  readonly projectName: string;
  /** From `document.sync.publishedLists` when this scope was published before: the list is then updated, not made again. */
  readonly priorRemoteId?: string | undefined;
}

const clean = <T extends object>(o: T): Json => JSON.parse(JSON.stringify(o)) as Json;

/** The two JSON arguments of the `publish_material_list` function, from a list. Only what the phone needs; no designs. */
export function toPublishPayload(input: PublishInput): { list: Json; lines: Json } {
  return {
    list: clean({
      name: input.name,
      scopeDescription: input.scopeDescription,
      currency: input.list.currency,
      total: input.list.total,
      subtotals: input.list.subtotals ?? {},
      generatedAt: input.list.generatedAt,
    }),
    lines: clean(
      input.list.lines.map((l) => ({
        lineKey: l.lineKey,
        catalogItemId: l.catalogItemId,
        variantId: l.variantId,
        name: l.name,
        variantLabel: l.variantLabel,
        category: l.category,
        department: l.department,
        quantity: l.quantity,
        netQuantity: l.netQuantity,
        purchaseUnit: l.purchaseUnit,
        unitPrice: l.unitPrice,
        extPrice: l.extPrice,
        usage: l.usage,
        notes: l.notes,
      })),
    ),
  };
}

/**
 * Publishes a list to the signed-in account, in one step: a new list the first time, a new revision after that (purchase state on lines
 * that are still there is kept; lines that went away are marked removed rather than deleted).
 */
export async function publishMaterialList(
  cloud: Cloud,
  input: PublishInput,
): Promise<AuthResult<{ remoteListId: string; revision: number }>> {
  const { list, lines } = toPublishPayload(input);
  const { data, error } = await cloud.rpc('publish_material_list', {
    p_local_project_id: input.localProjectId,
    p_project_name: input.projectName,
    // null (not absent) so PostgREST finds the function; the generated type has no `null`
    p_list_id: input.priorRemoteId ?? null,
    p_list: list,
    p_lines: lines,
  } as never);
  if (error) return { ok: false, message: friendly(error.message) };
  const row = (Array.isArray(data) ? data[0] : data) as
    { out_list_id: string; out_revision: number } | undefined;
  if (!row) return { ok: false, message: 'The server did not say where the list went' };
  return { ok: true, value: { remoteListId: row.out_list_id, revision: row.out_revision } };
}
