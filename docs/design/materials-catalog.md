# Materials catalog (`packages/catalog`)

The catalog is the bridge between geometry and the shopping list. Every `Part.catalogItemId` resolves to a `CatalogItem`
that defines (a) its physical shape and dimensions, (b) how you buy it (variants and packaging), (c) its appearance, and (d) its price.

JSON Schema: `schemas/catalog.schema.json`. Seed data: `catalog/seed/us-core.json` (412 items).
A catalog file has a header (`catalogId`, `version`, `units: "mm"`, `currency`, `categoryDefaults`) and an `items[]` array.
Catalog references are written `<catalogId>@<version>` (e.g. `seed.us-core@1`) in `settings.catalogIds`.

## 1. Item kinds
| kind | Examples | Geometry source | Quantity basis |
|---|---|---|---|
| `linear` | dimensional lumber, PT posts, trim, decking boards, rebar, pipe, gutters, edging | `profile` × length | count of stock lengths (after 1D optimization) or linear ft |
| `sheet` | plywood, OSB, drywall, cement board, sheet metal, rigid foam | `sheet` w×l×t | count of sheets (after 2D nesting) |
| `unit` | brick, CMU, pavers, retaining blocks, fasteners, hangers, post bases, doors, windows, fixtures, plants | `unit.shape` | count → packs |
| `bulk` | concrete, mortar, grout, gravel, sand, soil, mulch | volume of solid | volume → bags, or cu yd |
| `coverage` | paint, stain, primer, membrane, house wrap, underlayment, shingles, sod, seed, insulation batts, LVP flooring | area of surface | area / yield → units |

## 2. CatalogItem
```ts
interface CatalogItem {
  id: string;                 // dotted, stable: 'lumber.spf.2x4', 'sheet.osb.7_16', 'fastener.screw.deck.2_5in'
  name: string;               // '2x4 SPF #2 & Btr'
  category: Category;         // 'lumber' | 'pt-lumber' | 'sheet' | 'masonry' | 'concrete' | 'aggregate' | 'fastener' | 'hardware'
                              // | 'decking' | 'trim' | 'roofing' | 'siding' | 'insulation' | 'drywall' | 'paint' | 'flooring' | 'tile'
                              // | 'door' | 'window' | 'plumbing' | 'electrical' | 'landscape' | 'pool' | 'misc'
  kind: 'linear' | 'sheet' | 'unit' | 'bulk' | 'coverage';
  nominal?: string;           // '2x4', '4x8', '3/4"'
  tags?: string[];
  spec?: { species?: string; grade?: string; treatment?: string; rating?: string; color?: string; brand?: string; model?: string };
  profile?: { type: 'rect'; width: Mm; thickness: Mm; edge?: 'square' | 'eased' | 'rounded' }      // linear
          | { type: 'round'; diameter: Mm; wall?: Mm }
          | { type: 'polygon'; points: Vec2[] };                                                    // molding profiles
  sheet?: { width: Mm; length: Mm; thickness: Mm; grain: 'length' | 'width' | 'none' };
  unit?: { shape: 'box' | 'cylinder' | 'mesh' | 'fastener'; size: Vec3; insertion?: 'bottomCenter' | 'origin'; asset?: string;
           fastener?: { type: 'nail' | 'screw' | 'bolt' | 'lag' | 'anchor' | 'staple'; length: Mm; diameter: Mm; head: 'flat' | 'hex' | 'pan' | 'trim' | 'carriage' | 'washer' } };
  bulk?: { density?: number /* kg/m³ */ };
  coverage?: { coatsDefault?: number };
  variants: Variant[];        // at least one; what you can actually buy
  appearance?: { color: string; texture?: string; roughness?: number; metalness?: number };
  store?: { department?: string; aisleHint?: string };
  wasteFactor?: number;       // overrides category default
  source?: 'seed' | 'user' | 'project' | 'snapshot';
  snapshotOf?: string;        // '<catalogId>@<version>' when source = 'snapshot'
}
interface Variant {
  id: string;                 // '8ft', '4x8', 'box-100', 'bag-80lb', 'cuyd'
  label: string;              // '8 ft', '80 lb bag'
  length?: Mm;                // linear stock length
  sheetSize?: { width: Mm; length: Mm };   // if variant changes sheet size (e.g. 4x10 drywall)
  yield?: { count?: number; volume?: number /* mm³ */; area?: number /* mm² per unit per coat */; length?: Mm };
  purchaseUnit: 'piece' | 'sheet' | 'box' | 'bag' | 'bundle' | 'roll' | 'gallon' | 'quart' | 'cuyd' | 'ton' | 'lb' | 'pallet' | 'square' | 'each' | 'linearFt' | 'sqft';
  price?: { amount: number; currency: 'USD' | string; asOf?: string; source?: string };
  sku?: { [retailer: string]: string };    // { homedepot: '161640', lowes: '6005' } — informational only
  default?: boolean;
}
```

