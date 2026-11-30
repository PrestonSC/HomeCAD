# Site and landscape (`packages/site` + site assemblies)

## 1. Property boundary
- **Drawn:** a polygon tool on the site plan, snapping to underlay features.
- **Metes and bounds:** a table editor of survey calls (bearing `N 12°30'15" E`, distance in ft or m, curves with radius/arc/chord).
  The parser accepts common plat notations (`N12-30-15E 125.40'`, `S 45° W 100.00 ft`).
  `traverse(calls, pob) → { polygon, closureError, precisionRatio }`. Warn when the precision ratio is worse than 1:5,000.
- **GeoJSON import:** parcel polygon in WGS84 → local tangent-plane projection (ENU) centered on the first vertex. Sets `site.location`
  and `trueNorthAngle = 0` (project north = true north) unless the user rotates it.
- **Setbacks:** per-edge distances, inward offset (Clipper). Assemblies whose footprint crosses the buildable area raise a warning diagnostic.

## 2. Terrain
- `Terrain.kind = 'tin'`: points plus optional breaklines → constrained Delaunay (cdt2d), clipped to the boundary (or the convex hull + margin).
- Inputs: survey CSV (`x,y,z` or `northing,easting,elev`), manual spot elevations (click + type), contour polylines
  (DXF import or drawn; sampled into points with elevations), or a simple plane.
- **Queries** (`SiteQuery`): `elevationAt(x,y)`, `normalAt`, `slopeAt`, `profileAlong(polyline)`, `contours(interval)`.
  The `TerrainIndex` uses a grid-bucketed triangle lookup and is shared with generators (deck posts, fence posts, retaining walls).
- **Grading:** `gradingPad` assemblies (polygon + target elevation or slope + daylight slope, e.g. 3:1) produce a modified surface. The
  final terrain = original TIN with pads applied (boolean on a 2.5D heightfield). Cut/fill volumes come from the difference of the two
  surfaces, sampled on a grid (default 0.25 m) and refined along the pad edges.
- **Excavations** from slabs, footings, pools, and patios subtract from the terrain for display and report removed volume (soil haul-off line).

## 3. Yard zones (`yardZone` assembly)
```ts
interface YardZoneParams { outline: Polygon2; kind: 'lawnSod' | 'lawnSeed' | 'bed' | 'mulch' | 'gravel' | 'groundcover';
  surfaceItem: string; depth?: Mm /* mulch/gravel/soil */; underlay?: { item: string /* landscape fabric */ };
  soilAmendment?: { item: string; depth: Mm }; edging?: { item: string; stakeItem?: string; stakeSpacing?: Mm };
  plants?: { item: string; spacing: Mm; pattern: 'grid' | 'triangular' }[] }
```
Quantities: sod in pallets/rolls or sq ft, seed in lbs per 1,000 sq ft, mulch/gravel/soil in cu yd **and** bags (both offered),
edging in linear ft → pieces, and plants by count (from spacing).

## 4. Hardscape
- `path` (walkways and driveways): a centerline polyline with width, or an outline, using the `patio` surface/base definitions. Curbs and edging are optional.
- `patio`: see `parametric-assemblies.md` §3.9.
- Steps in hardscape: `stair` with masonry/paver treads (`tread.item` is a paver or block, `stringer` replaced by a `masonryWall` riser), C priority.

## 5. Trees and plants
- Library items with parametric display: trunk diameter, height, canopy diameter, shape (round, conical, columnar), species name,
  and mature size (toggle "now / mature"). Rendered as low-poly instanced meshes or billboards.
- Existing trees default to the Existing phase. Removal sets `phaseDemolishedId` and adds a "tree removal" line (service, not purchased) if enabled.

