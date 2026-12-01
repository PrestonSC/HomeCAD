# STATUS: implementation progress

Update this file in the same commit that completes a task. Format: `- [x] ID Title: note (PR #)`. `[~]` = partly done, with what is missing.

**Current phase:** P0–P13 built (see the `[~]`/`[ ]` items for what is left)  
**Last updated:** 2026-11-30 (UI polish pass and search palette)

## Done before implementation (planning PR)
- [x] Design docs, ADRs, implementation plan
- [x] `schemas/project.schema.json`, `schemas/catalog.schema.json` (v1)
- [x] `catalog/seed/us-core.json` (expanded to 412 items in P1-07)
- [x] `examples/simple-deck.project.json` (validates against the schema; expanded in P5-12)
- [x] Supabase migration + scenario tests (verified on Postgres 16 with a stubbed `auth` schema)
- [x] `render.yaml`, `.env.example`, `.gitignore`, `.editorconfig`, `.nvmrc`, PR template


## P0: Foundations
- [x] P0-01 Monorepo scaffold: pnpm workspaces, Turborepo, root `package.json` scripts… — pnpm 10 + Turborepo; `pnpm install && pnpm build` verified from a clean clone
- [x] P0-02 Shared configs: `packages/tsconfig` (base/lib/react), `packages/eslint-config` (flat… — `@homecad/tsconfig` (base/lib/react), `@homecad/eslint-config` (flat; bans default exports, DOM globals/react/three/tauri in domain pkgs, `Math.random`/`Date.now`), Prettier
- [x] P0-03 Create empty packages listed in `architecture/overview.md` §3, each with `src/index.ts`… — 11 packages with placeholder src + test + README; internal deps mirror the layering graph
- [x] P0-04 Layering enforcement with dependency-cruiser (rules from overview §3), including "no… — `.dependency-cruiser.cjs` (per-package allowed deps, mobile limited to sync/ui/units, no cycles); violation caught then removed
- [x] P0-05 `apps/desktop`: Tauri 2 + React + Vite hello world. `pnpm dev:web` serves the same UI in… — Vite 8 + React 19 + Tauri 2. Verified on Linux: `cargo check`, debug binary launches and stays up under xvfb, web build + Playwright smoke. macOS/Windows not yet exercised (CI only builds Linux)
- [x] P0-06 `apps/mobile`: Vite + React + vite-plugin-pwa hello world — PWA with Workbox; verified in Chromium: manifest + icons load, SW activates, page reloads with the server down. Lighthouse not run (no network)
- [x] P0-07 GitHub Actions CI: install (with cache), lint, typecheck, test, build; Playwright… — `.github/workflows/ci.yml`: checks, e2e, tauri (Rust build + xvfb launch), supabase-sql. First real run happens on this PR
- [x] P0-08 Dependabot/Renovate config, CODEOWNERS (optional), PR template already in `.github/` — Dependabot (npm, cargo, actions). CODEOWNERS skipped (optional, single owner)
- [x] P0-09 Schema tooling: ajv validation of `examples/*.json` and `catalog/seed/*.json` against… — `tools/schema-tests` (ajv 2020): examples + seed validate, bad data rejected, example→catalog refs resolve

## P1: Domain core (pure TS)
- [x] P1-01 `units`: parse lengths (ft-in-fractions, decimal in/ft, mm/cm/m, arithmetic `+ - * /`… — 259 tests incl. fast-check round trips; 98.6% line coverage; rules in `packages/units/README.md`
- [x] P1-02 `units`: angle parse/format (deg, deg-min-sec, roof pitch `6/12`, percent slope)… — pitch accepts `6/12`, `6:12`, `50%`, angles; areas/volumes incl. US gallons and acres
- [x] P1-03 `core`: primitives (Vec2/3, Quat, Transform, Matrix4 helpers with float64) and ULID ids — vec/quat/mat4/transform (column-major float64, right-handed Z-up) + monotonic ULIDs with injected clock/RNG; property-tested
- [x] P1-04 `core`: zod schemas for the whole `ProjectDocument` per `design/domain-model.md`… — zod schemas for the whole document in `core/src/schema`; `createEmptyProject`. Instead of diffing generated JSON Schema (brittle), `tools/schema-tests` runs 74 mutated documents through BOTH validators and requires identical verdicts, plus equal top-level keys and assembly types
- [x] P1-05 `core`: DocumentStore (Zustand vanilla + Immer patches), CommandBus… — `DocumentStore` (zustand vanilla + Immer patches), `CommandBus` (validate, transactions, coalescing, undo/redo, events, optional full validation), 14 v1 commands; `src/commands/README.md`; randomized undo-all/redo-all property test
- [x] P1-06 `catalog`: types/zod per `design/materials-catalog.md`, loader for seed + user + project… — layered `CatalogResolver` (project > user > seed) with typed errors, search, cheapest-covering `pickLinearVariant`, price overrides, waste/department lookup; `snapshotCatalog`/`diffSnapshots`; bundled seed
- [x] P1-07 Expand the seed catalog to the full v1 list in `materials-catalog.md` §5 (US imperial)… — seed grown 68 → 412 items across all 24 categories (US imperial, actual dims in mm, placeholder prices); validated by JSON Schema, zod and 8 acceptance tests
- [x] P1-08 `file-format`: `.hcad` zip read/write (fflate), manifest + checksums, stable JSON… — `writeHcad`/`readHcad`/`peekHcad`: zip + manifest + SHA-256 (pure TS), stable sorted JSON, deterministic bytes, migration runner (empty chain; fixtures arrive with v2), unknown-field tolerance, catalog freezing; real-file round trip + fixed-point re-save tested
- [x] P1-09 `core`: DependencyGraph + ChangeTracker (patch paths → dirty entity ids → dependent… — `DependencyGraph` (hosts, relations, ownership, site, generator-declared) with hard/soft edges, iterative Tarjan for ordering and cycle diagnostics, `ChangeTracker` (patches → dirty ids in regeneration order, rebuilds the graph only when links can change); caught and fixed a command that dirtied every assembly on delete
- [x] P1-10 `core`: selection model (assembly / part role key / multi), visibility evaluation (phase… — phase×filter truth table from the design doc, options (primary fallback), layers, flags, host/owner inheritance, per-part phases for generated parts; `Selection` + `SelectionStore` (prunes after deletes; never an edit)

## P2: Desktop shell and viewport (→ M0)
- [~] P2-01 Spike: render 50k instanced boxes (20 unique geometries) with orbit controls in Tauri on… — **tooling and Linux software-GL baseline done; real-hardware numbers needed** (`pnpm bench:tauri`, `pnpm bench:web -- --headed`; see `docs/plan/spikes/P2-01-webview-perf.md`). ADR-0001 stands until then
- [x] P2-02 `PlatformAdapter` interface + Tauri impl (open/save dialogs, read/write bytes, app data… — `PlatformAdapter` with Tauri and browser implementations (all logic unit-tested with fakes), crash-safe Rust `save_atomic` (temp + fsync + `.bak` copy + rename, scope-checked), recents, app files; runtime self-test of the real plugins/scopes in CI (it caught a scope bug); temporary file panel proves one UI works on both. Details: `docs/design/platform.md`
- [x] P2-03 App shell layout per `ui-ux.md` §1 (resizable panels, tabs, bottom drawer), menus (native… — resizable/foldable panels with tabs and a bottom drawer (mouse and keyboard, fits small windows, remembered in `layout.json`); File/Edit/View menus defined once and shown natively in Tauri or in-app in the browser; shortcut engine remappable via `keybindings.json`; app controller with unsaved-changes guard and window title. Dirty now means history position (undo back to saved = clean). Details: `docs/design/ui-ux.md` §8
- [x] P2-04 Viewport: three.js canvas (plain three.js, ADR-0007), Z-up turntable camera, orbit/pan/zoom-to-cursor, view cube, adaptive grid on the working plane, perspective/ortho toggle, standard views on keys `1`–`6`/`0` — pure camera math with property tests, on-demand rendering, e2e with real WebGL. Details: `docs/design/ui-ux.md` §10
- [x] P2-05 Derived store + batch renderer — `ResolvedPart` + `PartsDerivation` (reuses unchanged parts) and a pure `BatchTable` in `packages/geometry` (instanced batches keyed by geometry hash + material, swap-remove, 1.5× growth, dirty ranges); `SceneBatches` in the viewport shares its buffers with three.js `InstancedMesh`es. Parts are boxes until P3-01 brings real meshes. Perf AC checked by counts (1,000 added to 10,000 writes exactly 1,000 matrices). Details: `docs/design/geometry-and-rendering.md` §3.4
- [x] P2-06 GPU picking (id buffer: batch + instance in 32 bits, read back a 5×5 block around the cursor), hover outline, selection outline, click → assembly / loose part, Tab and Shift+Tab drill in and out, Shift-click toggles, Escape clears. Verified on 50,000 parts. Details: `docs/design/ui-ux.md` §10
- [x] P2-07 Project tree (ARIA tree, keyboard, reveals viewport selection), layers panel (`layer.create/update/delete` commands), properties panel (fields built from the zod schema plus UI metadata; every edit is a command, so undoable); hidden/layer/phase/option visibility now drives what the viewport draws. Details: `docs/design/ui-ux.md` §11
- [x] P2-08 New-project wizard (name, units, Blank/House/Shed templates built from commands), Open Recent dialog, autosave to recovery copies + recovery dialog at startup (recovered work stays unsaved), window-close guard in Tauri, `core:window:allow-destroy` capability. Fixed a save race (the recents update no longer keeps the app busy). Details: `docs/design/file-format.md` §4, `docs/design/ui-ux.md` §11
- [x] P2-09 Plan tab: straight-down orthographic viewport (`mode: 'plan'`), pan and zoom only, level picker, cut plane 1.2 m above the level (clips drawing and picking), each tab remembers its camera, selection shared with 3D. Details: `docs/design/ui-ux.md` §11
- [x] P2-10 `WorkerPool` (Comlink): lazy workers, priority queue, transferables, cancellation (queued jobs dropped; running jobs cancelled by killing and replacing the worker), timeouts; geometry worker loads manifold-3d (WASM) and passes a boolean self-test in Node, in Chromium (e2e on the production bundle) and in the Tauri self-test step. Details: `docs/design/geometry-and-rendering.md` §4
- [x] P2-11 Undo/redo buttons in the title bar, History panel (every step, click to jump), Problems panel fed by `validateDocument` (unknown catalog items, dimension/kind mismatches, missing owners/hosts, hosting loops; click selects the entity; count on the tab). Phase 2 is complete. Details: `docs/design/ui-ux.md` §12

## P3: Geometry and manual parts
- [x] P3-01 `buildPartMesh`: boards (profile × length, rips, round and pipe profiles), sheets (outline with holes), units (box, cylinder, fastener), cut pieces; feature edges (>20°), exact volume, bbox, face areas, geometry hash. A 2x4×92-5/8" is exact. Details: `docs/design/geometry-and-rendering.md` §5
- [x] P3-02 `applyOps`: miter, bevel, compound, notch, dado, rabbet, birdsmouth, hole, taper, cutPlane through manifold-3d (injected module, so the package stays pure); every op checked against its analytic volume; about 0.2 ms per part; `meshPart` job in the geometry worker. `subtractSolid` is reported as skipped. Details: §5
- [x] P3-03 2D geometry: booleans (Clipper2 port), offsets and bands (built from strokes + booleans because clipper2-js's offset routine is broken), earcut triangulation with holes, point-in-polygon, segment clipping, bulge arcs. Details: §5
- [x] P3-04 Snapping engine in `packages/geometry` (`snap.ts`, `space.ts`): part features (corners, midpoints, centre, face centres, edges), a spatial index, ranking by screen distance with kind priorities, perpendicular / parallel / extension inference from the last point, axis lock (Shift), grid; viewport marker and tooltip ("Endpoint · 2x4"); Ctrl turns it off. Details: `docs/design/geometry-and-rendering.md` §6
- [x] P3-05 Command line (type `3' 6"`, `@3',4'`, `4',8'`, angles, counts; parsed with `packages/units`) that any tool can ask for, started by typing a digit in the viewport; working plane from a face or back to the level floor. Details: `docs/design/ui-ux.md` §13
- [x] P3-06 Catalog browser (search, category list with counts, favourites kept in `favorites.json`, item details, project price overrides through `catalog.setPrice`/`clearPrice`, "Use for placing" for P3-07). 2x4 found in well under 50 ms. Details: `docs/design/ui-ux.md` §12
- [x] P3-07 Place Part tool (board with two points or a typed length, sheet with two corners or a typed size, unit with a click) with live ghost preview; one undo step. Details: `docs/design/ui-ux.md` §13
- [x] P3-08 Move, Copy, Rotate (15° snap, Alt for free), Mirror (exact for boxes), linear Array, Layout on Center (16" O.C. on an 8' line gives 7), Polar array on selected parts; align maths is in `transform-ops.ts` but has no tool yet; no along-a-path array. Details: §13
- [x] P3-09 Cut tools: miter, bevel (click near an end, type the angle), hole, notch, trim to face (a `cutPlane` against another part's face) and extend to face (exact length); the viewport now draws real shapes, and parts with cuts show the exact cut a moment later from the geometry worker. Details: `docs/design/ui-ux.md` §14
- [x] P3-10 Groups (Ctrl+G / Ctrl+Shift+G; clicking a grouped part selects the group) and reusable components: save a selection, insert it again and again, edit the master, and every instance follows (`component.*` commands, Components list in the Project tab). Details: §14
- [x] P3-11 Place Fastener tool (drives the chosen screw into the clicked face, head flush, square to the face) and a Fasteners editor on parts for implicit rules (per inch, per joint, per sq ft, fixed). P4 will count both. Details: §13

## P4: Material lists and cut lists (→ M1) — done
- [x] P4-01 `packages/bom`: scope selection (project, phase, option, assemblies, level, structure, selection; new work vs existing; demolition listed apart; component masters never bought) and takeoff per kind (cuts, sheet pieces, units, bulk, coverage) plus fasteners from fastening rules. Details: `docs/design/material-lists-and-cutlists.md` §10
- [x] P4-02 `optimizeCuts`: first-fit decreasing, empty-the-emptiest and merge passes, per-piece downsizing, price or length objective, kerf, deterministic; property tests; 500 cuts in about 25 ms. Details: §10
- [x] P4-03 `nestSheets`: guillotine best-short-side-fit nesting with kerf and grain, whole sheets set aside, property tests (no overlaps, inside the sheet, grain respected). Details: §10
- [x] P4-04 `buildMaterialList`: stock variants and packs, waste (override → item → project; offcuts and sheet gaps cover it first), prices, tax, subtotals, stable `lineKey`s, part labels. Details: `docs/design/material-lists-and-cutlists.md` §10
- [x] P4-05 BOM worker and Material List panel: group, sort, filter, waste override, pin variant, usage drill-down selecting parts; 5 000 parts build in about 250 ms (a plain table, not TanStack: the list is short and grouped). Details: §10
- [x] P4-06 Cut List panel with to-scale SVG bars and sheet layouts from the same `Diagram` data as the PDF; labels `<assembly short>-<nn>`
- [x] P4-07 Exports: CSV (material and cut list), JSON, PDF via pdf-lib; e2e download test
- [x] P4-08 Saved scopes: `scope.create/update/delete` commands and the scope bar; the scope persists in the file
- [x] P4-09 `examples/workbench.project.json` + `workbench.expected-bom.json`; the reference test asserts the hand takeoff ($78.55)

## P5: Assembly framework and outdoor builds (→ M2)
- [x] P5-01 `assemblies` framework: registry, params migration, engine (dependency order, caching, overrides, orphans, owned add-ons, last good result kept on failure), `assembly.explode`, `assembly.retargetOverride`. Details: `docs/design/parametric-assemblies.md` §6
- [~] P5-02 Partly: per-assembly caching, last-good result and `preview` mode are in the engine; the viewport and the Problems panel share one resolution per edit. Worker dispatch and edit handles wait for the creation tools (P5-10)
- [x] P5-03 Helpers: `layoutOnCenter`, `placeLinear`, `boardRuns` (row fill for decking; paver patterns come with P5-09), `fillSheets`, `splitRun`/`splitAtSupports`, `stairCalc`, deck-joist span table (unverified, flagged in the JSON)
- [x] P5-04 `footing` (pier, strip) and `slab` generators; golden: 10' × 10' × 4" slab holds 1.23 cu yd
- [x] P5-05 `deck` generator: ledger or freestanding, joists, rim, hangers, blocking, automatic beams, posts cut to terrain, footings, decking (parallel, diagonal, picture frame; splices over joists), fascia, span, cantilever and frost checks; golden 12' × 16' deck (13 joists, 25 boards, 3 posts)
- [x] P5-06 `stair` generator (straight): equal risers from `stairCalc`, stringers, treads, risers, kicker, code checks; golden: 30" rise gives 4 risers of 7-1/2" and 3 treads. Landings and L/U shapes are not done. Details: `parametric-assemblies.md` §7
- [x] P5-07 `railing` generator: posts, rails following slopes, balusters or cable, 4" sphere rule, hosted on a deck; golden: a 12' run at 36" with 2x2 balusters = 3 posts, 24 balusters
- [x] P5-08 `fence` generator: privacy, picket, shadowbox, panels; posts cut to the terrain in concrete; gates; stepped or racked; golden: a 50' privacy fence = 7 bays, 8 posts
- [x] P5-09 `patio` generator: paver patterns with cut pavers clipped to the outline, border course, base, fabric, edge restraint, joint sand, or a slab; golden: a 12' × 12' running-bond patio covered to within the joints
- [x] P5-10 Drawing tools for deck, stairs, railing, fence, patio, slab and footing; a Parameters form built from each generator's schema; hide or re-material a generated part; edit list and Explode. e2e: draw a deck, add stairs and a railing, see the list
- [x] P5-11 View ▸ Fasteners: draws fastening rules as instanced units on the selected parts or on all (20,000 at most); display only. Near-camera culling is not done
- [x] P5-12 `examples/simple-deck.project.json` rewritten to the generators' parameters, with `simple-deck.expected-bom.json`; reference test passes (cost within 2%, no warnings)

## P6: Site and landscape (→ M3)
- [~] P6-01 `site`: bearing and call parsers and `traverse` with closure error and precision ratio (a clean lot closes under 0.01'); drawn and GeoJSON boundaries are not done
- [x] P6-02 Site tab: survey calls table with live closure and precision ratio, Draw boundary, per-edge setbacks with buildable area, and `SETBACK_VIOLATION` warnings; e2e: four calls draw a closed lot. GeoJSON and drawn boundaries are not done
- [x] P6-03 `site`: terrain from flat, plane or TIN with `elevationAt`, normals, slope, profiles, contours and mesh; breaklines are sampled, not truly constrained
- [~] P6-04 Terrain surface, contours, spot markers and the Spot elevations tool; survey points are pasted as text (no file picker yet); the 5,000-point frame rate has not been measured
- [x] P6-05 Terrain is passed to the generators (viewport, Problems panel and material list); golden: a deck on a sloped plane has posts of different lengths
- [~] P6-06 `gradingPad` generator with `cutFill` (10 × 10 ft pad cut 1 ft = 3.70 cu yd); no daylight slopes, and slab and patio excavations are not shown as terrain cuts
- [x] P6-07 `yardZone` generator (lawn, bed, mulch, gravel, edging, plants by spacing) and a drawing tool; golden: a 200 sq ft mulch bed at 3" = 1.85 cu yd
- [x] P6-08 `path` generator on the patio surfaces, with a Walkway drawing tool; golden: a 3' × 40' walkway
- [~] P6-09 Trees/plants library + placement (existing/new, mature-size toggle) — `tree` assembly (shade, ornamental, evergreen, columnar, shrub), planted and mature sizes, drawn as stacked discs, one nursery plant bought; Outdoor → Tree or shrub. No project-wide mature switch or removal service line yet (PR pending)
- [x] P6-10 Underlays: image/PDF import with 2-point scale calibration and opacity — PNG/JPEG/PDF (first page, drawn by pdf.js to a picture) on the site with opacity and Calibrate (two clicks + a known distance; 100 ft within 0.1 ft). Not done: choosing another PDF page, rotation, dragging, level placement
- [x] P6-11 North arrow, location and true-north angle, and the sun (NOAA equations, checked against known noon heights) lighting the scene for a date and hour

## P7: Building structures (→ M4)
- [x] P7-01 Levels: `level.update/delete`, `structure.update/delete`; Levels panel (add building and levels, edit elevations and heights, show/hide, delete); the active level moves the working plane, hosts new walls, floors and foundations, and sets the plan's level
- [x] P7-02 `wall` generator: plates with splices, field studs on a grid, ends and corners, openings framed from the hosted openings' parameters, sheathing and drywall sheets cut round openings, insulation and siding as coverage; golden: a 12 ft wall is 3 plates and 10 studs
- [x] P7-03 Corners (three-stud, california, ladder) and T intersections as parameters; `joinWalls` computes them and the `joins` relations; keys survive a change of length; golden: a four-wall room
- [x] P7-04 `opening` (door, window): kings, jacks, header, sill, cripples from the wall; fixture and casing from the opening; header check against an unverified table; moving an opening keeps edits to its king studs
- [~] P7-05 Wall, Door, Window, Floor and Foundation tools (closing a room, joining to existing walls, clicking a wall for an opening); e2e: draw a room, a door and a window, see the list. No wall-specific property panel yet (the generic Parameters form covers it)
- [x] P7-06 `floor` generator: rim, joists (spliced over beams, or on hangers at flush beams), beams, blocking, stairwell headers and trimmers, subfloor sheets; golden: a 24' × 16' floor of 2x10 at 16" with a mid beam = 19 joists, 12 sheets' worth
- [x] P7-07 `roof` generator: gable, shed and hip rafters, ridge and hips, ceiling joists, collar ties, sheathing, underlayment, shingles with starter and ridge cap, drip edge and fascia; golden: a 24' × 30' 6/12 gable is 930 sq ft. No trusses (none in the catalog)
- [x] P7-08 `foundation` generator (stem wall or strip footing): concrete, rebar, anchor bolts; golden: a 24' × 30' stem wall = 3.56 + 10.67 cu yd, 22 bolts
- [~] P7-09 `ceiling` generator and the stair `headroom` check (fires under 6'8"); stairs are not yet cut into a floor's stairwell automatically
- [x] P7-10 `examples/small-house.project.json` and expected BOM; reference tests pass. The 30 fps orbit on real hardware is not measured

## P8: Cloud sync and mobile (→ M5) — can start after P4
- [x] P8-01 `supabase init`, commit `config.toml`; verify the migration applies with `supabase db… — `config.jsonc` (CLI 3.4 writes JSONC, not TOML); OTP email templates in `supabase/templates/`
- [x] P8-02 Convert `supabase/tests/material_lists_scenarios.sql` into pgTAP (`supabase test db`); CI… — `supabase/tests/database/rls.test.sql`; CI runs it on the real Supabase image
- [x] P8-03 `packages/sync`: typed client (`database.types.ts` generated), auth helpers (OTP)… — `packages/sync`: client, OTP auth, publish, purchase status
- [x] P8-04 `apps/mobile`: auth screens, lists screen, list detail (group/check/partial… — `apps/mobile` screens + Playwright against a local Supabase (sign-in by real emailed code)
- [x] P8-05 Mobile offline — own small queue instead of TanStack Query: changes saved on the phone and sent on reconnect (`outbox.ts`), last lists cached, Workbox precache; e2e: offline tick 3 + add → online → server has all
- [~] P8-06 Sharing: create invite (owner), `/invite/:token` accept flow, member list, leave list… — SKIPPED: personal use only (no sharing); invite tables stay unused
- [x] P8-07 Desktop: Send to phone dialog (password sign-in, session in local storage not the keychain), QR code, `sync.published`, bought counts in the Material List panel
- [x] P8-08 Deploy: `supabase-deploy.yml` applies migrations (ran green); Render static site from `render.yaml`

## P9: Drawings (→ M6)
- [x] P9-01 `drawings`: Drawing2D model + SVG renderer + line weight/hatch tables — model.ts, styles.ts (line weights by scale, hatches), svg.ts; stable output, unit tests
- [x] P9-02 Plan cut: manifold slice at the cut height → poché; below-cut projection; wall bands at… — plan cut from mesh slices with poché, below-cut outlines, door swings and window symbols; walls are one hatched band at 1/4" = 1' and smaller (studs at larger scales); golden plan SVGs. Parts with cuts (ops) show uncut
- [x] P9-03 Elevation projection (painter's algorithm with filled silhouettes + feature edges)… — elevations by painter's algorithm, 4 goldens, well under 3 s; terrain profile with earth hatch when the caller passes `groundAt` (the app does); feature edges optional
- [~] P9-04 Sections (arbitrary plane), section/elevation markers placed in the plan, which create… — sectionView (arbitrary vertical plane), view.* and annotation.* commands, effectiveView/drawView: a marker moves its view (tested). Views panel makes a section with its marker; the marker is moved by the Cut at box (no drag in the plan yet)
- [~] P9-05 Associative dimensions + auto-dimension (wall chains, levels); text, leaders, tags — associative dimensions (refs to walls, openings, parts), auto-dimension for a plan (overall + chains through openings), text and leaders, broken refs drawn as a red ?. Plan views only; elevation dimensions, level dims and angular/radial styles are not built; chain dimensions are not yet placed on the outside of every wall
- [~] P9-06 2D drafting tools in plan views (line/arc/region/hatch annotations) — line, hatched region and note tools (Views panel → Drafting) make annotations on the active level that show on its plans, print and export; regions pick their hatch in the panel. Arcs are not built (no annotation kind for them)
- [~] P9-07 Sheets: sizes, title block, viewports at scale, sheet editor — sheet sizes, title block, viewports at scale; golden sheet with plan + 2 elevations at 1/4" = 1'. Sheets are made from the Views panel with views packed automatically; no editor to move or rescale viewports, viewport crop not applied
- [~] P9-08 PDF (vector) and DXF export of views and sheets — vector PDF (true paper mm; ruler page test: 100 mm = 283.46 pt) and ASCII DXF (R12); hatches print as flat tints in PDF and are omitted from DXF. Not yet checked against a physical print. Export buttons (PDF, DXF, SVG) are in the drawing dialog
- [~] P9-09 (C) BSP refinement for interpenetrating parts in elevations — NOT STARTED (C priority)

## P10: Masonry, retaining walls, pools (→ M7)
- [x] P10-01 `masonryWall` generator: units by course with bonds (running, stack, flemish, english)… — `masonryWall`: running/stack/english/flemish, halves and cuts by clipping, interlock or butt corners, openings with lintels, mortar, rebar, grout, bond beams, cap; hand-checked CMU (87 + 6 halves) and brick (189 + 12) cases; the material list buys it. Corners assumed square
- [x] P10-02 `retainingWall` generator: setback per course, buried course, drainage aggregate + pipe… — `retainingWall`: setback per course, buried courses, bottom steps with the terrain, base, drain rock, pipe, fabric, geogrid, engineer check at 4 ft. Straight walls only
- [~] P10-03 `pool` generator (rectangle + freeform, depth profile, gunite/vinyl/fiberglass… — `pool`: rectangle and freeform, depth profile, gunite (shell, floor mat, plaster) and vinyl liner, tile, coping, fittings, equipment, barrier/diving checks; 16×32 ft volume within 1% of analytic. No fiberglass, steps or equipment pad; excavation is reported, not a part
- [~] P10-04 Tools + panels for masonry/retaining/pool; pool water rendering — draw tools for masonry wall, retaining wall and pool; "Add a paver patio round it" on a pool; e2e covers both. No pool water rendering

## P11: Finishes and appearance (→ M8)
- [~] P11-01 Surfaces API: generators emit `GeneratedSurface`s (wall faces per room side, floor tops… — walls (interior and exterior face, openings taken out), floors and ceilings offer surfaces; the engine returns them with world frames and areas; a selected assembly lists its surfaces with areas in Properties. Clicking a face in the 3D view to pick it is not built
- [x] P11-02 Paint/stain: apply to surfaces/faces, coats, primer, color picker with brand color name… — `paint` assembly on surface references: area less openings × coats ÷ the product's default coats, primer, colour and brand colour name; golden 12×12 room, 8 ft walls, 2 coats: 1.8 gal of paint. A deleted wall flags the paint with a warning
- [x] P11-03 Flooring + underlayment + transitions (`flooring` assembly) with boxes; tile (`tile`… — `flooring` (boxes by yield, underlayment, transitions) and `tile` (pattern layout from the corner, whole and cut tiles, thinset, grout, optional cement-board backer); goldens: 10×12 LVP is boxes, 5×8 bathroom is 40 whole + 14 cut tiles
- [x] P11-04 Trim runs (baseboard, crown, casing) along wall faces with mitered corners → linear cut… — `trimRun` along wall faces: stops at doorways, mitred at room corners, split to the longest board sold; golden baseboard round a room with a door (5 pieces, 4 boards)
- [x] P11-05 Drywall finishing quantities (tape, mud, corner bead) from drywall layers — walls: opt-in `drywallFinish` (tape, compound, corner bead); ceilings already had tape and compound; golden on the room case
- [~] P11-06 PBR materials + texture library (wood species, OSB, drywall, brick, pavers, concrete… — texture library made by code (wood, OSB, drywall, brick, pavers, concrete, grass, mulch, water), a Shaded/Realistic toggle in the viewport (textures wrapped by world position, sun shadows). No SSAO, and the visual baseline is attribute and shader-error checks in e2e, not pixel images
- [~] P11-07 Cabinets/fixtures: catalog GLB fixtures, `cabinetRun` assembly with countertop — `cabinetRun`: base cabinets filled from the run length (or listed), optional wall cabinets, laminate countertop cut from 8 ft blanks, a pull on each door; cabinets and countertop added to the seed catalog. No GLB fixture models (no model files yet)

## P12: Remodel phasing and options (→ M9)
- [x] P12-01 Phase manager UI (add/reorder phases), phase selector, view phase filters, color-by-phase… — `phase.create/update/move/delete`; Project tab has a Phases panel (working-in selector, view filter, colours, reorder, add, delete); the viewport draws existing grey and demolished red by the filter; e2e checks the four filters against the doc's table
- [x] P12-02 Demolish tool (entity + per-part override); edit-existing lock — `entity.demolish`/`entity.restore` (assemblies, parts, groups, structures, and single generated parts by override), "Demolish selection" button (select, then press), undoable; existing construction is locked while working in a new phase until "Edit existing" is ticked (a `guard` on the command bus); the material list excludes demolished work and lists it for removal
- [x] P12-03 Generators phase-aware: the "new opening in an existing wall" behavior per… — wall generator is phase-aware: an opening made in a later phase than its wall demolishes the studs it replaces and adds new framing in its phase, keeps the old finish layers and adds a patch of sheets round the opening; golden: existing wall + new window
- [x] P12-04 Design options: option sets, switcher, edit-in-option mode, accept option — `option.createSet/add/select/assign/accept`; Design options panel: switch what shows, work inside an option (new work goes in it), put the selection in an option, accept (deletes the others, undoable)
- [x] P12-05 Option compare: split view + material list diff + Δ cost — `diffMaterialLists` (added, removed, changed lines and Δ cost); Compare dialog shows both options from the south at one scale with the diff. Not a live split 3D view

## P13: Import/export, packaging, release (→ v1.0)
- [x] P13-01 Export GLB (instanced) and STL (selection) — File → Export 3D model (GLB: shapes shared, metres, Y up, linear colours) and Export selection (STL: millimetres, Z up). Tests parse the GLB structure and check scale and orientation; not opened in Blender here, so try that. Cuts (notches, holes) are not applied
- [~] P13-02 DXF import as an underlay/trace layer (lines, polylines, arcs) — `parseDxf` (LINE, LWPOLYLINE, POLYLINE with bulges, ARC, CIRCLE; units from the header) and Site tab → Underlay: the DXF is kept inside the .hcad and drawn grey under the model; sample plat in `examples/`. Image and PDF underlays and moving/scaling an underlay are not built; a recovery copy does not keep the DXF file
- [x] P13-03 (C) IFC import of walls/slabs as massing assemblies (web-ifc) — Site tab → Import IFC: walls become straight `wall` assemblies (length = long side of the footprint, height from the model) and slabs become `slab` outlines (convex hull) with their thickness, all at the `massing` level of detail on the site. Tested on `examples/sample-house.ifc` in Node and in the browser. Not imported: doors, windows, roofs, columns, curved or L-shaped walls (they become their bounding rectangle), storeys
- [~] P13-04 Installers: Tauri bundles for macOS (signed + notarized), Windows (signed MSI/NSIS)… — `.github/workflows/release.yml` builds macOS (both chips), Linux and Windows installers from a version tag into a draft release; signing needs your accounts (docs/release.md). Never run, so the first tag is the test
- [x] P13-05 Update checking instead of auto-update (by decision: no signing keys) — Help → Check for Updates compares the latest GitHub release with the running version and opens the release page; optional check at start (off by default). The app's version comes from `apps/desktop/package.json`. Installing is manual
- [~] P13-06 File association for `.hcad`, thumbnails, recent-files OS integration — the `.hcad` file type is registered in the installer config, and a double-clicked or "Open with" file now opens when the app starts (Windows, Linux: command line; macOS: open-file event, also kept for a cold start); asks about unsaved work first. A second double-click while the app is open starts a second window on Windows and Linux (no single-instance plugin); thumbnails not done. Needs a check on real Windows/macOS installs
- [x] P13-07 User docs (`docs/user/`): getting started, deck tutorial, phone shopping — docs/user/ (getting started, deck tutorial, phone shopping, remodels/options/drawings/finishes); needs your review
- [~] P13-08 Performance pass against NFR-1 on the reference hardware; fix regressions — NOT DONE: needs the reference hardware
- [~] P13-09 Accessibility pass (keyboard-only flows, contrast, mobile touch targets) — automated checks only: every control in the main panels has a name, the page has a title and language, Tab moves through the app; the phone app has 44 px targets. No screen-reader or contrast audit

- [x] EX-01 `examples/stress-test.hcad`: a large project that exercises most features, for trying the app. Building it found and fixed a wall bug (two pieces of one drywall or sheathing sheet cut by an opening shared a role key)

- [x] EX-02 Site-hosted assemblies stand on the terrain (trees, footings, stairs, slabs, patios, lawns, pools, paths, masonry walls); left-drag pans in Select mode

- [x] EX-03 Bulk materials are drawn: concrete, gravel, soil, mulch, lawn and pool shell show as slabs of `display` catalog items (never counted in the material list); slabs, patios, lawns and paths are laid along the ground's slope (plane fit); Ground paint (a yard zone kind) paints a driveway onto the grade with a colour; finish colours are honoured when drawing
- [x] EX-04 Help menu: Help and Guides (F1) with searchable topics for every tool, "Try it" buttons that start the tool, keyboard shortcuts, troubleshooting; Example Projects (8 focused examples + the stress test) that open as new projects; examples are built by `src/tools/example-projects.ts` with the app's own tools and written to `public/examples/`

- [x] REL-01 Automatic releases: every merge to main that changes the app is the next patch version (first: 0.0.1); `[minor]` / `[major]` / `[skip release]` in the PR title; Windows and Linux installers (macOS on request); version stamped at build time. First run untested

- [x] P14-01 Group assemblies (and parts) from the Project tab: select rows with Shift/Ctrl, Group / Ungroup buttons (also Ctrl+G); a grouped assembly is listed under its group and selects as one; `Assembly.groupId`
- [x] P14-02 Ground is cut out under floors below grade (basements): the terrain and contours stop at the excavation (floor outline + 450 mm); Problems reports the dig in cubic yards. The stress-test house now has a basement
- [x] P14-03 Flat pool and retaining wall round a cut bank: Problems warns (POOL_BANK_ABOVE_COPING) when the ground within 4 ft of the coping is more than 6 in above it; the pool's Properties has "Add a retaining wall where it cuts into the bank" (`app/pool-retaining.ts`), one wall per rising side, foot at the pool's level (`followGround: false` on the retaining wall), as high as the bank. Stairs are now drawn top-first (click the top step, then the way down); Help colours and the Open Example Project menu entry fixed; Ctrl shortcuts handled on both the native-menu and key paths with a dedupe
- [x] Recovery dialog reworked: says where each copy came from and how long ago, two-step Discard and Discard all, and File → Recover Unsaved Work reopens it after Not now
- [x] P14-04 Shingle roof system: ice and water shield up the eaves, ridge vent / box vents with a ventilation check, roofing and cap nails, roof cement, step flashing and pipe boots (new catalog items: box vent, pipe boot, cement, cap nails)
- [x] P14-05 Plumbing catalog: 8 fixtures, PEX (1/2 red/blue, 3/4, 1), copper, ABS DWV 1-1/2 to 4 in, DWV and PEX fittings, traps, closet flange, wax ring, stops, supply lines, valves, AAV, cleanout, cement, hangers, clamps, insulation, expansion tank
- [x] P14-06 `fixture` assembly with connection points (hot, cold, drain, vent) and its hardware counted; fixture tools under Plumbing (click the back, then the way it faces)
- [x] P14-07 `pipeRun` assembly: ABS/PEX by stock length, elbows and tees, hangers, clamps, cement, insulation; slope, uphill, size and vent checks
- [x] P14-08 Pipe tools (cold, hot, drain, vent) with auto-route (`routePipe`): see-through proposed route, click a connection or pipe to join, click anywhere to add a waypoint and carry on, Enter to finish, Escape to step back, one undo step per pipe
- [x] P14-09 Plumbing checks in Problems: drain fall, uphill, size by fixture units, vent size, and fixtures with no supply, drain or vent joined
- [x] P14-10 Help (Plumbing: fixtures, pipes), the "Bathroom and kitchen plumbing" example and the stress test updated
- [x] P15-01..06 Electrical, HVAC, gas and low voltage: ~140 catalog items; every kind of device and piece of equipment is a `fixture` with typed connections (power, supply, return, exhaust, gas, low voltage), loads, airflow and BTU; `cableRun`, `ductRun` and gas `pipeRun`; one run tool (`tools/run-tool.ts`) with auto-route for cable, duct and pipe; checks (cable vs breaker, voltage drop, duct size, gas capacity, circuit load, GFCI in wet places, smoke alarm, return air, thermostat); Help topics; "Electrical, heating and cooling, gas and data" example; stress test updated
- [x] P16-01..04 Furniture, appliances and items of your own: new categories `furniture` and `appliance` with ~110 generic pieces at real sizes (beds, dressers, sofas, tables, TVs, refrigerators, washers, cabinets…); Place part takes a second click for the way a piece faces; `catalog.addItem` / `catalog.removeItem` with Catalog → New item and Make my own version (saved in the project); Help topic; "Furnished rooms" example; stress test updated
- [ ] Later: pipes avoiding framing, supply sizing, trap-arm and vent distance checks, wet venting

- [x] REV-01 Review pass: opening a project or example frames it (the camera stayed at the empty home view, 67 m away); minimum zoom distance 300 mm (was 20 mm); decks are freestanding unless a wall is beside them (they were always ledger-attached); plant parts of trees are no longer drawn as 3 × 3 × 4 m boxes; example and sample houses were drawn at the wrong height (the harness ignored the level's working plane): upper floors are now upstairs; stairs reach the deck (foot/top mix-up); railing is open where the stairs arrive; flat ground is drawn faintly when parts go below it; the plan view no longer has a ground sheet over it; Parts counts include generated parts
- Known and not done: the stair tool takes the foot as the first click (its run is set by the rise), a preview of where it ends would help; interior paint colours are not drawn on walls; the plan view draws only the parts the cut plane crosses

## UI polish
- [x] UI-01 Polish pass 1: tools grouped into Parts / Modify / Outdoor / Building / Cut menus, consistent control height and spacing, collapsible Project-tab sections, wider left panel, Material/Cut List bars (PR #40)
- [x] UI-02 Search palette (Ctrl+K, Edit → Search…): commands, tools (including "Draw deck" etc.), assemblies and named parts in the project, and catalog items (choosing one makes it the part to place). Ranking in `shell/search-model.ts`. Not yet: searching inside a panel's own lists beyond Catalog and Material List, recent searches, fuzzy matching
- [x] UI-03 Polish pass 2: Cut List export button sits in the scope bar, New project dialog options are cards, panels and dialogs reviewed from screenshots (Position fields were already side by side). Still open: project-tree indent, colour swatch heights in Phases, labels on the Views selects

## Open questions (product owner)
Record questions here with the default you chose, so work never blocks.

| # | Question | Default chosen | Status |
|---|---|---|---|
| Q1 | Should retailer price/stock lookup (Home Depot/Lowe's) be pursued after v1? Their public APIs are limited | Manual prices + CSV import | open |
| Q2 | Is metric catalog support needed for v1, or US-only? | US imperial seed only; metric display works | open |
| Q3 | Optional cloud backup of `.hcad` files to Supabase Storage? | No (local files only, ADR-0002) | open |
| Q4 | Mobile: also show a read-only GLB 3D preview of the scope? | Deferred (FR-MO7, C) | open |
| Q5 | Which code edition and frost depth to default to (IRC 2021, local frost depth)? | IRC 2021, 36" frost depth, user-editable in project settings | open |
