# @homecad/catalog

Catalog loading and resolution (docs/design/materials-catalog.md). The item _schema_ lives in `@homecad/core`
because project files embed catalog snapshots; this package adds everything that works with catalogs.

- `parseCatalog` validates a catalog file (and rejects duplicate ids).
- `CatalogResolver` resolves ids with precedence project > user > seed, and offers search, variant picking, price overrides and waste/department lookup.
- `bundledCatalogs()` / `lookupBundled(refs)` give the catalogs shipped with the app (`catalog/seed/us-core.json`, 412 items).
- `resolverForProject(doc)`, `snapshotCatalog`, `diffSnapshots` connect a project to its catalogs and make saved files portable.

Pure TypeScript: no React, DOM, three.js or Tauri imports.