## 6. Pools (`pool` assembly)
```ts
interface PoolParams {
  shape: { kind: 'rectangle'; length: Mm; width: Mm; cornerRadius?: Mm } | { kind: 'kidney' | 'L' | 'freeform'; outline: Polyline2 /* with bulges */ };
  waterlineOffset: Mm;                         // coping top to waterline (default 6")
  depthProfile: { shallow: Mm; deep: Mm; breakAt: number /* 0..1 along length axis */; transitionLength: Mm; hopper?: { length: Mm } };
  construction: 'gunite' | 'vinylLiner' | 'fiberglass';
  shell: { thickness: Mm; rebarItem?: string; rebarSpacing?: Mm; guniteItem?: string };      // gunite
  liner?: { item: string; wallPanelItem: string; panelHeight: Mm; bottomMix?: string };         // vinyl
  shellProduct?: { item: string };                                                              // fiberglass (catalog unit)
  interior: { item: string /* plaster/pebble */; area?: 'auto' } | null;
  tileLine?: { item: string; height: Mm }; coping: { item: string; width: Mm; overhang: Mm };
  steps?: { kind: 'corner' | 'wedding' | 'bench'; at: Vec2; width: Mm; riser: Mm; count: number }[];
  surroundDeckId?: Id;                         // patio/deck assembly hosting the coping edge
  equipmentPad?: { at: Vec2; size: Vec2; slab: Partial<SlabParams> }; plumbing?: { skimmers: number; returns: number; mainDrains: number };
  fence?: Id;                                  // barrier fence check (48"+ height)
}
```
- **Generates:** `excavation` (bulk; shell outer volume + over-dig margin), `shell` (bulk gunite, or a fiberglass unit),
  `rebar/<dir>/<i>` (gunite), `wallPanels/<i>` + `liner` (vinyl), `interior` (coverage → bags or sq ft), `tile/<i>` (coverage → sq ft or pieces),
  `coping/<i>` (units along the perimeter, with corner miters), `steps/...`, `equipmentPad` (a slab subassembly),
  `fittings` (skimmer/return/drain unit counts), and a `water` volume (gallons, informational, rendered as a translucent water surface).
- **Checks:** barrier fence present and ≥ 48", deep-end depth for diving (warning), setback compliance.

## 7. Driveway, utilities, misc
- Utility lines (water, gas, electric, sewer) as annotated polylines with depth, for "call before you dig" awareness (C).
- Property features as simple massing assemblies: `shed` (use structure + walls), `playset` (catalog fixture), `hotTub` (catalog fixture + pad).

## As built (P6-01, P6-03, P6-05, P6-07, P6-08)
- **Survey calls** (`packages/site/src/survey.ts`): `parseBearing` (`N12-30-15E`, `N 12°30'15" E`, `S 45° W`, decimal degrees), `parseCall` (a line with its distance in `'`, `ft`, `m`, `mm`, `in`, or `CURVE R= L=|CH= [bearing] LEFT|RIGHT`) and `traverse(calls, pob)`, which returns the polygon, the closure error and the precision ratio (perimeter over error; warn below 1:5,000). A curve is drawn as an arc, tangent to the line before it unless a chord bearing is given. Not done: the table editor and boundary tool (P6-02), GeoJSON and drawn boundaries.
- **Terrain** (`terrain.ts`): `createTerrain(site.terrain)` gives `elevationAt`, `normalAt`, `slopeAt`, `profileAlong`, `contours` and `mesh` for flat, plane and TIN terrains. A TIN is a Delaunay triangulation (`delaunator`) of the points; breaklines are sampled every 500 mm and added as points, so the surface follows them closely but the triangulation is not truly constrained; a point where a breakline meets a survey shot takes the breakline's height. Lookups use a grid of buckets; outside the survey the height is the nearest point's. Not done: rendering, spot elevations, CSV import and contour display (P6-04), grading pads and cut/fill (P6-06).

