import type { Catalog } from '@homecad/catalog';
import { CatalogItem } from '@homecad/core';

/** Where the person's own catalog items are kept on this computer, outside any project. */
export const LIBRARY_FILE = 'user-library.json';

/** The file that is exported and imported: a few lines of header and the items. */
interface LibraryFile {
  readonly format: 'homecad-library';
  readonly version: 1;
  readonly items: readonly CatalogItem[];
}

export function serializeLibrary(items: readonly CatalogItem[]): string {
  const file: LibraryFile = {
    format: 'homecad-library',
    version: 1,
    items: items.map((i) => ({ ...i, source: 'user' as const })),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** Reads a library file; items that are not valid are left out and counted. */
export function parseLibrary(
  text: string,
): { ok: true; items: CatalogItem[]; skipped: number } | { ok: false; message: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, message: 'That file is not a HomeCAD library (it is not JSON).' };
  }
  const list = (data as { items?: unknown } | null)?.items;
  if (!Array.isArray(list) || (data as { format?: unknown }).format !== 'homecad-library')
    return { ok: false, message: 'That file is not a HomeCAD library.' };
  const items: CatalogItem[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const raw of list) {
    const r = CatalogItem.safeParse(raw);
    if (r.success && !seen.has(r.data.id)) {
      seen.add(r.data.id);
      items.push({ ...r.data, source: 'user' });
    } else skipped++;
  }
  return { ok: true, items, skipped };
}

/** The library with `incoming` added: an item with the same id is replaced. */
export function mergeLibrary(
  existing: readonly CatalogItem[],
  incoming: readonly CatalogItem[],
): CatalogItem[] {
  const ids = new Set(incoming.map((i) => i.id));
  return [
    ...existing.filter((i) => !ids.has(i.id)),
    ...incoming.map((i) => ({ ...i, source: 'user' as const })),
  ];
}

/** The library as a catalog the resolver can layer between the project and the built-in items. */
export const libraryCatalog = (items: readonly CatalogItem[]): Catalog => ({
  catalogId: 'user.library',
  version: 1,
  name: 'My library',
  units: 'mm',
  items: [...items],
});
