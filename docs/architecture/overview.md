# Architecture overview

## 1. System context

```
┌──────────────────────────── User's computer ─────────────────────────────┐
│                                                                          │
│  ┌───────────────────── HomeCAD Desktop (Tauri 2) ─────────────────────┐ │
│  │  WebView (React UI + three.js viewport)                              │ │
│  │     │  commands            ▲ derived state                           │ │
│  │     ▼                      │                                         │ │
│  │  Document Store (core) ── Regeneration Scheduler                     │ │
│  │     │                         │ (Comlink)                            │ │
│  │     │                         ▼                                      │ │
│  │     │                 Geometry Worker pool                           │ │
│  │     │                 (assemblies + geometry + manifold WASM)        │ │
│  │     ▼                                                                │ │
│  │  Platform adapter ── Tauri fs/dialog plugins ── Rust core (thin)     │ │
│  └───────────────────────────┬─────────────────────────────────────────┘ │
│                              │                                           │
│              ~/Documents/HomeCAD/*.hcad (zip)                            │
└──────────────────────────────┼───────────────────────────────────────────┘
                               │ HTTPS (supabase-js) — material lists only
                               ▼
                  ┌──────────── Supabase ────────────┐
                  │ Auth (email OTP)                 │
                  │ Postgres + RLS:                  │
                  │  material_lists, items, members  │
                  │ Realtime (optional)              │
                  └──────────────▲───────────────────┘
                                 │ HTTPS
                  ┌──────────────┴───────────────────┐
                  │ Mobile PWA (React)                │
                  │ hosted as a Render static site    │
                  │ offline cache: IndexedDB + SW     │
                  └───────────────────────────────────┘
```

## 2. Key architectural ideas

1. **Document vs. derived state.** The `ProjectDocument` holds only *authored* data: assembly parameters,
   user overrides, explicit parts, site data, annotations, and settings. Generated parts, meshes, BOMs, and
   drawings are **derived** and recomputed (and cached) from it. That keeps files small and edits consistent.
2. **Parts are the atom.** Everything physical becomes a `Part` that references a catalog item. Material lists,
   cut lists, and 3D rendering all read the same resolved part set, so what you see is what you buy.
3. **Assemblies are pure generators.** `(params, context, catalog) → GeneratedPart[]` with stable role keys.
   User overrides are keyed by role, so they survive regeneration (ADR-0004).
4. **Commands, not mutations.** Every change is a `Command` that produces Immer patches. Undo/redo, autosave
   dirty tracking, and regeneration invalidation all hang off the patch stream.
5. **Heavy work off the main thread.** Generators, CSG, cut optimization, and drawing projection run in a
   worker pool. The UI thread only renders and handles input.
6. **Platform adapter.** The UI never calls Tauri directly. `PlatformAdapter` (file open/save, dialogs, paths,
   menus) has a Tauri implementation and a browser implementation (File System Access API or IndexedDB). The
   browser one exists so we can develop and run e2e tests in plain Chromium.
7. **Local-first, cloud for lists only.** Supabase stores published material-list snapshots and purchase
   state. The mobile app is a thin client over that data (ADR-0002, ADR-0005).

## 3. Monorepo layout (to be created in Phase 0)

```
homecad/
├─ apps/
│  ├─ desktop/                 Tauri 2 app
│  │  ├─ src/                  React app (entry, routes, panels, tools, viewport)
│  │  │  ├─ app/               shell, layout, menus, keyboard map
│  │  │  ├─ viewport/          R3F scene, cameras, picking, gizmos, render layers
│  │  │  ├─ plan2d/            2D plan/drafting canvas (SVG + canvas hybrid)
│  │  │  ├─ tools/             interactive tools (state machines): place-part, draw-wall, draw-deck...
│  │  │  ├─ panels/            project tree, properties, catalog browser, material list, phases
│  │  │  ├─ platform/          PlatformAdapter: tauri.ts, browser.ts
│  │  │  └─ workers/           worker entrypoints (geometry, bom, drawings)
│  │  ├─ src-tauri/            Rust: main.rs, capabilities, plugins (fs, dialog, deep-link optional)
│  │  └─ e2e/                  Playwright specs (run against the web build)
│  └─ mobile/                  React PWA (Vite + vite-plugin-pwa)
│     └─ src/                  auth, lists, list detail, offline queue
├─ packages/
│  ├─ units/                   parse/format ft-in-fractions & metric; Length helpers
│  ├─ core/                    entity types (zod), DocumentStore, CommandBus, selection, ids, events
│  ├─ catalog/                 catalog types, loader, resolver, seed import, user catalogs
│  ├─ geometry/                profiles, extrusions, sheet solids, CSG ops (manifold), 2D polygon ops, mesh data
│  ├─ assemblies/              generator framework + generators (wall, floor, roof, deck, stair, railing,
│  │                           patio, masonry, retaining, fence, pool, foundation, yard-zone)
│  ├─ site/                    boundary (metes & bounds), TIN terrain, contours, grading, cut/fill
│  ├─ bom/                     resolve parts → purchase lines, cut optimizer (1D), nesting (2D), costing
│  ├─ drawings/                plan cuts, elevation projection, sections, dimensions, SVG/PDF writer
│  ├─ file-format/             .hcad zip read/write, manifest, migrations, validation
│  ├─ sync/                    Supabase client wrapper, publish/merge material lists, types generated from DB
│  ├─ ui/                      shared React components, design tokens, icons
│  └─ tsconfig/ eslint-config/ shared config
├─ catalog/seed/               JSON seed catalog (US imperial)
├─ schemas/                    JSON Schemas (project v1, catalog v1)
├─ supabase/                   migrations, seed, config
├─ examples/                   example projects (also used as golden fixtures)
└─ docs/
```

