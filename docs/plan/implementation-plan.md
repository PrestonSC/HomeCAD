# Implementation plan

Phases run in order. Task IDs are `P<phase>-<nn>`. Each task lists its **dependencies** (besides the earlier phases) and its
**acceptance criteria (AC)**, which are its definition of done. Track progress in [`STATUS.md`](STATUS.md).

**Parallel tracks:** after P4 is done, **P8 (Cloud & Mobile)** depends only on P4 and `packages/units`. A second agent can build it in
parallel with P5–P7. Otherwise, follow the order.

## Milestones
| Milestone | After phase | The user can… |
|---|---|---|
| **M0 Skeleton** | P2 | open the desktop app, see an empty 3D site, save and open a `.hcad` file |
| **M1 Workbench** | P4 | hand-place boards, sheets, and screws, cut and miter them, and get a material list and cut list (CSV/PDF) |
| **M2 Deck** | P5 | design a full deck (with stairs, railing, footings), a patio, and a fence, and get an optimized shopping list |
| **M3 Property** | P6 | model the lot (survey bearings, terrain), yard zones, paths, and trees |
| **M4 House** | P7 | model the house: walls with openings, floors, roofs, stairs |
| **M5 Shop on phone** | P8 | publish lists, check them off on the phone (offline), and share with a partner |
| **M6 Drawings** | P9 | produce plans, elevations, sections, and dimensioned PDF sheets |
| **M7 Hardscape+** | P10 | masonry walls, retaining walls, pools |
| **M8 Finishes** | P11 | paint, drywall, flooring, tile, trim, siding, realistic rendering |
| **M9 Remodel** | P12 | existing/demo/new phases, design options with cost comparison |
| **v1.0** | P13 | signed installers, auto-update, import/export, docs |

---

## P0: Foundations

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P0-01 | Monorepo scaffold: pnpm workspaces, Turborepo, root `package.json` scripts (`dev:desktop`, `dev:web`, `dev:mobile`, `test`, `lint`, `typecheck`, `build`, `e2e`), `.npmrc` (save-exact) | — | `pnpm install && pnpm build` succeeds on a clean clone; turbo caching works |
| P0-02 | Shared configs: `packages/tsconfig` (base/lib/react), `packages/eslint-config` (flat config, TS, React, import order), Prettier | P0-01 | `pnpm lint` and `pnpm typecheck` run across all packages |
| P0-03 | Create empty packages listed in `architecture/overview.md` §3, each with `src/index.ts`, a Vitest config, and a README stating its purpose | P0-02 | each package builds and has one passing placeholder test |
| P0-04 | Layering enforcement with dependency-cruiser (rules from overview §3), including "no react/three/tauri/DOM in domain packages" | P0-03 | a deliberately bad import fails `pnpm lint` (verified, then removed) |
| P0-05 | `apps/desktop`: Tauri 2 + React + Vite hello world. `pnpm dev:web` serves the same UI in a browser | P0-03 | the Tauri dev window opens on Linux CI (xvfb) and macOS locally; the web version opens in Chromium |
| P0-06 | `apps/mobile`: Vite + React + vite-plugin-pwa hello world | P0-03 | Lighthouse PWA installable check passes locally |
| P0-07 | GitHub Actions CI: install (with cache), lint, typecheck, test, build; Playwright browsers cached | P0-05, P0-06 | CI is green on the PR; required checks documented in README |
| P0-08 | Dependabot/Renovate config, CODEOWNERS (optional), PR template already in `.github/` | P0-07 | config is present |
| P0-09 | Schema tooling: ajv validation of `examples/*.json` and `catalog/seed/*.json` against `schemas/*.json` as a test | P0-03 | `pnpm test` validates the existing example and seed files |

