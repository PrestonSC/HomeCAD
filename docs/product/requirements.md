# Product requirements

## 1. Vision

HomeCAD lets a homeowner build a **digital twin of their property**, down to the individual board and screw,
and use it to plan, visualize, estimate, and shop for upgrades and remodels before anything is built.

Unlike architectural BIM tools (expensive, built for professionals) or simple floor planners (no
construction detail), HomeCAD is **construction-literal**. A wall is not a gray box. It is a set of studs,
plates, headers, sheathing, drywall, and fasteners that you can count, cut, and buy.

## 2. Personas

| Persona | Description | Primary needs |
|---|---|---|
| **DIY homeowner (primary)** | Comfortable with tools, builds decks, sheds, and finishes basements. Not a trained drafter. | Accurate material lists, cut lists, "will it fit," seeing the result before building |
| **Remodel planner** | Planning a larger renovation and working with contractors | Existing vs. new, design options, elevations to share, cost ranges |
| **Shopper (mobile)** | The same person, or a partner, at the store | A fast checklist grouped by department, quantities, and what is already bought |

## 3. Core use cases

- **UC-1 Model the property:** enter the lot from a plat or survey (bearings and distances) or import a GIS parcel.
  Add terrain from survey points or a rough slope. Place the existing house footprint, trees, fences, and driveway.
- **UC-2 Model the existing house:** levels, exterior and interior walls, openings, roof, and finishes, at
  coarse detail (massing) or full detail (framing).
- **UC-3 Design a deck:** draw the outline. Choose ledger or freestanding, joist size and spacing, decking, railings, and
  stairs. Get footings, posts, beams, joists, hangers, screws, and boards with exact counts and cut lengths.
- **UC-4 Finish a basement:** frame walls, add drywall, paint, flooring, trim, and doors. Get sheet counts, a paint
  gallon estimate, and flooring boxes.
- **UC-5 Build a patio or pool:** paver patio with base layers, or concrete slab with rebar. A pool with shell, excavation
  volume, coping, and a surrounding deck.
- **UC-6 Masonry:** a brick or block wall or a retaining wall, laid course by course with bond pattern, mortar, rebar, and grout.
- **UC-7 Compare options:** "Deck A: composite 16×12" vs. "Deck B: cedar 20×14," with side-by-side cost and material lists.
- **UC-8 Produce drawings:** a dimensioned plan, elevations, and a section for a permit application or a contractor.
- **UC-9 Go shopping:** publish the material list, open it on the phone, check items off, and share it with a partner.
- **UC-10 Hand-place anything:** place a single board, sheet, brick, or screw from the catalog, then cut, miter, notch, or drill it.

## 4. Functional requirements

Priority: **M** = must have for v1.0, **S** = should have, **C** = could have (later).

### 4.1 Project and files
| ID | Requirement | Pri |
|---|---|---|
| FR-F1 | Create, open, save, and save-as projects as a single `.hcad` file on the local file system | M |
| FR-F2 | Autosave to a sidecar recovery file every N seconds (default 60) and recover after a crash | M |
| FR-F3 | Unlimited undo/redo within a session. The undo history is not persisted | M |
| FR-F4 | Forward-migrate older file versions on open. Refuse newer major versions with a clear message | M |
| FR-F5 | Recent files list and thumbnails | S |
| FR-F6 | Export glTF/GLB, STL (per part or selection), DXF (2D views), CSV (material list), PDF (sheets) | S |
| FR-F7 | Import DXF/SVG/PDF/image underlays with scale calibration | S |
| FR-F8 | Import IFC for existing buildings | C |

### 4.2 Site and property
| ID | Requirement | Pri |
|---|---|---|
| FR-S1 | Define the property boundary by drawing, by metes and bounds (bearing + distance), or by importing GeoJSON | M |
| FR-S2 | Setback lines and easements as offset/annotation regions, with violation warnings | S |
| FR-S3 | Terrain as a TIN from survey points, from contour lines, or as a flat or sloped plane | M |
| FR-S4 | Grading regions (flat pads, slopes) with cut/fill volume reporting | S |
| FR-S5 | Yard zones (lawn, beds, mulch, gravel) as areas with material quantities (sod, seed, soil, mulch, edging) | M |
| FR-S6 | Trees and plants from a library (simple parametric shapes, with canopy and trunk) | S |
| FR-S7 | North direction and geographic location for sun studies | S |
| FR-S8 | Driveways, walkways, and paths as hardscape assemblies | M |