### Examples (abbreviated)
- **2x4:** `kind: linear`, `profile: rect 88.9 × 38.1`, variants 8 ft/92-5/8"/10/12/14/16 ft, each `purchaseUnit: piece`.
- **7/16" OSB:** `kind: sheet`, `sheet: 1219.2 × 2438.4 × 11.1`, `grain: length`, variant `4x8`.
- **3-1/2" framing nail:** `kind: unit`, `unit.fastener`, variants `box-1lb {yield.count: 50}`, `box-5lb {count: 250}`.
- **Concrete mix 80 lb:** `kind: bulk`, variants `bag-80lb {yield.volume: 0.60 ft³ = 16,990,108 mm³}`, `cuyd`.
- **Interior paint:** `kind: coverage`, variants `gallon {yield.area: 400 ft² ≈ 37.16 m²}`, `quart`, `5gal`.
- **Brick (modular):** `kind: unit`, `unit.shape box 194 × 92 × 57`, variants `each`, `pallet {count: 500}`.

## 3. Resolution and precedence
`CatalogResolver.get(id)` looks in project items, then user library, then seed catalogs. `resolveVariant(item, need)` picks stock
(for example the shortest linear variant ≥ the needed length, unless the BOM optimizer decides otherwise).

### Resolver API (`@homecad/catalog`)
`new CatalogResolver({ project, priceOverrides, user, seed })` or `resolverForProject(doc)`. Key methods:
`get/resolve(id)`, `origin(id)`, `search(query, filter)`, `variant(id, variantId)`, `defaultVariant(item)`,
`pickLinearVariant(id, minLength, prefer?)` (cheapest stock that covers the cut; ties go to the shorter piece, so precut
studs win over longer boards when they fit), `price(id, variantId)` (project override first),
`wasteFactor(id, projectWaste)` (item > project setting > catalog category default > 0), `department(id)`.
Failures are typed (`UNKNOWN_ITEM`, `UNKNOWN_VARIANT`, `NO_SUITABLE_VARIANT`).

## 4. User catalog management (desktop)
- A catalog browser panel: search, category tree, item detail, "Duplicate & edit," price editing, and a favorites list.
- Price import: CSV `catalogItemId,variantId,price,asOf` (a manual export from a spreadsheet). There is no live retailer API in v1.
- User items live in `<appData>/catalog/user.json`. Custom items get the `user.` id prefix.

## 5. Seed catalog scope (v1, US imperial)
Delivered as `catalog/seed/us-core.json`, expanded in task P1-07. Minimum contents:
- Lumber SPF/DF: 2x2…2x12, 4x4, 4x6, 6x6, lengths 8–20 ft. Studs 92-5/8", 104-5/8". PT (ground contact and above ground) for the same.
- Engineered: LVL 1-3/4 × 9-1/4…16, I-joists (generic), glulam (generic).
- Sheets: OSB 7/16, 23/32 T&G; plywood 1/2, 5/8, 3/4 (CDX, sanded); drywall 1/2, 5/8 (regular, moisture, Type X) 4x8/4x12; cement board 1/2.
- Decking: 5/4x6 PT, 2x6 PT, composite 1x6 (12/16/20 ft), cedar 5/4x6.
- Fasteners: framing nails (16d, 8d), deck screws (2-1/2, 3), structural screws, lag screws, carriage bolts, drywall screws (1-1/4, 1-5/8),
  hidden deck clips, joist hanger nails, concrete anchors.
- Hardware: joist hangers (2x6–2x12, single/double), post bases (4x4, 6x6), post caps, hurricane ties, ledger fasteners, angles.
- Masonry: modular brick, CMU 8x8x16 (stretcher, corner, half, bond beam), mortar type S/N, grout, pavers (4x8 holland, 6x9, 12x12),
  retaining wall blocks (generic 12" and 18"), caps.
- Concrete and aggregate: 60/80 lb mix, ready-mix (cu yd), sonotubes 8/10/12", rebar #3/#4/#5, mesh, gravel 3/4" clean, crusher run, paver sand, polymeric sand.
- Finishes: interior/exterior paint, primer, stain, baseboard/casing profiles, LVP flooring, ceramic/porcelain tile, thinset, grout, house wrap,
  lap siding (fiber cement, vinyl generic), shingles (architectural, by bundle, 3 bundles per square), underlayment, ice & water, drip edge.
- Landscape: sod (sq ft, pallet), grass seed, mulch (cu yd, 2 cu ft bag), topsoil, landscape fabric, edging.
- Doors and windows: generic prehung interior doors (24–36"), exterior door, generic windows by RO size (simple box geometry).

## 6. Snapshots in project files
Implemented by `snapshotCatalog(doc, resolver, extraIds?)`: project-local items are kept, every other referenced item is frozen in as `source: 'snapshot'` with `snapshotOf: '<catalogId>@<version>'`, unreferenced snapshots are dropped, and the operation is idempotent. References are found by scanning assembly params, overrides, parts and scopes for strings that resolve to items, so **generators that choose items implicitly must report them** (passed as `extraIds`; see P5-01). `diffSnapshots` powers the "Update materials" dialog.

When saving, every referenced item that does not originate from the project copies itself to `document.catalog.items`,
with `snapshotOf: '<catalogId>@<version>'`. On open, if a newer version of the same item exists in the library, the UI offers
"Update materials" (a diff view of dims and prices). Geometry-changing updates trigger regeneration.
