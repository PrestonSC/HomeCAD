# Domain model

This is the canonical description of the document. `packages/core` implements it as **zod schemas**, and the TS types are
inferred from them (`z.infer`). `schemas/project.schema.json` is the on-disk contract for v1 and must stay in sync.
A test in `packages/file-format` validates `examples/*.project.json` against **both** the zod schema and the JSON Schema.

**Code:** `packages/core/src/schema/*` (zod), `packages/core/src/math/*` (vectors, quaternions, matrices, transforms), `packages/core/src/ids.ts`.
Shared primitive schemas carry a `Schema` suffix (`Vec3Schema`, `IdSchema`, `TransformSchema`) so the plain names stay the TypeScript types.
The `CatalogItem` schema also lives in `core`, because project files embed catalog snapshots and `catalog` depends on `core`.

Conventions: lengths in **mm**, angles in **radians**, IDs are **ULIDs** (26 characters, Crockford base32), timestamps are ISO-8601 UTC strings.

## 1. Hierarchy

```
ProjectDocument
├─ settings            units, display precision, defaults (wall height, stud spacing...), waste factors
├─ site                boundary, terrain, setbacks, zones, north, location, underlays
├─ structures{}        house, garage, shed...  (each has levels)
│   └─ levels{}        elevation, height, name
├─ assemblies{}        parametric objects (wall, deck, roof, patio, pool...)  — placed on a level or the site
├─ parts{}             explicit parts (hand-placed, exploded, or owned add-ons)
├─ groups{}            named groups / reusable components instances
├─ annotations{}       dimensions, text, leaders, tags, section/elevation markers
├─ phases[]            ordered: Existing, Demolition*, New 1..n
├─ optionSets{}        design option sets
├─ options{}           design options (each belongs to a set)
├─ layers{}            visibility/lock categories
├─ views{}             saved 3D/2D views
├─ sheets{}            drawing sheets with viewports
├─ catalog             { items: CatalogItem[] (project-local + snapshots), priceOverrides[] }
├─ materialScopes{}    saved material-list scopes
└─ sync                { publishedLists: Record<scopeId, { remoteListId, revision, publishedAt }> }
```

*Demolition is not a phase entity. It is the `phaseDemolishedId` field on an entity (see §6).

All entity collections are `Record<Id, Entity>` (normalized) for cheap patches and lookups.

## 2. Shared primitives

```ts
type Id = string;            // ULID
type Mm = number;
type Radians = number;
interface Vec2 { x: Mm; y: Mm }
interface Vec3 { x: Mm; y: Mm; z: Mm }
interface Quat { x: number; y: number; z: number; w: number }
interface Transform { position: Vec3; rotation: Quat }       // local → parent
interface Polyline2 { points: Vec2[]; closed: boolean; bulges?: number[] } // bulge per segment = arc (DXF-style)
interface Polygon2 { outer: Vec2[]; holes?: Vec2[][] }       // CCW outer, CW holes

interface EntityBase {
  id: Id;
  name?: string;
  layerId?: Id;
  phaseCreatedId: Id;            // required; defaults to the project's current phase
  phaseDemolishedId?: Id | null;
  optionId?: Id | null;          // null = in all options (the "main model")
  locked?: boolean;
  hidden?: boolean;
  tags?: string[];
  notes?: string;
  meta?: Record<string, unknown>;// extension data; namespaced keys "plugin.key"
}
```

## 3. Site

```ts
interface Site {
  trueNorthAngle: Radians;                 // rotation from project +Y to true north (CCW positive)
  location?: { lat: number; lon: number; elevationM?: number }; // optional, for sun study/GIS
  boundary?: Boundary;
  terrain: Terrain;
  setbacks: Setback[];
  easements: RegionAnnotation[];
  underlays: Underlay[];                   // aerial/plat images, PDFs, DXFs with calibration
}

interface Boundary {
  polygon: Vec2[];                         // CCW, closed implicitly
  source: 'drawn' | 'metesAndBounds' | 'geojson';
  calls?: SurveyCall[];                    // when source = metesAndBounds; polygon derived from these
  pointOfBeginning?: Vec2;
  closureError?: Mm;                       // computed; warn if > tolerance
}
interface SurveyCall {                     // e.g. "N 12°30'15\" E 125.40 ft"
  kind: 'line' | 'curve';
  bearing?: { ns: 'N' | 'S'; deg: number; min: number; sec: number; ew: 'E' | 'W' };
  distance?: Mm;
  curve?: { radius: Mm; arcLength?: Mm; chordBearing?: SurveyCall['bearing']; chordLength?: Mm; direction: 'L' | 'R' };
}

type Terrain =
  | { kind: 'flat'; elevation: Mm }
  | { kind: 'plane'; origin: Vec3; slopeX: number; slopeY: number }   // rise/run
  | { kind: 'tin'; points: Vec3[]; breaklines?: Vec3[][]; boundary?: Vec2[] };

interface Setback { edgeIndex: number; distance: Mm; label?: string } // per boundary edge
interface Underlay { id: Id; kind: 'image' | 'pdf' | 'dxf'; assetPath: string; transform: Transform;
                     scale: number; opacity: number; levelId?: Id; locked: boolean }
```