## P1: Domain core (pure TS)

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P1-01 | `units`: parse lengths (ft-in-fractions, decimal in/ft, mm/cm/m, arithmetic `+ - * /`, relative `@x,y`), format with precision (1/16–1/64, mm decimals), drafting style `12'-3 5/8"` | P0 | 150+ unit tests incl. edge cases (`-0' 1/2"`, `6'`, `6' 0"`, `0.5"`, `3/4`); property test `parse(format(x)) ≈ x` within precision |
| P1-02 | `units`: angle parse/format (deg, deg-min-sec, roof pitch `6/12`, percent slope), area/volume formatting (sq ft, cu yd, m², m³) | P1-01 | unit tests; pitch ↔ angle round-trip |
| P1-03 | `core`: primitives (Vec2/3, Quat, Transform, Matrix4 helpers with float64) and ULID ids | P0 | tests for compose/invert/apply; no three.js dependency |
| P1-04 | `core`: zod schemas for the whole `ProjectDocument` per `design/domain-model.md`; `createEmptyProject()` with default phases (Existing, New Construction), settings, flat terrain | P1-03 | `examples/simple-deck.project.json` parses with zod; zod→JSON Schema export diffed against `schemas/project.schema.json` in a test (allowing documented differences) |
| P1-05 | `core`: DocumentStore (Zustand vanilla + Immer patches), CommandBus (register/dispatch/validate), undo/redo with coalescing, transactions, `documentChanged` events. Write `commands/README.md` listing commands | P1-04 | tests: undo/redo restores deep-equal state; coalesced drags produce one undo step; invalid payloads rejected |
| P1-06 | `catalog`: types/zod per `design/materials-catalog.md`, loader for seed + user + project items, `CatalogResolver`, `resolveVariant` | P1-04 | `catalog/seed/us-core.json` loads; precedence tests; unknown id → typed error |
| P1-07 | Expand the seed catalog to the full v1 list in `materials-catalog.md` §5 (US imperial), with plausible default prices marked `source: "placeholder"` | P1-06 | validates against `schemas/catalog.schema.json`; ≥ 250 items; every item has ≥ 1 variant and an appearance color |
| P1-08 | `file-format`: `.hcad` zip read/write (fflate), manifest + checksums, stable JSON serialization, catalog snapshotting on save, migration runner (with a no-op v1 fixture) | P1-05, P1-06 | round-trip test (save → load → deep-equal); corrupt checksum → warning; newer schemaVersion → refusal error |
| P1-09 | `core`: DependencyGraph + ChangeTracker (patch paths → dirty entity ids → dependent assemblies) | P1-05 | tests for direct and transitive invalidation and cycle detection (diagnostic, no hang) |
| P1-10 | `core`: selection model (assembly / part role key / multi), visibility evaluation (phase + option + layer + hidden), per `domain-model.md` §7 | P1-04 | truth-table tests for the phase filter matrix in `remodel-phasing-and-options.md` |

## P2: Desktop shell and viewport (→ M0)

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P2-01 | **Spike:** render 50k instanced boxes (20 unique geometries) with orbit controls in Tauri on macOS, Windows, and Linux; measure fps | P0-05 | a written report in `docs/plan/spikes/P2-01-webview-perf.md` with fps per OS; decide whether the ADR-0001 fallback is needed |
| P2-02 | `PlatformAdapter` interface + Tauri impl (open/save dialogs, read/write bytes, app data dir, recent files via plugin-store) + browser impl (File System Access API → fallback download/upload, IndexedDB for app data) | P0-05 | the same UI code opens and saves files in both environments |
| P2-03 | App shell layout per `ui-ux.md` §1 (resizable panels, tabs, bottom drawer), menus (native in Tauri, in-app in web), keyboard shortcut manager | P2-02 | layout persists across restarts; shortcuts remappable via a JSON settings file |
| P2-04 | Viewport: three.js canvas (ADR-0007), Z-up camera, orbit/pan/zoom, view cube, grid on the working plane, perspective/ortho toggle, standard views | P2-03 | keyboard `1–6` views; zoom-to-cursor works |
| P2-05 | Derived store + batch renderer: `ResolvedPart[]` → instanced batches keyed by (geometryHash, materialKey), with diff updates | P1-05, P2-04 | adding/removing 1,000 parts updates without a full rebuild (verified by a perf test) |
| P2-06 | GPU picking (ID buffer) + hover highlight + selection outline | P2-05 | click selects the correct instance among 50k; drill-in via Tab |
| P2-07 | Project tree panel (structures/levels/assemblies/parts/groups), layers panel, properties panel (auto-form from zod + ui meta) | P1-10, P2-03 | editing a property dispatches a command and is undoable |
| P2-08 | File workflows: New (wizard: units, template), Open, Save, Save As, Recent, dirty indicator, close prompt, autosave + crash recovery (`file-format.md` §4) | P1-08, P2-02 | e2e: create → save → reopen = same; kill the process → relaunch offers recovery |
| P2-09 | 2D plan view tab: an orthographic top view of the active level with a cut plane (initially just a clipping plane on the 3D scene), 2D-only pan/zoom | P2-04 | toggling between the 3D and plan tabs keeps the selection |
| P2-10 | Worker pool infrastructure (Comlink), job cancellation, transferables; geometry worker loads manifold WASM | P0-03 | a dummy job round-trips; cancellation works; the WASM loads in Tauri and browser |
| P2-11 | Undo/redo UI, History panel, Problems (diagnostics) panel | P1-05 | diagnostics click-to-select |

