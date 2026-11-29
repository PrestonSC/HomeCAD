# HomeCAD

An all-inclusive, desktop-first CAD tool for homeowners and DIY builders. Model your **entire property**,
from the lot lines, terrain, and yard down to every stud, sheet of plywood, brick, block, and screw, so you
can design upgrades and remodels and get an exact shopping list **before** you start building.

> **Status:** Design and planning phase. There is no application code yet. The implementation plan in
> [`docs/plan/implementation-plan.md`](docs/plan/implementation-plan.md) is written so an engineer or
> coding agent can pick it up and start building. Begin with [`AGENTS.md`](AGENTS.md).

## What it does

- **Model the property:** boundary from survey bearings or GIS, terrain from survey points, setbacks, trees, yard zones.
- **Model structures:** house, garage, shed, with levels, walls, floors, roofs, openings, and stairs.
- **Model outdoor projects:** decks, patios, pools, retaining walls, fences, walkways, planting beds.
- **Build at the real-part level:** parametric assemblies (for example "8 ft 2x4 wall @ 16 in O.C. with a 36 in door")
  generate every physical part. Any part can be overridden, or you can place parts by hand.
- **Finishes:** drywall, paint, flooring, tile, siding, trim, roofing.
- **Drawings:** plans, elevations, sections, and dimensioned PDF sheets.
- **Remodel workflow:** existing, demolition, and new phases, plus side-by-side design options.
- **Material lists and cut lists:** optimized stock lengths and sheet nesting, waste factors, costs.
- **Mobile shopping:** publish a material list to the cloud and check items off on your phone at the store.

## Architecture at a glance

| Piece | Tech | Where data lives |
|---|---|---|
| Desktop app (full CAD) | Tauri 2 + React + TypeScript + three.js + manifold-3d (WASM) | `.hcad` files on the local disk |
| Mobile shopping app | React PWA (Vite) | Supabase (published material lists only) |
| Cloud | Supabase (Auth + Postgres + RLS) | Material lists, purchase state, sharing |
| Hosting | Render static site for the PWA | — |

Design files **never** leave the machine unless you copy them. Only published material lists are synced.

## Repository map

```
AGENTS.md                 Start here if you are implementing (human or AI)
docs/
  product/requirements.md Vision, personas, use cases, functional and non-functional requirements
  architecture/           System overview, tech stack
  adr/                    Architecture decision records
  design/                 Detailed design for each subsystem
  engineering/            Conventions, testing strategy
  plan/                   Implementation plan (phased, task IDs) and STATUS tracker
schemas/                  JSON Schemas: project file (v1), material catalog
examples/                 Example project document conforming to the schema
catalog/seed/             Seed material catalog (US imperial stock items)
supabase/                 Database migrations for material-list sync
render.yaml               Render blueprint for the mobile PWA
```