### 4.3 Structures and assemblies
| ID | Requirement | Pri |
|---|---|---|
| FR-A1 | Structures contain levels (elevation and height). Assemblies belong to a level | M |
| FR-A2 | Wall assembly: stud framing (spacing, plates, corners, intersections), openings with headers/kings/jacks/cripples, layered sheathing and finishes | M |
| FR-A3 | Floor assembly: joists, rim, blocking, subfloor. Slab-on-grade alternative | M |
| FR-A4 | Roof assembly: gable/hip/shed with rafters or trusses, sheathing, underlayment, roofing, fascia, drip edge | M |
| FR-A5 | Openings: doors and windows from the catalog, hosted on walls | M |
| FR-A6 | Stairs: stringers, treads, risers, code checks (rise/run) | M |
| FR-A7 | Deck assembly: footings, posts, beams, joists, ledger, hangers, decking (with gap and pattern), fascia | M |
| FR-A8 | Railing assembly: posts, rails, balusters or infill, code height check | M |
| FR-A9 | Patio assembly: pavers (with pattern) or concrete slab, base layers, edge restraint, rebar or mesh | M |
| FR-A10 | Masonry wall assembly: brick/CMU/stone, bond patterns, mortar joints, rebar, grout, caps | M |
| FR-A11 | Retaining wall assembly: segmental blocks, setback per course, drainage aggregate, geogrid | S |
| FR-A12 | Pool assembly: shape, depth profile, construction type, excavation, coping, tile, plaster, equipment pad | S |
| FR-A13 | Fence assembly: posts (set in concrete), rails, pickets/panels, gates | M |
| FR-A14 | Foundation assemblies: footings, stem walls, piers | S |
| FR-A15 | Ceilings, soffits, built-ins, cabinets (catalog fixtures) | S |
| FR-A16 | Plumbing and electrical runs as linear parts with fittings | C |
| FR-A17 | Every assembly regenerates when its parameters change, and preserves user overrides on individual parts | M |
| FR-A18 | "Explode" an assembly into free parts, and "suppress"/"replace"/"move" individual generated parts | M |

### 4.4 Parts (manual modeling)
| ID | Requirement | Pri |
|---|---|---|
| FR-P1 | Place any catalog item as a part: linear stock (boards, trim, pipe, rebar), sheet goods, unit items (brick, block, paver, fixture), fasteners | M |
| FR-P2 | Edit cut length, rip width, and sheet outline. Add operations: miter, bevel, notch, dado, hole, cope | M |
| FR-P3 | Snap to faces, edges, endpoints, midpoints, grid, and layout marks. Precise numeric entry in feet-inches-fractions or metric | M |
| FR-P4 | Copy, array (linear/polar/along a path), mirror, align, distribute | M |
| FR-P5 | Group parts, and save groups as reusable user components | S |
| FR-P6 | Fasteners: explicit placement, or implicit (counted by joint rules) with an optional instanced display | M |

### 4.5 Finishes and appearance
| ID | Requirement | Pri |
|---|---|---|
| FR-M1 | Apply finishes to faces or assembly layers: paint (color, sheen, coats), stain, tile, flooring, siding, roofing | M |
| FR-M2 | Finish quantities derived from area (gallons, boxes, squares, pieces) with waste factors | M |
| FR-M3 | Realistic material appearance (PBR textures) in the 3D view | S |
| FR-M4 | Tile/flooring layout with a pattern, starting offset, and cut-piece visualization | C |

### 4.6 Views and drawings
| ID | Requirement | Pri |
|---|---|---|
| FR-V1 | 3D perspective/orthographic viewport with orbit/pan/zoom, section box, and per-level visibility | M |
| FR-V2 | 2D plan view per level (cut plane), with drafting tools | M |
| FR-V3 | Auto-generated elevations (N/S/E/W per structure, plus custom) and sections | M |
| FR-V4 | Dimensions (linear, aligned, angular, radial), text, leaders, tags | M |
| FR-V5 | Sheets: title block, scaled viewports, and export to PDF | S |
| FR-V6 | Visual styles: shaded, realistic, wireframe, hidden-line, x-ray; color by phase/material/assembly | M |
| FR-V7 | Saved views (camera, visibility, style) | M |
| FR-V8 | Sun/shadow study by date and time | C |
| FR-V9 | Exploded/assembly-sequence view of an assembly | C |

