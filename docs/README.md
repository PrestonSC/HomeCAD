# HomeCAD documentation index

| Doc | Purpose |
|---|---|
| [product/requirements.md](product/requirements.md) | Vision, personas, use cases, FR/NFR requirements, non-goals |
| [architecture/overview.md](architecture/overview.md) | System context, monorepo layout, runtime processes, data flow |
| [architecture/tech-stack.md](architecture/tech-stack.md) | Libraries and versions, with the reasons for each |
| [adr/](adr/) | Architecture Decision Records |
| [design/domain-model.md](design/domain-model.md) | Core entities: Project, Site, Structure, Level, Assembly, Part, Phase, Option |
| [design/file-format.md](design/file-format.md) | `.hcad` container, versioning, migrations, autosave |
| [design/geometry-and-rendering.md](design/geometry-and-rendering.md) | Part geometry, CSG ops, instancing, LOD, viewport |
| [design/parametric-assemblies.md](design/parametric-assemblies.md) | Generator framework and every assembly type's parameters |
| [design/site-and-landscape.md](design/site-and-landscape.md) | Boundaries, terrain, grading, yard, hardscape, pools |
| [design/materials-catalog.md](design/materials-catalog.md) | Catalog item kinds, variants, packaging, pricing, user catalogs |
| [design/material-lists-and-cutlists.md](design/material-lists-and-cutlists.md) | BOM aggregation, cut optimization, waste, costing, scopes |
| [design/drawings-and-elevations.md](design/drawings-and-elevations.md) | Plans, elevations, sections, dimensions, sheets, PDF |
| [design/remodel-phasing-and-options.md](design/remodel-phasing-and-options.md) | Existing/demo/new phases, design options |
| [design/ui-ux.md](design/ui-ux.md) | Desktop layout, tools, snapping, input, shortcuts |
| [design/platform.md](design/platform.md) | `PlatformAdapter`: files, dialogs, recents, crash-safe saves, scopes, self-test |
| [design/cloud-sync-and-mobile.md](design/cloud-sync-and-mobile.md) | Supabase schema, publish/merge, auth, the mobile PWA, Render |
| [engineering/conventions.md](engineering/conventions.md) | Code style, package rules, commits, error handling |
| [engineering/testing-strategy.md](engineering/testing-strategy.md) | Unit, golden, property, e2e, and performance tests |
| [plan/implementation-plan.md](plan/implementation-plan.md) | Phased plan with tasks and acceptance criteria |
| [plan/STATUS.md](plan/STATUS.md) | Live progress tracker and open questions |