### Dependency rules (enforced by eslint `import/no-restricted-paths` or dependency-cruiser)

```
units ← core ← catalog ← geometry ← assemblies ← bom
                    ↖        ↖ site ↗        ↖ drawings
file-format → core, catalog      sync → bom (types only), core (types only)
ui → (none of the domain packages except types)
apps/desktop → everything      apps/mobile → sync, ui, units
```

Domain packages never import `react`, `three`, `@tauri-apps/*`, or DOM globals. `geometry` may depend on
`manifold-3d` (WASM, which works in Node and workers). three.js `BufferGeometry` objects are built **only** in
`apps/desktop/src/viewport` from the plain `MeshData` (typed arrays) that `geometry` emits.

## 4. Runtime flow of an edit

1. The user drags a wall endpoint, so the tool emits `UpdateAssemblyParams{ id, patch }` through the command bus.
2. `CommandBus` applies it to the `DocumentStore` with Immer and records forward and inverse patches on the undo stack.
3. `ChangeTracker` maps the patches to dirty entity IDs, then walks the `DependencyGraph` for everything that depends on
   them (joined walls, hosted openings, attached decks, anything on a changed level or site), in regeneration order.
   Hosts, relations, ownership and generator-declared dependencies are edges; mutual links such as joined walls are
   "soft" and never reported as cycles. The `RegenerationScheduler` marks those assemblies dirty.
4. The scheduler debounces (16 ms while dragging; previews use a "fast" generator mode) and posts jobs to the worker pool.
5. The worker runs the generator, applies overrides, builds `MeshData` for new or changed geometry keys (cached by hash),
   and returns `{ parts, meshes, diagnostics }`.
6. The `DerivedStore` updates. The viewport diffs instanced batches. The BOM panel recomputes lazily (also in a worker).

## 5. Derived stores and caches

| Store | Key | Invalidated by |
|---|---|---|
| Resolved parts | assemblyId | assembly params/overrides, dependencies, catalog items it uses |
| Mesh cache | geometryHash (catalog profile + dims + ops) | never (content-addressed); LRU-evicted |
| BOM | scope id | any resolved-part change in scope, catalog price change |
| Drawings | view id | parts in the view volume, annotations |

The mesh cache is content-addressed. 2,000 identical studs share one mesh and render as one instanced batch.

## 6. Processes and threads

- **Main (UI) thread:** React, R3F render loop, tool state machines, command bus.
- **Geometry workers (N = max(2, cores − 2)):** generators, CSG, meshing. Each loads manifold WASM once.
- **BOM worker:** aggregation and optimization (it can run long, and must be cancellable).
- **Drawings worker:** slicing and projection, SVG/PDF generation.
- **Rust (Tauri) process:** file I/O, native dialogs, menu, window state. Keep it thin. No domain logic in Rust.

## 7. Error handling and diagnostics

Generators never throw on bad user input. They return `diagnostics: Diagnostic[]`
(`{severity, code, message, entityId, roleKey?}`), for example "joist span 14'2" exceeds table max 13'1" for 2x8 @16".
The UI surfaces these in a Problems panel and as badges on entities. Unexpected exceptions are caught at the
worker boundary, logged, and turned into an `error` diagnostic on the assembly. The last good parts are kept.