### 4.7 Remodel workflow
| ID | Requirement | Pri |
|---|---|---|
| FR-R1 | Phases: Existing, Demolition, and one or more New phases. Each entity records the phase it was created in and the phase it was demolished in | M |
| FR-R2 | Phase filters on views: show existing, show demo, show new, show complete | M |
| FR-R3 | Design option sets with mutually exclusive options. Switch the active option. Compare | S |
| FR-R4 | Material lists scoped to phase, option, selection, assembly, or level | M |

### 4.8 Material lists, cut lists, cost
| ID | Requirement | Pri |
|---|---|---|
| FR-B1 | Aggregate parts into purchase lines: stock length or sheet size, quantity in purchase units | M |
| FR-B2 | 1D cut optimization (boards from stock lengths, with kerf) and 2D sheet nesting (guillotine, with grain direction) | M |
| FR-B3 | Waste factors per category, overridable per line | M |
| FR-B4 | Costs from catalog prices (user-editable) with a total and per-category subtotals | M |
| FR-B5 | Printable cut list and cut diagrams | M |
| FR-B6 | Export CSV and PDF | M |
| FR-B7 | Publish a list to the cloud for mobile. Re-publishing merges and keeps the purchased state | M |

### 4.9 Mobile
| ID | Requirement | Pri |
|---|---|---|
| FR-MO1 | Sign in. See my published lists | M |
| FR-MO2 | View a list grouped by category or store department. Check items off, with partial quantities | M |
| FR-MO3 | Works offline at the store. Syncs when back online | M |
| FR-MO4 | Share a list with another user (editor or viewer) | S |
| FR-MO5 | Add ad-hoc items and notes on the phone | S |
| FR-MO6 | View the cut list (read-only) | C |
| FR-MO7 | View a simplified 3D preview (GLB) of the project scope | C |

## 5. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-1 | **Performance:** a 3,000 sq ft house fully framed (~40k parts, ~150k implicit fasteners) orbits at ≥ 30 fps on a 2022 integrated GPU (Apple M1 / Intel Iris Xe). Regenerating one wall takes under 50 ms. Opening that project takes under 5 s |
| NFR-2 | **Precision:** lengths are exact to 0.01 mm internally and displayed to the nearest 1/16" (configurable to 1/32" or 1/64") or 1 mm |
| NFR-3 | **Reliability:** no data loss on crash (autosave). Atomic file writes (write temp, fsync, rename). A `.bak` of the previous save is kept |
| NFR-4 | **Privacy:** design files stay local. Cloud holds only material lists the user publishes |
| NFR-5 | **Platforms:** desktop on macOS 13+, Windows 10+, Ubuntu 22.04+. Mobile PWA on iOS Safari 17+ and Android Chrome |
| NFR-6 | **Offline:** the desktop app works fully offline. Cloud features degrade gracefully |
| NFR-7 | **Accessibility:** keyboard-accessible UI, WCAG AA contrast, and a large-touch-target mobile UI |
| NFR-8 | **Units:** imperial (US) and metric display. US imperial lumber/sheet catalog by default, with a metric catalog possible |
| NFR-9 | **Extensibility:** catalog and assembly types are data- and plugin-driven, so a new assembly type touches no core code beyond registration |
| NFR-10 | **Determinism:** generator output is reproducible (needed for overrides, diffing, tests) |

## 6. Non-goals (v1)

- Structural engineering calculations beyond span-table lookups and basic code checks. Show warnings, never certify.
- MEP design (HVAC sizing, electrical load calculations).
- Real-time multi-user collaborative editing of designs.
- Photorealistic offline rendering (ray tracing).
- Native iOS/Android apps (a PWA is enough).
- Contractor bidding or marketplace features.
- Live retailer price/stock APIs (prices are user-maintained in v1; see the open questions).

## 7. Success metrics

- A user can model a 12×16 deck from scratch and get a complete material list in under 20 minutes.
- Material-list counts for the reference projects in `examples/` match a hand takeoff within ±2% (by cost).
- Zero data-loss reports. Files from every released version open in the latest version.