## P3: Geometry and manual parts

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P3-01 | `geometry`: linear/sheet/unit base solids (analytic fast path), MeshData, feature edges, bbox, volume, face areas, geometryHash | P1-06 | snapshot tests of vertex counts/bboxes; a 2x4×92-5/8" volume is exact within 0.1% |
| P3-02 | `geometry`: ops via manifold (miter, bevel, compound, notch, dado/rabbet, birdsmouth, hole, taper, cutPlane) | P3-01, P2-10 | each op has a test (resulting volume vs. analytic); output is manifold; benchmark < 2 ms per op part |
| P3-03 | `geometry`: 2D polygon ops (Clipper2 wrapper), arcs/bulges, offset, triangulation (earcut/cdt2d) | P0 | tests incl. holes and degenerate input |
| P3-04 | Snapping engine (`geometry/snap`): feature extraction, spatial index, inference (perpendicular, parallel, extension), ranking | P3-01 | unit tests with synthetic scenes; viewport glyph + tooltip |
| P3-05 | Numeric entry overlay + command line (uses `units`), working plane selection (click a face) | P1-01, P2-04 | type `3' 6"` + Enter during placement → exact length |
| P3-06 | Catalog browser panel (search, category tree, favorites, item detail, price edit → project override) | P1-06, P2-07 | finds "2x4" in < 50 ms over the seed catalog |
| P3-07 | **Place Part** tool: linear (2 points), sheet (rect or polygon on the working plane), unit (click), with live preview | P3-04, P3-05, P3-06 | place a 2x4, a 4x8 OSB sheet, a brick, and a screw; all undoable |
| P3-08 | Transform tools: move, rotate (15° snap), copy, mirror, align, array (linear/polar/along path, "layout on center") | P3-07 | e2e: array a stud at 16" O.C. along an 8' line → 7 copies |
| P3-09 | Part op tools: miter/bevel/notch/hole/trim-to-face/extend-to-face | P3-02, P3-07 | trim a board against an angled board → cutPlane op; undoable |
| P3-10 | Groups and user components (save a selection as a reusable component in the user library; insert instances) | P3-08 | insert a "sawhorse" component twice; editing the definition updates both |
| P3-11 | Explicit fastener placement (screw/nail/bolt at a clicked point + face normal), implicit fastening on parts (FasteningSpec editor) | P3-07 | 4 placed screws + an implicit "2 per joint" spec both counted in P4 |

## P4: Material lists and cut lists (→ M1)

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P4-01 | `bom`: scope filtering, classification by kind, quantity takeoff (linear/sheet/unit/cutUnit/bulk/coverage), fasteners from FasteningSpec | P3-01 | unit tests per kind |
| P4-02 | `bom`: 1D cut optimizer (FFD + local improvement, kerf, multiple stock lengths, price objective, deterministic) | P4-01 | property tests (`material-lists-and-cutlists.md` §4) + benchmark: 500 cuts < 100 ms |
| P4-03 | `bom`: 2D guillotine nesting (MaxRects/Guillotine, grain, rotation rules) | P4-01, P3-03 | property tests: no overlaps, within the sheet, grain respected; utilization reported |
| P4-04 | `bom`: waste factors, packaging (packs/bags/gallons), pricing, subtotals, `MaterialList` + `CutPlan` + `SheetPlan` outputs, stable `lineKey` | P4-02, P4-03 | snapshot tests; `lineKey` stable across runs |
| P4-05 | BOM worker + Material List panel (TanStack Table: group/sort/filter, waste override, pin variant, usage drill-down → select parts) | P4-04, P2-10 | edits to the model update the list within 500 ms for 5k parts |
| P4-06 | Cut List panel + SVG cut diagrams (linear bars, sheet layouts) + label scheme (`<assembly short>-<role>`) | P4-05 | the diagram matches the plan data |
| P4-07 | Exports: CSV (material/cut list), JSON (MaterialList), PDF (material list + cut list + diagrams, via pdf-lib) | P4-06 | files open in Excel/Numbers and a PDF viewer; e2e download test |
| P4-08 | Saved scopes (`materialScopes`) UI: all / selection / assemblies / level | P4-05 | the scope persists in the file |
| P4-09 | **Example + reference takeoff:** `examples/workbench.project.json` (hand-built from parts) + `workbench.expected-bom.json` | P4-07 | the reference test passes |