Grading pads, yard zones, trees, hardscape, and pools are **assemblies** on the site (`hostRef: { kind: 'site' }`). See
`site-and-landscape.md`.

## 4. Structures and levels

```ts
interface Structure extends EntityBase {
  kind: 'house' | 'garage' | 'shed' | 'pergola' | 'other';
  transform: Transform;                    // placement on site (rotation about Z typical)
  levelIds: Id[];                          // ordered bottom → top
}
interface Level extends EntityBase {
  structureId: Id;
  elevation: Mm;                           // top of subfloor / slab, relative to structure origin
  height: Mm;                              // floor-to-floor
  defaultWallHeight?: Mm;                  // plate-to-plate; defaults to settings
}
```

## 5. Assemblies

```ts
interface Assembly extends EntityBase {
  type: AssemblyType;                      // 'wall' | 'floor' | 'roof' | 'deck' | ... see parametric-assemblies.md
  typeVersion: number;                     // generator schema version (per type) for param migrations
  host: HostRef;                           // { kind: 'level', levelId } | { kind: 'site' } | { kind: 'assembly', assemblyId }
  placement: Transform;                    // assembly-local frame → host frame
  params: Record<string, unknown>;         // validated by the generator's zod schema for (type, typeVersion)
  relations: Relation[];
  overrides: Record<RoleKey, PartOverride>;
  orphanedOverrides?: Record<RoleKey, PartOverride>;
  lod?: 'massing' | 'framing' | 'full';    // generation detail; default from settings
}
type RoleKey = string;

type Relation =
  | { kind: 'joins'; otherId: Id; atEnd: 'start' | 'end'; otherAt: 'start' | 'end' | 'mid'; style?: 'butt' | 'lap' | 'miter' | 'california' | 'three-stud' }
  | { kind: 'hosts'; childId: Id }                      // wall hosts an opening assembly
  | { kind: 'attachedTo'; otherId: Id; via?: 'ledger' | 'bearing' | 'fastened' }
  | { kind: 'bearsOn'; otherId: Id }                    // roof bears on walls; joists on beam
  | { kind: 'clipsTo'; otherId: Id };                   // terrain cut, slab trimmed by wall, etc.

interface PartOverride {
  suppress?: boolean;
  catalogItemId?: string;                  // swap material (e.g., 2x10 → LVL)
  variantId?: string;
  transformDelta?: Transform;              // applied in part-local frame after generation
  dims?: Partial<PartDims>;
  extraOps?: PartOp[];
  finish?: FinishRef[];
  phaseCreatedId?: Id; phaseDemolishedId?: Id | null;
  notes?: string;
}
```

## 6. Parts

A `Part` is one physical item that you can buy, cut, and install. Generated parts and explicit parts have the same shape
at runtime (`ResolvedPart`). Only explicit ones are persisted in `parts{}`.