## As built (P6-02, P6-04, P6-06, P6-11)
- **Site tab** (left panel): *Property boundary* is a list of call lines (`N12-30-15E 125.40'`, `CURVE R=100' L=50' RIGHT`), each parsed as you type, with the closure and precision ratio shown and a warning below 1:5,000; **Draw boundary** makes the lot (`site.update`, one undo step). *Setbacks* take a distance per edge and show the buildable area; any assembly whose footprint reaches outside the buildable area gets a `SETBACK_VIOLATION` warning in Problems (footprints come from each generator's `footprint`). *Terrain*: flat, a 5% slope, survey points pasted as text (`x,y,z`, or northing first when the header says so; feet or metres; bad lines are counted and skipped) and the **Spot elevations** tool (click a place, type its height, Enter). *Location and sun*: latitude, longitude and the true-north angle; the sun lights the scene for a date and hour (time zone taken from the longitude, no daylight saving) and the panel shows its azimuth and height.
- **In the viewport:** the lot's outline (amber), the buildable area (green), the ground as a translucent surface with contours at 250 mm to 2 m or off, spot markers, and a north arrow beside the lot that turns with the true-north angle. They are not parts: they are never picked and do not enter the material list. `data-site-boundary`, `data-site-contours`, `data-site-terrain` and `data-sun` expose them to tests.
- **`site` package:** `sunPosition` (NOAA equations; London at the summer solstice noon 61.96° up, Denver at the December noon about 26°), `sunDirection`, `localHourToUtcMs`, `buildableArea`, `setbackViolations`, `parseSurveyCsv`, `cutFill`. The `gradingPad` generator buys fill and reports the cut.
- Not done: reading a survey file from disk (paste only), GeoJSON and drawn boundaries, a frame-rate measurement for a 5,000-point surface, daylight slopes round grading pads, PDF underlays.

## As built (P6-09, P6-10)
- **Trees and shrubs** (`packages/assemblies/src/tree`): the `tree` assembly, placed with Outdoor → Tree or shrub (one click). `kind` is shade, ornamental, evergreen, columnar or shrub; each has a planted size and a mature size (`TREE_PRESETS`), and the **Show mature** property switches between them. Height, canopy and trunk can each be overridden. A tree is drawn as a stack of 250 mm discs (a lathe): a bare trunk, then a canopy whose width follows its shape (round, conical, columnar). The discs are catalog items tagged `display`, which the material list never counts; the one thing bought is the nursery plant (`landscape.planted.*`, tagged `nodraw` so it is counted but not drawn). Trees default to the phase you are working in; marking an existing tree for removal uses the ordinary Demolish command. Not done: a project-wide "now / mature" switch, a tree-removal service line, species pickers, billboards for large plantings.
- **Picture underlays** (`packages/site/src/calibrate.ts`): Site tab → Underlay takes a PNG or JPEG (kept inside the `.hcad`, like a DXF). It lies on the ground, about 30 m wide at first, with an opacity slider. **Calibrate…** starts a tool: click two places on the picture whose real distance you know, type that distance (`100'`), and the picture is rescaled about the first point as one undo step (`underlay.update`). A known 100 ft line measures 100 ft within 0.1 ft. Pixel sizes are read from the file header (`imageSize`), not by decoding. Not done: PDF import (save the page as a picture first), rotating a picture, putting a picture on a level instead of the site, moving it by dragging.

## Standing on the ground
Assemblies hosted on the site are lifted to the terrain when they are built (`packages/assemblies/src/lib/ground.ts`): trees, stairs and footings at the ground under their origin; slabs, patios, lawns and beds, pools, walkways and masonry walls at the average ground under them (a level pad, so cut and fill balance). Decks, fences, grading pads and retaining walls follow the terrain themselves, and anything on a level (a house) or on another assembly is left where it is, so a house can have a basement. On flat ground nothing moves. Known limit: a big lawn or path on a steep slope is one level pad, not draped over the ground, so its edges float or sink.

## Importing PDFs and IFC (as built)
- **PDF underlays:** Site tab → Underlay accepts a PDF. pdf.js (loaded only then) draws page 1 to a picture up to 2,400 px across; it becomes an ordinary picture underlay and the PDF itself is not kept. Calibrate it like any picture. Only page 1; no page chooser yet.
- **IFC import:** Site tab → Import IFC reads walls (IfcWall, IfcWallStandardCase) and slabs (IfcSlab) with web-ifc, as massing: a wall becomes a straight `wall` run along the long side of its footprint at its height; a slab becomes its convex-hull outline with its thickness; all on the site at the `massing` level of detail, in one undo step. Everything else is counted and left out. `examples/sample-house.ifc` (four walls and a floor slab) is the test file.
