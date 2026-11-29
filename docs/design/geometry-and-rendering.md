# Geometry and rendering

## 1. `packages/geometry`: part to mesh

```ts
function buildPartMesh(part: ResolvedPartGeomInput, item: CatalogItem, opts: { chordTol: Mm }): PartMesh
interface PartMesh { geometryHash: string; mesh: MeshData; featureEdges: Float32Array; bbox: Box3; volume: number; faceAreas: FaceAreaMap }
interface MeshData { positions: Float32Array; normals: Float32Array; uvs?: Float32Array; indices: Uint32Array; groups?: { start: number; count: number; materialSlot: number }[] }
```

| Dims kind | Base solid |
|---|---|
| `linear` | Extrude the catalog `profile` (rect, round, or polygon for trim/molding/pipe) along local +X by `length`. Rips reduce the profile |
| `sheet` | Extrude `outline` by the catalog thickness along +Z |
| `unit` | Catalog `shape`: `box` (brick, block, paver), `cylinder`, `mesh` (GLB asset for fixtures), or `parametric` (screw: shank + head, simplified) |
| `cutUnit` | Extrude the outline by the unit's height |
| `bulk` | The referenced solid (a slab volume, footing cylinder, or terrain cut). Rendered semi-transparent or hidden by default |
| `coverage` | Not meshed. It decorates a surface: the renderer applies the finish material to the face |

**The ops pipeline:** when `ops` is empty, use the analytic fast path (no manifold). Otherwise convert the base to a
`Manifold` and apply each op as a boolean with a generated tool solid (wedge for a miter, box for a notch, cylinder for a hole).
Then extract triangles, merge coplanar faces for clean edges, and compute feature edges (dihedral angle > 20°).

**geometryHash** = `xxhash64(stableStringify({ kind, profileId/outline, dims, ops, itemShapeVersion }))`.
Transforms are not part of the hash, so instancing works naturally.

**Performance targets:** box fast path < 5 µs per part. A part with 2–3 ops < 2 ms. Caching means a wall of 20 studs (two unique
lengths) builds only two meshes.

## 2. 2D geometry
- `polygon.ts`: boolean ops, offset, area, centroid, point-in-polygon, clip a line to a polygon (Clipper2, integer-scaled at 1e3 per mm).
- `pattern.ts`: generate paver, decking, and tile layouts inside a polygon. Returns full and clipped pieces.
- `arc.ts`: bulge/arc utilities. `polyline.ts`: offsetting a path into a wall band, miter-joining wall bands.

## 3. Viewport (`apps/desktop/src/viewport`)

### 3.1 Scene organization
- **Batches:** one `InstancedMesh` per `(geometryHash, materialKey)`. The instance matrix is the world transform. The per-instance
  attribute `instanceId → partId` lookup lives in a side table for picking.
- **Batch diffing:** when the derived store changes, compute added, removed, and moved parts per batch. Update `instanceMatrix`
  ranges. When a batch grows past its capacity, reallocate with 1.5× headroom.
- **Layers:** framing, sheathing, finishes, site, terrain, annotations, fasteners, bulk. Each one toggles by layer and by LOD.
- **Fasteners:** implicit fasteners are generated as instance transforms only when the "show fasteners" toggle is on, and only
  for parts within a distance threshold of the camera, or for the selection.
- **Terrain:** one mesh from the TIN, draped with a ground texture or zone colors. Cut/fill regions come from `site`.

### 3.4 As built (P2-05)
- `packages/geometry`: `resolvePart` / `PartsDerivation` turn explicit parts into `ResolvedPart`s. A part's shape is a **box** (`localBounds`, from the catalog profile, sheet or unit size) until P3-01 supplies real meshes; bulk and coverage parts are not drawn. `PartsDerivation` caches per part *object*, so after an edit only the changed parts are re-resolved.
- `BatchTable` (pure, no three.js) groups parts by `geometryHash|materialKey`. `sync(parts)` diffs against what it holds: same object ⇒ skipped, same shape and new position ⇒ one matrix written, new ⇒ appended, removed ⇒ the last instance fills the hole (highest slots go first, so removing the tail copies nothing), full ⇒ the buffer grows 1.5×. It returns `SyncStats`, which the e2e tests use to prove an edit costs what it should.
- The viewport mirrors the stats into `data-parts`, `data-batches`, `data-last-added`, `data-last-removed`, `data-last-written`. `?testhooks` in the URL exposes the app controller as `window.__homecad` for tests.
- Not yet: frustum culling per batch, LOD, phase and visibility filtering, selection highlight (P2-06).

### 3.2 Materials
- `materialKey` = catalog appearance (`color`, `textureId`, `roughness`, `metalness`) + finish override + view style.
- Shaded style: `MeshStandardMaterial`. Realistic adds textures (wood grain with box-projected UVs aligned to the length axis),
  environment lighting, and soft shadows. X-ray: transparent with depth write off.
- Color-by-phase: Existing = gray, Demolished = red dashed (hidden-line) or translucent red, New = the material's own color.

### 3.3 Interaction
- **Picking:** GPU ID-buffer picking (render instance IDs to an offscreen RGBA target on demand). Fall back to
  three-mesh-bvh raycasting for snapping precision.
- **Selection levels:** click selects the assembly. Double-click or Tab drills into the part (the role key is shown in properties).
  Alt-click selects the whole structure or level.
- **Snapping engine** (pure, testable, lives in `packages/geometry/snap`): candidate features (vertices, edge midpoints,
  face centers, edges, faces, grid, layout marks, extension lines, perpendicular/parallel inference) gathered from a spatial index
  (a BVH over feature points). Ranked by screen-space distance and priority. Shows a glyph and a tooltip ("Endpoint · Stud").