```ts
interface Part extends EntityBase {
  catalogItemId: string;                   // e.g. "lumber.spf.2x4"
  variantId?: string;                      // e.g. "8ft"; optional — BOM chooses stock if absent
  ownerAssemblyId?: Id | null;             // add-on owned by an assembly (moves with it)
  groupId?: Id | null;
  hostRef?: HostRef;                       // level/site/assembly frame
  transform: Transform;                    // part-local frame → host frame (see §6.1)
  dims: PartDims;
  ops: PartOp[];
  finish?: FinishRef[];
  fastening?: FasteningSpec;               // implicit fasteners attributed to this part
}

type PartDims =
  | { kind: 'linear'; length: Mm; ripWidth?: Mm; ripThickness?: Mm }          // boards, trim, pipe, rebar
  | { kind: 'sheet'; outline: Polygon2; thicknessOverride?: Mm; grainAngle?: Radians } // plywood, drywall
  | { kind: 'unit' }                                                          // brick, block, paver, fixture, fastener
  | { kind: 'cutUnit'; outline: Polygon2 }                                    // cut brick/paver/tile piece
  | { kind: 'bulk'; volume: Mm3Spec }                                         // concrete, gravel, mulch, soil
  | { kind: 'coverage'; area: number; surfaceRef?: SurfaceRef };              // paint, membrane, seed (mm²)

type Mm3Spec = { mode: 'solid'; solidRef: Id } | { mode: 'explicit'; mm3: number };

type PartOp =
  | { op: 'miter'; end: 'start' | 'end'; angle: Radians; axis: 'width' | 'thickness' }
  | { op: 'bevel'; end: 'start' | 'end'; angle: Radians; axis: 'width' | 'thickness' }
  | { op: 'compound'; end: 'start' | 'end'; miter: Radians; bevel: Radians }
  | { op: 'notch'; at: Mm; width: Mm; depth: Mm; face: PartFace }           // along length
  | { op: 'dado' | 'rabbet'; at: Mm; width: Mm; depth: Mm; face: PartFace; along?: 'length' | 'width' }
  | { op: 'birdsmouth'; at: Mm; seatDepth: Mm; plumbAngle: Radians }
  | { op: 'hole'; center: Vec2; face: PartFace; diameter: Mm; depth?: Mm }
  | { op: 'taper'; from: Mm; to: Mm; startWidth: Mm; endWidth: Mm }
  | { op: 'cutPlane'; plane: { origin: Vec3; normal: Vec3 } }               // generic trim (part-local)
  | { op: 'subtractSolid'; solidRef: Id };                                   // advanced; stored solid
type PartFace = 'top' | 'bottom' | 'left' | 'right' | 'start' | 'end';
```

### 6.1 Part-local frame
- **Linear:** origin at the start-end center of the bottom face. +X runs along the length, +Y across the width (the profile's larger
  dimension), +Z through the thickness. A 2x4 stud standing up is a linear part rotated so local +X points along world +Z.
- **Sheet:** origin at outline (0,0). Outline in local XY, thickness along +Z.
- **Unit:** origin is the catalog item's insertion point (documented per item; default bottom-center).

