# Desktop UI/UX

## 1. Layout
```
┌───────────────────────────────────────────────────────────────────────────────┐
│ Menu / Title bar  ·  Phase: [New 1 ▾]  Option: [Deck: Composite ▾]  ☁ Publish  │
├──────────┬──────────────────────────────────────────────────────┬─────────────┤
│ Left     │                                                      │ Right       │
│ sidebar  │        Viewport (3D) │ Plan (2D) │ split views       │ Properties  │
│ tabs:    │        tabs per open view, drag to split             │ (contextual │
│ ▸ Project│                                                      │  form from  │
│   tree   │                                                      │  zod meta)  │
│ ▸ Catalog│                                                      │ ─────────── │
│ ▸ Layers │                                                      │ Diagnostics │
│ ▸ Views  │                                                      │ for select. │
├──────────┴──────────────────────────────────────────────────────┴─────────────┤
│ Tool palette (contextual) · Command line / numeric entry · Snap toggles · Units│
├───────────────────────────────────────────────────────────────────────────────┤
│ Bottom drawer (collapsible): Material List · Cut List · Problems · History     │
└───────────────────────────────────────────────────────────────────────────────┘
```

## 2. Tools (each one a state machine in `apps/desktop/src/tools/`)
| Group | Tools |
|---|---|
| Select | Select (click/box/lasso), Drill-in (Tab), Select Similar (same catalog item / type) |
| Edit | Move, Rotate, Copy, Array, Mirror, Align, Delete, Explode, Suppress Part, Replace Material, Demolish |
| Draw (2D) | Line, Polyline, Arc, Rectangle, Polygon, Circle, Offset, Trim/Extend: used by assembly tools for outlines/paths |
| Site | Boundary, Metes & Bounds editor, Spot Elevation, Contour, Grading Pad, Yard Zone, Tree, Path |
| Build | Wall, Opening (Door/Window), Floor, Slab, Roof, Stair, Foundation, Ceiling |
| Outdoor | Deck, Railing, Patio, Fence, Masonry Wall, Retaining Wall, Pool |
| Parts | Place Part (catalog), Cut/Miter/Bevel/Notch/Hole, Trim to Face, Layout on Center |
| Finish | Paint, Flooring, Tile, Trim Run, Siding (as wall layer), Apply Finish to Face |
| Annotate | Dimension (linear/aligned/angular/radial), Auto-dimension, Text, Leader, Tag, Section, Elevation marker |
| Measure | Distance, Area, Volume, Angle |

**The tool contract:** `onEnter`, `onPointer(ev, snap)`, `onKey`, `onNumericEntry(value)`, `preview(): PreviewGeometry`, `commit(): Command[]`, `onExit`.
Tools never mutate the document. They emit commands on commit and render previews through a transient preview layer.

## 3. Input and precision
- **Numeric entry:** while a tool is active, typing goes to the command line. It accepts `12'6"`, `12' 6-1/2"`, `150.5"`, `3.2m`, `450mm`,
  arithmetic (`8' - 3/4"`), and relative coordinates (`@3',4'`). Parsing lives in `packages/units`.
- **Snapping:** toggles for endpoint, midpoint, center, face, edge, grid, perpendicular, parallel, extension, and layout marks.
  Hold Shift to lock the axis, Ctrl/Cmd to disable snapping temporarily.
- **Working plane:** defaults to the active level floor. Click a face to set the working plane to it (handy for placing parts on a deck surface).

## 4. Navigation
- Orbit: middle-drag or Alt+left. Pan: Shift+middle. Zoom: wheel, toward the cursor. A view cube with standard views. "Zoom to selection" (F). Walk mode (C).
- 2D plan: pan and zoom only. Same tools, constrained to the working plane.

## 5. Keyboard shortcuts (defaults; remappable)
`V` select · `M` move · `R` rotate · `C` copy · `W` wall · `D` door · `N` window · `K` deck · `P` place part · `T` text ·
`Shift+D` dimension · `Del` delete · `Tab` drill in/out · `Esc` cancel · `Ctrl/Cmd+Z / Shift+Z` undo/redo · `Ctrl/Cmd+S` save ·
`1–6` standard views · `F` frame selection · `H` hide · `Alt+H` unhide all · `X` section box · `L` toggle layers panel.

## 6. Properties panel
Generated from the assembly's zod param schema plus UI metadata (`.describe()` + `meta({ ui: { widget: 'length' | 'catalogPicker' | 'angle' | ... } })`).
Length fields use the units input. Catalog pickers filter by `category` and `kind`. When a generated part is selected, the panel shows
its role key, its catalog item, its dims (read-only unless overridden), and the override controls: Suppress, Replace, Move, Edit Dims, Reset Override.

## 7. Onboarding and templates
- New Project wizard: units, address (optional, for location), "Start from: Blank / Lot only / Simple house template."
- Templates: `examples/` projects double as templates (deck on a simple house, shed, basement finish).
- An interactive tutorial (C): "Build your first deck" guided steps.

## 8. Mobile web UI
See `cloud-sync-and-mobile.md` §6.
