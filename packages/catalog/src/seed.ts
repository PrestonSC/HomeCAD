import seedUsCore from '../../../catalog/seed/us-core.json';
import { parseCatalog, parseCatalogRef, catalogRef, type Catalog } from './catalog';

let cache: readonly Catalog[] | undefined;

/** The catalogs bundled with the app. Validated on first use. */
export function bundledCatalogs(): readonly Catalog[] {
  if (cache) return cache;
  const parsed = [seedUsCore].map((raw) => {
    const r = parseCatalog(raw);
    if (!r.ok) throw new Error(`Bundled catalog is invalid: ${r.error.message}`);
    return r.value;
  });
  cache = parsed;
  return cache;
}

export interface BundledLookup {
  readonly catalogs: readonly Catalog[];
  /** Refs we do not ship (unknown id), so the UI can say which libraries are missing. */
  readonly missing: readonly string[];
  /** Refs whose catalog exists but at a different version than the project recorded. */
  readonly versionMismatch: readonly { ref: string; have: string }[];
}

/** Looks up `settings.catalogIds` (e.g. `seed.us-core@1`) among the bundled catalogs. */
export function lookupBundled(refs: readonly string[]): BundledLookup {
  const all = bundledCatalogs();
  const catalogs: Catalog[] = [];
  const missing: string[] = [];
  const versionMismatch: { ref: string; have: string }[] = [];
  for (const ref of refs) {
    const p = parseCatalogRef(ref);
    const found = p && all.find((c) => c.catalogId === p.catalogId);
    if (!found) {
      missing.push(ref);
      continue;
    }
    if (found.version !== p.version) versionMismatch.push({ ref, have: catalogRef(found) });
    catalogs.push(found);
  }
  return { catalogs, missing, versionMismatch };
}
