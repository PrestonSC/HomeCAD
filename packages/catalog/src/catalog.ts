import { CatalogItem, CatalogCategory } from '@homecad/core';
import { err, ok, type Result } from '@homecad/units';
import { z } from 'zod';
import { catalogError, type CatalogError } from './errors';

/** A catalog file (schemas/catalog.schema.json). */
export const CatalogFile = z.strictObject({
  $schema: z.string().optional(),
  catalogId: z.string().regex(/^[a-z0-9][a-z0-9.-]*$/),
  version: z.number().int().min(1),
  name: z.string().optional(),
  description: z.string().optional(),
  units: z.literal('mm'),
  currency: z.string().optional(),
  categoryDefaults: z
    .record(
      z.string(),
      z.strictObject({
        wasteFactor: z.number().min(0).max(1).optional(),
        department: z.string().optional(),
      }),
    )
    .optional(),
  items: z.array(CatalogItem),
});
export type Catalog = z.infer<typeof CatalogFile>;

/** Parses and validates a catalog; also rejects duplicate item ids and unknown `categoryDefaults` keys. */
export function parseCatalog(input: unknown): Result<Catalog, CatalogError> {
  const r = CatalogFile.safeParse(input);
  if (!r.success) {
    const i = r.error.issues[0];
    return err(
      catalogError(
        'INVALID_CATALOG',
        `Invalid catalog at ${i?.path.join('.') || '(root)'}: ${i?.message ?? 'invalid'}`,
      ),
    );
  }
  const seen = new Set<string>();
  for (const item of r.data.items) {
    if (seen.has(item.id))
      return err(
        catalogError('DUPLICATE_ITEM', `Duplicate catalog item '${item.id}'`, { itemId: item.id }),
      );
    seen.add(item.id);
  }
  const categories = new Set<string>(CatalogCategory.options);
  for (const key of Object.keys(r.data.categoryDefaults ?? {})) {
    if (!categories.has(key))
      return err(catalogError('INVALID_CATALOG', `Unknown category '${key}' in categoryDefaults`));
  }
  return ok(r.data);
}

/** `seed.us-core@1` → `{ catalogId: 'seed.us-core', version: 1 }` */
export function parseCatalogRef(ref: string): { catalogId: string; version: number } | null {
  const m = /^([a-z0-9][a-z0-9.-]*)@(\d+)$/.exec(ref);
  return m ? { catalogId: m[1]!, version: Number(m[2]) } : null;
}
export const catalogRef = (c: { catalogId: string; version: number }): string =>
  `${c.catalogId}@${c.version}`;