## P5: Assembly framework and outdoor builds (→ M2)

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P5-01 | `assemblies` framework: registry, definition interface, param migration runner, GenContext (catalog, deps, site query stub, settings, `phaseOf`), override application, orphan detection, explode, owned add-ons (ADR-0004) | P1-09, P3-02 | tests: override survives a param change; orphaned overrides surfaced; explode yields equivalent parts |
| P5-02 | Regeneration scheduler (debounce, preview mode while dragging, worker dispatch, last-good-result on error), assembly edit handles in the viewport | P5-01, P2-10 | dragging a handle regenerates at ≥ 20 Hz for a 200-part assembly |
| P5-03 | Shared helpers: `layoutOnCenter`, `placeLinear`, `fillSheets`, `patternFill` (decking/pavers), `spanTable` (IRC-based joist/rafter/beam/header tables in `packages/assemblies/data/span-tables/*.json`), `stairCalc` | P5-01 | tests per helper; span tables cite their source in the JSON |
| P5-04 | `footing` + `slab` generators | P5-03 | golden: 10'×10'×4" slab with mesh → concrete volume 1.23 cu yd ± 0.01 |
| P5-05 | `deck` generator (ledger/freestanding, joists, beams, posts cut to terrain, footings, hangers, blocking, decking pattern parallel/diagonal/picture-frame, fascia) | P5-03, P5-04 | golden: the 12'×16' deck reference case; span diagnostics fire for an over-spanned config |
| P5-06 | `stair` generator (straight + landing), code checks | P5-03 | golden: 30" rise → 4 risers of 7-1/2", 3 treads |
| P5-07 | `railing` generator (balusters/cable/panel), 4" sphere rule check, host on deck/stair edges | P5-05, P5-06 | golden: 12' run at 36" with 2x2 balusters |
| P5-08 | `fence` generator (styles, posts in concrete, stepped/racked over terrain, gates) | P5-03 | golden: a 50' privacy fence, 8' bays |
| P5-09 | `patio` generator (pavers with patterns + cuts, slab variant, base layers, edge restraint) | P5-03, P3-03 | golden: the patio reference case |
| P5-10 | Creation tools + property panels for deck, stair, railing, fence, patio, slab, footing (draw outline/path → assembly) | P5-05…P5-09 | e2e: draw a deck, add stairs + railing, see the BOM |
| P5-11 | Implicit fastener instancing toggle in the viewport (near-camera / selection only) | P5-05 | a deck shows its screws when toggled; fps stays ≥ 30 |
| P5-12 | **Example:** `examples/simple-deck.project.json` expanded to the full deck + `simple-deck.expected-bom.json` | P5-10 | the reference test passes (±2% cost) |

## P6: Site and landscape (→ M3)

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P6-01 | `site`: survey call parser + traverse (closure error, precision ratio); boundary from drawn/GeoJSON | P1-02, P3-03 | tests with a real-style plat (4–8 calls + a curve); closure < 0.01' for a clean plat |
| P6-02 | Metes & bounds table editor UI + boundary tool + setbacks with violation diagnostics | P6-01, P2-07 | e2e: enter 4 calls → a closed lot is drawn |
| P6-03 | `site`: terrain TIN (points + breaklines, constrained Delaunay), `SiteQuery` (elevationAt, profileAlong, contours) | P3-03 | tests: plane points → exact elevations; contour count |
| P6-04 | Terrain rendering + spot elevation tool + survey CSV import + contour display | P6-03, P2-05 | 5k-point TIN renders at ≥ 60 fps |
| P6-05 | Wire `SiteQuery` into GenContext; deck posts and fence posts follow terrain | P6-03, P5-05 | golden: a deck on a sloped plane → varying post lengths |
| P6-06 | `gradingPad` + cut/fill volumes; excavations from slabs/patios shown as terrain cuts | P6-03 | test: a 10×10 pad cut 1' into a flat terrain = 3.70 cu yd |
| P6-07 | `yardZone` generator + tool (lawn/bed/mulch/gravel, edging, plants by spacing) | P5-03 | golden: a 200 sq ft mulch bed at 3" → 1.85 cu yd |
| P6-08 | `path` (walkway/driveway) generator reusing patio surfaces | P5-09 | golden: a 3' × 40' walkway |
| P6-09 | Trees/plants library + placement (existing/new, mature-size toggle) | P2-05 | instanced trees |
| P6-10 | Underlays: image/PDF import with 2-point scale calibration and opacity, on site or a level | P2-02 | calibrate a plat image so a known 100' line measures 100' ± 0.1' |
| P6-11 | North arrow + location setting; optional sun position (date/time) directional light | P1-04 | a sun-direction unit test against a known ephemeris value (±1°) |

