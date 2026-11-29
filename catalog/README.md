# Catalog data

- `seed/us-core.json`: the bundled US imperial seed catalog (starter subset, 68 items). Validated by `schemas/catalog.schema.json`.
  **Prices are rough placeholders** (`source: "placeholder"`), not quotes. Users edit prices in the app or import a CSV.
- Expand it to the full v1 list in `docs/design/materials-catalog.md` §5 (task P1-07).
- Rules: item ids are stable forever (projects reference them). To deprecate an item, add `"tags": ["deprecated"]` instead of deleting it.
  All dimensions are actual (not nominal) sizes in mm.
