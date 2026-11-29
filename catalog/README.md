# Catalog data

- `seed/us-core.json`: the bundled US imperial seed catalog (412 items). Validated by `schemas/catalog.schema.json`.
  **Prices are rough placeholders** (`source: "placeholder"`), not quotes. Users edit prices in the app or import a CSV.
- To add items, append to the JSON (keep it sorted by id) and run `pnpm test`: `packages/catalog/src/seed.test.ts` enforces the invariants (unique ids, one default variant per item, placeholder prices, real dimensions, color on every item).
- Rules: item ids are stable forever (projects reference them). To deprecate an item, add `"tags": ["deprecated"]` instead of deleting it.
  All dimensions are actual (not nominal) sizes in mm.