## P7: Building structures (→ M4)

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P7-01 | Structures and levels: create/edit, level elevations, active level, per-level visibility | P2-07 | levels stack correctly; plan view follows the active level |
| P7-02 | `wall` generator: framing (plates with splices, field studs on a grid, end studs), layers (sheathing/drywall sheets via `fillSheets`, siding courses), massing LOD | P5-03 | golden: the wall reference cases in `testing-strategy.md` |
| P7-03 | Wall joins: corners (three-stud/california/ladder), T-intersections, `joins` relation management when drawing connected walls | P7-02 | golden: a 4-wall rectangle; corner role keys stable when lengths change |
| P7-04 | `opening` (door/window) hosted on walls: framing emitted by the host wall, fixture + trim from the opening, header sizing check | P7-02 | golden: the 36" door case; moving the opening keeps overrides on the king studs |
| P7-05 | Wall tool (polyline drawing, justification, auto-join), opening tools (click on a wall), wall property panel | P7-03, P7-04 | e2e: draw a 4-wall room + door + window → BOM |
| P7-06 | `floor` generator (joists, rim, blocking, beams, subfloor, stair openings) | P5-03 | golden: a 24'×16' floor, 2x10 @16", one mid beam |
| P7-07 | `roof` generator: gable + shed + hip (rafters), trusses (generic), sheathing, underlayment, roofing quantities, fascia/soffit/drip edge | P5-03 | golden: a 24'×30' 6/12 gable with rafters; shingles = squares × 3 bundles + starter + ridge |
| P7-08 | `foundation` generators (strip footing, stem wall, piers, anchor bolts) | P5-04 | golden: a 24'×30' stem wall |
| P7-09 | Interior `stair` integration with floors (opening, headroom check); `ceiling` generator | P5-06, P7-06 | headroom diagnostic fires under 6'8" |
| P7-10 | **Example:** `examples/small-house.project.json` (one-story 24'×30' house on a lot with a deck) + expected BOM | P7-05…P7-09 | opens in < 5 s; orbits ≥ 30 fps on the reference hardware; reference test passes |

## P8: Cloud sync and mobile (→ M5) — can start after P4

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P8-01 | `supabase init`, commit `config.toml`; verify the migration applies with `supabase db reset` | — | the scenario script passes against the local stack |
| P8-02 | Convert `supabase/tests/material_lists_scenarios.sql` into pgTAP (`supabase test db`); CI job with `supabase start` | P8-01 | CI green; tests fail if an RLS policy is removed |
| P8-03 | `packages/sync`: typed client (`database.types.ts` generated), auth helpers (OTP), `publishMaterialList(list, scope, priorRemoteId?)`, `fetchPurchaseStatus(listId)`, MaterialList → RPC payload mapper | P4-04, P8-01 | integration tests against local Supabase |
| P8-04 | `apps/mobile`: auth screens, lists screen, list detail (group/check/partial qty/notes/hide purchased/removed section/search), add ad-hoc items | P8-03 | Playwright mobile viewport e2e against local Supabase (OTP read from Inbucket) |
| P8-05 | Mobile offline: Workbox precache, TanStack Query persistence, mutation queue replay, online/offline indicator | P8-04 | e2e: go offline → check 3 items → go online → server reflects all 3 |
| P8-06 | Sharing: create invite (owner), `/invite/:token` accept flow, member list, leave list; optional Realtime live updates | P8-04 | e2e with two browser contexts: partner checks an item and the owner sees it |
| P8-07 | Desktop: sign-in dialog (OTP), session storage (secure), Publish dialog (scope, name), QR code/link, share link, `document.sync.publishedLists`, purchase-status badges in the Material List panel | P8-03, P4-05 | e2e (web build + local Supabase): publish → republish keeps purchase state |
| P8-08 | Deploy: Render static site from `render.yaml` (set Supabase env vars in dashboard), GitHub Action for `supabase db push` on merges to main touching migrations | P8-04 | the production URL serves the PWA; migrations applied by CI |