### 6.2 Fastening
```ts
interface FasteningSpec {
  rules: { catalogItemId: string; pattern: 'perInch' | 'perJoint' | 'perSqFt' | 'count'; value: number; display?: 'hidden' | 'instanced' }[];
}
```
Generators attach fastening to the parts they create (joint rules, for example "2 × 3-1/2" framing nails per stud-to-plate joint").
An explicitly placed screw is just a `unit` Part with a fastener catalog item.

## 7. Phases and options

```ts
interface Phase { id: Id; name: string; kind: 'existing' | 'new'; order: number; color?: string }
interface OptionSet { id: Id; name: string; optionIds: Id[]; primaryOptionId: Id }
interface DesignOption { id: Id; setId: Id; name: string; description?: string }
```
Visibility of an entity in a view with `(phaseId P, optionSelection S)`:
- It shows if `order(phaseCreated) ≤ order(P)` and (`phaseDemolished` is null or `order(phaseDemolished) > order(P)`),
  with styling for "demolished in P" when `phaseDemolished == P`.
- It shows if `optionId` is null or `S[setOf(optionId)] == optionId`.
See `remodel-phasing-and-options.md`.

## 8. Annotations, views, sheets

```ts
type Annotation = EntityBase & { viewId?: Id | null; levelId?: Id | null } & (
  | { kind: 'dimension'; style: 'linear' | 'aligned' | 'angular' | 'radial'; refs: GeomRef[]; offset: Mm; textOverride?: string }
  | { kind: 'text'; position: Vec3; text: string; size: Mm }
  | { kind: 'leader'; points: Vec3[]; text: string }
  | { kind: 'tag'; targetId: Id; template: string }
  | { kind: 'sectionMarker' | 'elevationMarker'; viewId: Id; position: Vec3; direction: Vec3 }
  | { kind: 'region'; polygon: Polygon2; label?: string; hatch?: string });

type GeomRef = { entityId: Id; roleKey?: RoleKey; feature: 'start' | 'end' | 'mid' | 'center' | 'face' | 'edge'; index?: number }
              | { point: Vec3 };   // free point

interface SavedView {
  id: Id; name: string;
  kind: 'perspective' | 'ortho3d' | 'plan' | 'elevation' | 'section' | 'detail';
  camera: { position: Vec3; target: Vec3; up: Vec3; fov?: number; orthoHeight?: Mm };
  levelId?: Id; cutHeight?: Mm; viewDepth?: Mm;            // plan views
  clip?: { box?: { min: Vec3; max: Vec3 }; plane?: { origin: Vec3; normal: Vec3 } };
  phaseId: Id; optionSelection: Record<Id, Id>;
  style: 'shaded' | 'realistic' | 'wireframe' | 'hiddenLine' | 'xray';
  colorBy?: 'material' | 'phase' | 'assembly' | 'layer';
  hiddenLayerIds?: Id[]; hiddenEntityIds?: Id[];
  scale?: number;                                        // drawing scale, e.g. 1/48 for 1/4"=1'
}
interface DrawingSheet { id: Id; name: string; size: 'letter' | 'tabloid' | 'arch-c' | 'arch-d' | 'a3' | 'a1';
  orientation: 'landscape' | 'portrait'; titleBlock: Record<string, string>;
  viewports: { viewId: Id; position: Vec2; scale: number; crop?: Polygon2 }[] }
```

## 9. Settings

```ts
interface ProjectSettings {
  unitSystem: 'imperial' | 'metric';
  imperialPrecision: 16 | 32 | 64;          // denominator
  metricPrecision: 0 | 1;                   // decimals of mm
  currentPhaseId: Id;
  activeOptionSelection: Record<Id, Id>;
  defaults: {
    wallHeight: Mm;            // bottom of sole plate → top of top plates: 2466.975 (97-1/8" = 92-5/8" stud + 3 × 1-1/2" plates)
    studSpacing: Mm;           // 406.4 (16")
    joistSpacing: Mm;          // 406.4
    lod: 'massing' | 'framing' | 'full';
    sawKerf: Mm;               // 3.175 (1/8")
  };
  wasteFactors: Record<string, number>;     // by catalog category, e.g. { lumber: 0.10, sheet: 0.10, tile: 0.12 }
  catalogIds: string[];                     // which catalogs are enabled, e.g. ["seed.us-core@1"]
}
```

## 10. Catalog references

The document stores `catalogItemId` strings. The catalog is resolved at load time from (in priority order):
1. `document.catalog.items` (project-local items and overrides embedded in the file, so it stays portable),
2. the user library (`<appData>/catalog/*.json`),
3. the bundled seed catalogs.

When a project uses an item that exists only in the user library or seed, **saving copies a frozen snapshot of that item into
`document.catalog.items`** (marked `source: 'snapshot'`). Then the file opens identically on another machine. See `materials-catalog.md`.

## 11. Runtime-only (not persisted)

```ts
interface ResolvedPart {             // output of generation + overrides, or explicit part
  id: string;                        // explicit: ULID; generated: `${assemblyId}#${roleKey}`
  source: 'explicit' | 'generated';
  assemblyId?: Id; roleKey?: RoleKey;
  catalogItemId: string; variantId?: string;
  worldTransform: Matrix4Array;      // Float64Array(16), column-major
  dims: PartDims; ops: PartOp[];
  geometryHash: string;
  finish?: FinishRef[]; fastening?: FasteningSpec;
  phaseCreatedId: Id; phaseDemolishedId?: Id | null; optionId?: Id | null;
  bbox: { min: Vec3; max: Vec3 };
}
```

## 12. Command bus (packages/core)

```ts
interface Command<P = unknown> {
  type: string;                      // 'assembly.create', 'assembly.updateParams', 'part.transform', ...
  payload: P;
  label: string;                     // for the Undo menu: "Move Stud"
  coalesceKey?: string;              // merges consecutive drags into one undo step
}
interface CommandResult { patches: Patch[]; inversePatches: Patch[]; affectedIds: Id[] }
```
- Handlers are registered per `type`, and each validates its payload with zod.
- `transaction(label, fn)` groups multiple commands into one undo step.
- Every applied command emits `documentChanged{ affectedIds, patches }` for the regeneration scheduler and autosave.
- The full list of v1 commands goes in `packages/core/src/commands/README.md`, created in P1-05.