- **Gizmos:** translate and rotate (snapped to 15° by default), numeric entry overlay ("type 3' 6" ↵").
- **Section box and clip planes:** global clipping planes on all materials. Capping uses a stencil fill, so cut members show solid.

### 3.4 Performance budget (NFR-1)
- Draw calls < 1,500 for a fully framed house (instancing).
- Frustum culling per batch via a bounding sphere. Per-instance culling is unnecessary at this scale.
- Optional `performanceMode`: no shadows, no SSAO, and lower DPR while orbiting (render at 0.6 DPR, refine on idle).
- Keep the R3F component tree shallow. Batches are imperatively managed objects, not one React component per part.

## 4. LOD switching
The document-level `lod` setting and the per-assembly override decide which generator mode runs. The viewport may additionally
display **massing proxies** for assemblies far from the camera (computed from the assembly footprint), but the BOM always uses each
assembly's configured LOD.

## 4. Workers (P2-10)
- `WorkerPool<Api>` (`apps/desktop/src/workers/pool.ts`) runs jobs on up to N workers (default `min(4, cores − 1)`) that expose one Comlink API. Workers start on first use. Jobs queue by priority, then submission order.
- **Cancellation:** pass an `AbortSignal`. A queued job is simply dropped. A running job is cancelled by **terminating its worker** and starting a fresh one when next needed, because a running WebAssembly call cannot be interrupted politely. `timeoutMs` does the same and rejects with `JobTimedOut`.
- **Transferables:** wrap large arrays with `Comlink.transfer(value, [value.buffer])`; they move without copying (and are detached on the sender).
- `geometry.worker.ts` loads manifold-3d (the `.wasm` is bundled by Vite as an asset) and is checked by `manifoldSelfTest`: a boolean with a known volume. The same check runs in Node (unit tests), in Chromium against the production build (e2e) and inside the Tauri window (`HOMECAD_SELFTEST`).
- Real geometry jobs (P3) add methods to `GeometryApi`; the pool does not change.

## 5. Part meshes, cuts and 2D geometry as built (P3-01 to P3-03)
- **Frame:** a board lies along +X from 0 to its length, centred on Y (width) and Z (thickness). A sheet lies in X,Y from its outline, from Z = 0 to its thickness. A unit is centred on X,Y, from Z = 0 up. Faces: `top` +Z, `bottom` −Z, `right` +Y, `left` −Y, `end` +X, `start` −X.
- **`buildPartMesh(part, item)`** is analytic (no CSG): caps are triangulated with earcut, every face has its own vertices and a flat normal. It returns the mesh, feature edges (faces meeting at more than 20°, and open boundaries), bbox, exact volume (divergence theorem), per-face areas and a geometry hash. Bulk volumes and coverage are not solids (`null`). Small round things get a finer chord tolerance than posts (never coarser than 2% of the radius).
- **`applyOps(wasm, base, part)`** applies cuts with manifold. The module is passed in (the worker loads the WASM), so the package has no WASM dependency of its own. Op conventions:
  - `miter`/`bevel` (`axis: 'width'` turns about the vertical axis, `'thickness'` about the width axis) and `compound` cut the end with a plane through the corner of the end face that sticks out least, so the board keeps its length at the long point.
  - `notch`/`dado`/`rabbet`: `depth` into the part from `face`, `width` long starting `at` from the part's start measured along `along` (`'length'` by default; `'width'` by default for rabbets), spanning the rest. `hole`: `center` is measured from the part's start along its length and from the centre line across it (side faces: across the thickness; end faces: across the width and thickness); no `depth` goes all the way through.
  - `birdsmouth`: a right triangle across the full width, `seatDepth` deep, on the bottom edge at `at`, `plumbAngle` between 0° and 90°. `taper`: the board narrows from `startWidth` at `from` to `endWidth` at `to`, symmetrically. `cutPlane`: removes what the plane's normal points to.
  - Ops that cannot be applied (`subtractSolid` for now, impossible angles) are returned in `skipped` and the solid is left as it was. Everything manifold allocates is freed. About 0.2 ms for a part with one cut.
- **2D (`polygon.ts`)** works in mm on regions with holes (outer CCW, holes CW). Booleans use the clipper2-js port at 1 µm resolution. **Offsetting and bands do not use its offset routine**: version 1.2.4 returns scrambled corners for a plain square (checked), so offsets are built from a rectangle per edge plus the corner fills, combined with the (sound) booleans; joins are miter (limit 2), round, square or bevel. Bulges follow DXF: positive is a counter-clockwise arc, which bows to the right of the direction of travel.

## 6. Snapping, rays and working planes as built (P3-04)
- `space.ts`: `rayPlane`, `rayBox` (oriented boxes: which face, where, which way it points), `rayParts`, and `WorkingPlane` (origin, normal, x axis) with `planeFrame`, `toPlane`/`fromPlane`, `rotationOnPlane` (the rotation that lays a part along a direction on the plane, thickness up) and `planeFromFace`.
- `snap.ts`: `partFeatures(part)` gives a part's 8 corners, 12 edge midpoints, centre, 6 face centres and 12 edges in world space. `PartIndex` buckets parts by their boxes in 2 m cells, so a query looks at the few parts near the cursor. `findSnap` ranks candidates by their distance **on screen** plus a small cost per kind (endpoint 0, midpoint 3, centre 5, face 8, perpendicular 9, parallel and extension 10, axis 11, edge 12, grid 16 px), within 12 px by default. With an anchor (the previous point) it also offers the perpendicular foot on a nearby edge, the line through the anchor parallel to an edge, and an edge's extension beyond its end; with `axisLock` the nearer plane axis through the anchor wins outright.
- Snapping works on part *boxes* until real meshes are drawn; snapped points are put on the working plane by the tools (set the plane to a face to work on a surface above the floor).