## P9: Drawings (→ M6)

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P9-01 | `drawings`: Drawing2D model + SVG renderer + line weight/hatch tables | P3-03 | snapshot SVG tests |
| P9-02 | Plan cut: manifold slice at the cut height → poché; below-cut projection; wall bands at small scale; door swings and window symbols | P9-01, P7-05 | golden SVG for the small-house plan |
| P9-03 | Elevation projection (painter's algorithm with filled silhouettes + feature edges), terrain profile line | P9-01 | golden SVG for 4 elevations of the small house; < 3 s with proxies |
| P9-04 | Sections (arbitrary plane), section/elevation markers placed in the plan, which create views | P9-02, P9-03 | moving a marker updates its view |
| P9-05 | Associative dimensions + auto-dimension (wall chains, levels); text, leaders, tags | P9-02 | dims update after a wall length edit; broken refs flagged |
| P9-06 | 2D drafting tools in plan views (line/arc/region/hatch annotations) | P9-01 | annotations persist and print |
| P9-07 | Sheets: sizes, title block, viewports at scale, sheet editor | P9-05 | a sheet with plan + 2 elevations at 1/4" = 1' |
| P9-08 | PDF (vector) and DXF export of views and sheets | P9-07 | the PDF measures correctly at scale when printed (verified with a ruler test sheet) |
| P9-09 | (C) BSP refinement for interpenetrating parts in elevations | P9-03 | known mis-sort cases fixed |

## P10: Masonry, retaining walls, pools (→ M7)

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P10-01 | `masonryWall` generator: units by course with bonds (running, stack, flemish, english), cuts at ends/openings, mortar and grout volumes, rebar, caps; massing LOD by area | P5-03 | golden: the CMU reference case + a 10'×3' brick garden wall |
| P10-02 | `retainingWall` generator: setback per course, buried course, drainage aggregate + pipe, geogrid; engineer-required diagnostic | P10-01, P6-03 | golden: a 30' × 3' wall on sloped terrain |
| P10-03 | `pool` generator (rectangle + freeform, depth profile, gunite/vinyl/fiberglass, excavation, coping, tile line, interior finish, steps, equipment pad, water volume), barrier-fence check | P6-06, P5-04 | golden: 16'×32' gunite, 3.5'–8' depth profile → water volume equals the analytic volume of the profile within 1%; excavation includes shell + over-dig |
| P10-04 | Tools + panels for masonry/retaining/pool; pool water rendering | P10-01…03 | e2e: create a pool with a surrounding paver patio |

## P11: Finishes and appearance (→ M8)

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P11-01 | Surfaces API: generators emit `GeneratedSurface`s (wall faces per room side, floor tops, ceiling bottoms); face picking on parts | P7-02 | click a wall face → surface id + area |
| P11-02 | Paint/stain: apply to surfaces/faces, coats, primer, color picker with brand color name field; gallons with yield | P11-01 | golden: a 12×12 room, 8' walls, 2 coats, minus openings → gallons |
| P11-03 | Flooring + underlayment + transitions (`flooring` assembly) with boxes; tile (`tile` assembly) with pattern layout, cuts, thinset, grout, backer | P11-01, P5-03 | golden: a 10×12 LVP floor → boxes; 5×8 bathroom tile layout |
| P11-04 | Trim runs (baseboard, crown, casing) along wall faces with mitered corners → linear cut list | P11-01, P7-04 | golden: baseboard around a room with a door |
| P11-05 | Drywall finishing quantities (tape, mud, corner bead) from drywall layers | P7-02 | golden on the room case |
| P11-06 | PBR materials + texture library (wood species, OSB, drywall, brick, pavers, concrete, grass, mulch, water), realistic style, shadows, SSAO toggle | P2-05 | the visual-test baseline is established |
| P11-07 | Cabinets/fixtures: catalog GLB fixtures, `cabinetRun` assembly with countertop | P2-05 | place a 10' run of base cabinets |

## P12: Remodel phasing and options (→ M9)

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P12-01 | Phase manager UI (add/reorder phases), phase selector, view phase filters, color-by-phase styles | P1-10 | the truth-table e2e matches the doc |
| P12-02 | Demolish tool (entity + per-part override); edit-existing lock | P12-01 | undoable; BOM excludes demolished; demolition list produced |
| P12-03 | Generators phase-aware: the "new opening in an existing wall" behavior per `remodel-phasing-and-options.md` §1 | P12-01, P7-04 | golden: existing wall + new window → correct demo/new parts and drywall patch line |
| P12-04 | Design options: option sets, switcher, edit-in-option mode, accept option | P1-10 | undoable; visibility tests |
| P12-05 | Option compare: split view + material list diff + Δ cost | P12-04, P4-05 | diff test on two deck options |

## P13: Import/export, packaging, release (→ v1.0)

| ID | Task | Deps | Acceptance criteria |
|---|---|---|---|
| P13-01 | Export GLB (instanced) and STL (selection) | P2-05 | the GLB opens in Blender with correct scale/orientation (Z-up converted to glTF Y-up at export) |
| P13-02 | DXF import as an underlay/trace layer (lines, polylines, arcs) | P6-10 | import a sample plat DXF |
| P13-03 | (C) IFC import of walls/slabs as massing assemblies (web-ifc) | P7-02 | import a sample IFC |
| P13-04 | Installers: Tauri bundles for macOS (signed + notarized), Windows (signed MSI/NSIS), Linux (AppImage/deb); release workflow on tags | P0-07 | the installers launch on clean VMs |
| P13-05 | Auto-update (Tauri updater with a signed manifest hosted on GitHub Releases) | P13-04 | v1.0.0 → v1.0.1 update test |
| P13-06 | File association for `.hcad`, thumbnails, recent-files OS integration | P13-04 | double-click opens the app |
| P13-07 | User docs (`docs/user/`): getting started, deck tutorial, phone shopping | — | reviewed |
| P13-08 | Performance pass against NFR-1 on the reference hardware; fix regressions | P7-10 | the perf report is committed |
| P13-09 | Accessibility pass (keyboard-only flows, contrast, mobile touch targets) | — | checklist complete |

---

## P14: Site/building integration, roofing and plumbing (requested after v1 testing)
The level of detail asked for: real construction logic, not shapes. Done in this order, one PR each.

**P14a: Groups, basements, pools**
| ID | Task | Acceptance |
|---|---|---|
| P14-01 | Group objects from the Project tab: select several rows (Shift/Ctrl), Group / Ungroup from a context menu and the Edit menu, groups listed and selectable as one; works for assemblies as well as parts | group three assemblies, move the group, undo; the group shows in the tree |
| P14-02 | Terrain is cut out under buildings with levels below grade (basements): the ground surface, contours and anything drawn as "ground" stop at the excavation outline; the excavation volume is reported in Problems and cut/fill | a basement level under a house: no ground surface through the basement; excavation volume matches footprint × depth |
| P14-03 | Pools are flat: the pool's coping sits at one level; where the bank rises above it, Problems says so and "Add retaining wall" builds a retaining wall round the cut sides (heights from the terrain) | pool on a slope: wall on the uphill sides only, tops at the bank height, counted in the Material List |

**P14b: Shingle roofing**
| ID | Task | Acceptance |
|---|---|---|
| P14-04 | Roof covering system on the `roof` assembly: sheathing, synthetic underlayment, ice and water shield (eaves, valleys, penetrations), drip edge (eaves and rakes), starter shingles, field shingles by the square with waste, hip and ridge caps, ridge vent, box vents, pipe boots, step flashing, nails and roof cement; options for metal and tile later | a 40 × 28 ft gable: shingle bundles = area / 33.3 sq ft per bundle plus waste; drip edge = eave + rake length; ridge caps = ridge length |

**P14c: Plumbing**
| ID | Task | Acceptance |
|---|---|---|
| P14-05 | Plumbing catalog: fixtures (toilet, lavatory, kitchen sink, tub, shower, washer box, water heater, hose bib), PEX and copper supply, PVC/ABS drain-waste-vent pipe, fittings, traps, valves, hangers and straps, vents | seed items with real sizes and prices |
| P14-06 | `fixture` assembly: placed on a level or against a wall with its supply and drain connection points (hot, cold, drain, vent) | place a toilet and a sink; connection points are drawn |
| P14-07 | `pipeRun` assembly: a polyline of 3D points with a system (hot, cold, drain, vent), size and material; generates pipe lengths by stock length, elbows and tees at bends and branches, hangers at spacing; drains slope 1/4 in per foot | 20 ft of 2 in drain falls 5 in; fittings counted |
| P14-08 | Pipe tool with auto-route: click a fixture connection and then another point (a fixture, a stack, a main); the app shows a semi-transparent proposed route (orthogonal, through floor/wall framing bays, avoiding joists and openings, keeping drain slope and minimum vent distances); click to accept, or click anywhere to add a waypoint and continue routing from there; Escape steps back | route a sink drain to a stack through a floor; preview then commit as one undo step |
| P14-09 | Plumbing checks in Problems: drain slope, trap arm length, fixture unit load vs pipe size, missing vents, a fixture with no supply or drain | warnings with the fixture selected on click |
| P14-10 | Help topics, an example project (a bathroom and kitchen with routed lines), and the stress test updated | |

**P15: Electrical, HVAC, gas and low voltage**
| ID | Task | Acceptance |
|---|---|---|
| P15-01 | Catalog: panels, breakers (plain, AFCI, GFCI), receptacles, switches, lights, fans, detectors, boxes, NM-B cable by gauge, SE cable, Cat 6, coax, thermostat wire; furnace, air handler, condenser, registers, grilles, round duct (flex and metal) and fittings, tape, mastic, hangers, flues, filters, fans; black iron gas pipe and fittings, valves, connectors, sediment traps, meter set | seed items with real sizes and placeholder prices |
| P15-02 | `fixture` generalised to every device and piece of equipment: power, supply, return, exhaust, gas and low-voltage connection points with heights, loads (VA, volts, breaker, cable), airflow and BTU; its own hardware counted | place each kind; connections are marked; Material List has its hardware |
| P15-03 | `cableRun` and `ductRun` assemblies, and gas on `pipeRun`: stock lengths, bends, staples/hangers, tape, mastic, clamps; checks for cable against breaker, voltage drop, duct size against airflow, flex length, rigid exhaust, gas pipe against appliance load | table-driven tests |
| P15-04 | One run tool for every medium, with auto-route: cable (circuit sized from the loads), duct (sized from the airflow, tees add to the branch they join), gas (a joining pipe adds its load) | draw a circuit panel → receptacle → receptacle; duct register → furnace; gas furnace → meter |
| P15-05 | Project checks in Problems: circuit load over 80 % of its breaker, wet receptacles without ground-fault protection, no smoke alarm, return air under 80 % of supply, no thermostat, any device connection with nothing joined | example project has none |
| P15-06 | Help topics, an example project and the stress test updated | |

**P16: Furniture, appliances and items of your own**
| ID | Task | Acceptance |
|---|---|---|
| P16-01 | Catalog categories `furniture` and `appliance`: beds, nightstands, dressers, wardrobes, sofas, chairs, tables, desks, shelving, outdoor furniture, TVs 32 to 75 in, kitchen, laundry and utility appliances, and more built-in cabinets (vanities, pantry, tall, laundry, garage, countertops), all generic blocks at real sizes | search finds each; Material List counts them |
| P16-02 | Place part takes a second click for the way a furniture or appliance item faces | a bed faces the way the second click points |
| P16-03 | Items of your own: `catalog.addItem` and `catalog.removeItem`; Catalog → New item (name, kind, shape, size in the project's units, colour, price) and Make my own version on any unit item; saved in the project | create, place, count, remove, undo |
| P16-05 | Detailed models instead of blocks: a `furnishing` assembly and a model library (refrigerators, ranges, dishwashers, washers, TVs, cabinets, beds, dressers, sofas, tables, chairs, shelving, fixtures, equipment) built from `display.mat.*` pieces; cabinet runs, fixtures and made items use them | each modelled item draws from many pieces inside its size and is counted once |
| P16-04 | Help topic, a furnished example project and the stress test updated | |

**P17: Catalog depth, openings, framing, flooring, library**
| ID | Task | Acceptance |
|---|---|---|
| P17-01 | Flooring that is drawn: planks (solid, engineered, laminate, vinyl, bamboo) in a stagger, bond, stack or herringbone layout; installation (nail, staple, glue, float) decides underlayment, fasteners and adhesive; sheet goods and carpet drawn as a slab with pad and tack strip | each installation lists its layers |
| P17-02 | Tile system: cement board with screws and tape, uncoupling or crack-isolation membrane, thinset by trowel, spacers, leveling clips, grout checks, movement-joint caulk, sealer; more tile sizes and kinds | the bathroom example lists the whole system |
| P17-03 | Detailed windows (eight styles, many sizes, grid, colours) and doors (flush, panel, shaker, French, entry, slider, garage, bifold, barn); the opening tool takes the item chosen in the Catalog | each draws from many pieces |
| P17-04 | Service and wiring: utility pole, service pole, meter, transformer, panel feed, counted breakers (plain, arc-fault, ground-fault), panel spaces check; more light kinds; wired and plumbed appliances | the electrical example runs pole to meter to panel to circuits |
| P17-05 | Framing: I-joists drawn as I sections, open-web floor trusses, roof trusses (fink, king, queen, howe, scissor, attic, mono) with ties and bracing | a truss roof is counted by span and drawn |
| P17-06 | A personal library of made items kept on the computer, exported and imported as a file | survives a reload; copies into a project on use |
| P17-07 | Catalog audit: consistent sizes and nominal names, gutters, house wrap, vinyl siding, sump, mailbox and other missing items | audit script clean |

## Definition of Done (every task)
1. The acceptance criteria are met, with tests committed (unit/golden/e2e as applicable).
2. `pnpm lint && pnpm typecheck && pnpm test` pass. CI is green.
3. Docs are updated if behavior or design changed. `STATUS.md` is updated.
4. Any schema change has a migration and a fixture.
5. UI work: a screenshot or GIF in the PR description.

## Risks and mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| WebKitGTK WebGL performance on Linux | Linux fps below NFR-1 | P2-01 spike; Electron fallback via PlatformAdapter (ADR-0001) |
| CSG cost at scale | slow regeneration | analytic fast path, content-addressed mesh cache, ops only where needed, preview mode while dragging |
| Generator complexity (roofs, hips, stairs) | schedule slip | ship gable/shed first; hip and custom roofs behind a feature flag; golden tests per case |
| Span table accuracy and liability | user builds unsafe structures | warnings only, cite sources, disclaimer in the UI and docs ("not engineering advice") |
| Catalog breadth | lists feel incomplete | user-editable catalog, CSV price import, ad-hoc mobile items |
| Elevation hidden-line artifacts | ugly drawings | proxies at small scales; BSP refinement (P9-09) |
| Scope creep | never shipping | milestones are shippable. M2 (deck plus phone shopping via P8) is the first real-user release candidate |
