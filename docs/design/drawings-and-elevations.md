# Drawings: plans, elevations, sections (`packages/drawings`)

All drawing generation is **vector**, runs in the drawings worker, and outputs a neutral `Drawing2D` model:
```ts
interface Drawing2D { bounds: Box2; layers: { id: string; items: DrawItem[] }[] }
type DrawItem =
  | { t: 'poly'; pts: Vec2[]; closed: boolean; stroke?: StrokeStyle; fill?: FillStyle; hatch?: string; zOrder: number; ref?: string }
  | { t: 'text'; at: Vec2; text: string; size: Mm; rotation: Radians; anchor: 'start' | 'middle' | 'end' }
  | { t: 'dim'; /* resolved dimension geometry */ a: Vec2; b: Vec2; offset: Mm; text: string };
```
Renderers: SVG (on-screen 2D views, PDF via pdf-lib path ops, DXF writer).

## 1. Plan views (cut plane)
- For each resolved part in the view volume (level elevation + cut height, default 1219 mm / 4 ft, down to the view depth):
  - **Cut parts** (intersecting the cut plane): `manifold.slice(z)` → polygons → filled with a poché/hatch by category (framing gets
    a light hatch or solid at small scales).
  - **Below the cut, within view depth:** project to the plan as visible outlines. Use the projection algorithm in §2, with the camera looking down.
  - **Above the cut** (upper cabinets, beams): dashed overhead lines, optional.
- At small scales (≤ 1/4" = 1'), walls render as **assembly-level bands** (one outline per wall layer) instead of individual studs,
  with layer patterns. The user can toggle "show framing."
- Doors render with swing arcs. Windows render with the standard symbol (assemblies provide `planSymbol()`).

## 2. Elevations and 3D projection (hidden line)
Approach: **painter's algorithm with filled silhouettes**, which is robust and simple.
1. Choose the view direction (an elevation marker or a cardinal direction of the structure).
2. For every visible part (or a simplified proxy at low scales), project its mesh to the view plane and compute
   - its **silhouette outline** (`manifold.project()` → polygons) and
   - its **visible feature edges** (from `PartMesh.featureEdges`, projected).
3. Sort parts by depth (the max depth of the bbox along the view direction, from farthest to nearest).
4. Emit each part as a white-filled silhouette polygon with black stroke, then its interior feature edges clipped to its own silhouette.
   Nearer parts paint over farther ones, which removes hidden lines in vector output.
5. Post-process for print: union and simplify the polygons per assembly layer where the materials match (siding, roofing), so files stay small.
   Line weights come from the distance band (profile lines heavy, interior edges light).
- Interpenetrating parts can mis-sort under the painter's algorithm. This is acceptable for v1. A per-triangle BSP refinement
  for parts whose bboxes overlap in depth is a later enhancement (task P9-09, C priority).
- Elevations clip at the elevation marker's depth and extent. Terrain shows as a profile line (`profileAlong`) with earth hatch below.

## 3. Sections
Same as a plan cut, but with an arbitrary plane: slice → cut poché; beyond-the-cut parts → elevation projection limited to the view depth.

## 4. Dimensions and annotations
- Associative: a `GeomRef` resolves against resolved parts and assembly features (wall ends, opening centers, stud layout).
  Values update on regeneration. A broken reference shows a red "?" dimension.
- **Auto-dimension** commands: wall-chain dims (overall, openings, intersections) on plans, and level/height dims on elevations.
- Text formatting uses `packages/units` (for example `12'-3 5/8"` drafting style, configurable).

## 5. Sheets and PDF
- Sheet sizes ARCH A–D, ANSI A/B, ISO A4–A1. A title block template (project name, address, sheet title, number, date, scale, revision).
- A viewport places a saved view at a scale (1/8", 1/4", 1/2", 1" = 1'-0", 1:50, 1:100...). The plot line-weight table is per scale.
- PDF export: vector paths. Fills for poché. Embedded font (Inter or a drafting font such as Osifont; check licenses).

## 6. Performance targets
- An elevation of a framed 2-story house (40k parts): under 3 s with proxies at ≤ 1/4" scale, and under 15 s at full part detail.
  Results are cached per view and invalidated by parts in the view volume.

## 7. As built (P9 batch 1)
- `packages/drawings`: `model.ts` (Drawing2D), `styles.ts` (line weights, hatches), `svg.ts` (deterministic SVG), `slice.ts` (mesh cut at a height to polygons with holes, pure TS), `plan.ts`, `elevation.ts`, `section.ts`, `view.ts`.
- Meshes come from `buildPartMesh` and are moved by each part's world transform. Cuts that need the geometry engine (`ops`: notches, drilled holes) are not applied: drawings show the uncut part.
- Plan: parts the cut height passes through are sliced; parts wholly below within the view depth are outlined (a hull for simple solids, union of triangles otherwise); openings add a door leaf and swing, or three window lines (wall thickness assumed 140 mm).
- Elevation: painter's algorithm, farthest part first (by the far face, then the near face). A ground line is drawn at z = 0.
- Section: the plane cuts parts into poché; parts beyond, up to the view depth, are drawn as an elevation. Nothing in front of the plane is drawn.
- `effectiveView` takes a section/elevation marker's position and direction for its view, so moving the marker moves the view. `view.*` and `annotation.*` commands store them.
- Goldens: `packages/drawings/golden/*.svg`; rewrite with `HOMECAD_WRITE_EXAMPLES=1`.
- Not built yet: wall bands at small scales, terrain profile and earth hatch, dimensions, text and leaders, 2D drafting tools, sheets, PDF and DXF export, the UI (views panel, marker tool).

## 8. As built (P9 batch 2)
- Dimensions: `dimensions.ts` resolves a `GeomRef` to a plan point (wall start/end/mid, opening centre, a part's centre or ends, or a free point). A dimension is its two refs, a style and an offset; its text is measured each time it is drawn, in drafting style (`12'-3 5/8"`). A ref whose target is gone makes a "broken" dimension, drawn as a red `?`.
- `autoDimensionPlan` makes the overall width and depth and a chain along each wall through its openings, as refs. The caller dispatches `annotation.create` for each.
- Plan views draw the dimensions, text and leaders that belong to them (`planAnnotationLayer`).
- Sheets: `layoutSheet` returns one drawing in paper millimetres (border, title block, viewports scaled and placed, view name and scale under each). `SHEET_SIZES` and `SCALES` hold the standard sizes and scales.
- PDF: `renderPdf` writes one vector page per sheet at true size. `rulerPage()` makes a page with a 100 mm and a 4 inch line to check a print with a ruler. DXF: `renderDxf` writes R12 ASCII with one layer per drawing layer.
- Still to do: the screens (views panel, marker tool, sheet editor, export buttons), elevation dimensions, viewport crops, drafting tools (P9-06), BSP refinement (P9-09).

## 9. As built (P9 batch 3)
- Wall bands: with `wallBands` (views at 1/4" = 1' or smaller) each wall is one hatched rectangle, the footprint of all its parts in the wall's frame, instead of every stud.
- Terrain: `groundAt(x, y)` makes an elevation draw the ground as a profile line (along the face nearest the viewer) with earth hatch under it; without it a flat line at z = 0.
- Drafting: line, hatched region and note tools create `leader` (no text), `region` and `text` annotations on the active level. Plans of that level draw them; regions take their hatch from the Views panel.
- Not built: arcs, BSP refinement for interpenetrating parts (P9-09), marker placing by clicking in the plan.
