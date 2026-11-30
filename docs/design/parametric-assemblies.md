# Parametric assemblies

## 1. Generator framework (`packages/assemblies`)

```ts
interface AssemblyDefinition<P> {
  type: AssemblyType;
  version: number;                                   // current typeVersion
  paramsSchema: z.ZodType<P>;                        // validates params; provides defaults
  migrations: ParamMigration[];                      // typeVersion n → n+1
  defaults(ctx: DefaultsContext): P;                 // from project settings
  dependencies(a: Assembly, doc: DocView): Id[];     // other assemblies whose output/params this one reads
  generate(params: P, ctx: GenContext): GenResult;   // PURE + deterministic
  handles?(params: P): EditHandle[];                 // draggable grips for the UI (endpoints, height, offset)
  applyHandle?(params: P, handleId: string, to: Vec3): P;
  footprint?(params: P): Polygon2;                   // for plan view at massing LOD and for clipping
}

interface GenContext {
  assemblyId: Id;
  lod: 'massing' | 'framing' | 'full';
  catalog: CatalogResolver;                          // resolve items, actual dims, stock lengths
  deps: Record<Id, { params: unknown; parts: ResolvedPartLite[]; footprint?: Polygon2 }>;
  site: SiteQuery;                                   // terrain elevation at (x,y), boundary
  settings: ProjectSettings;
  mode: 'full' | 'preview';                          // preview may skip fasteners/ops for drag speed
}

interface GenResult {
  parts: GeneratedPart[];                            // assembly-local transforms
  surfaces?: GeneratedSurface[];                     // finish-able faces (wall faces, floor top) for coverage
  diagnostics: Diagnostic[];
  annotations?: AutoAnnotation[];                    // auto layout marks (stud layout), optional
}
interface GeneratedPart {
  roleKey: RoleKey; catalogItemId: string; variantId?: string;
  transform: Transform; dims: PartDims; ops: PartOp[];
  fastening?: FasteningSpec; finish?: FinishRef[];
  layer?: string;                                    // e.g. 'framing', 'sheathing', 'finish' — for visibility
}
```

**The pipeline per assembly:** migrate params → validate → `generate` → apply `overrides` (suppress, replace, transform, dims,
ops, finish, phase) → compose with `placement` and host transform → `ResolvedPart[]` → mesh via `geometry`.

**Registration:** `registry.register(definition)`. A new type needs only a new folder under `packages/assemblies/src/<type>/` with
`definition.ts`, `params.ts`, `generate.ts`, `README.md` (role keys, assumptions), and `generate.test.ts` (golden).

**Shared helpers** (`packages/assemblies/src/lib/`): `layoutOnCenter(length, spacing, {startOffset, endMember})`,
`placeLinear(start, end, profileRotation)`, `fillSheets(polygon, sheetSize, {stagger, grain, origin})`, `courseLayout(...)`
for masonry, `spanTable.lookup(species, grade, size, spacing, load)`, `stairCalc(totalRise, maxRiser, minTread)`,
`patternFill(polygon, pattern)` for pavers, decking, and tile.

## 2. LOD levels
| LOD | Meaning | Example (wall) |
|---|---|---|
| `massing` | One solid per layer, no individual members. Fast. Still produces quantities by area or volume | wall = box with layers; BOM gives an estimated stud count |
| `framing` | Every structural member and sheet. Fasteners implicit | studs, plates, headers, sheathing sheets, drywall sheets |
| `full` | framing + trim, finishes as parts, fasteners instanced (optional) | adds baseboard, casing, screws rendered |

## 3. Assembly catalog (v1)

Every type lists: **params** (TS shape; all lengths in mm), **generates** (role key patterns), and **checks** (diagnostics).
Defaults shown in imperial for readability.

### 3.1 `wall` (stud-framed)
```ts
interface WallParams {
  path: { start: Vec2; end: Vec2; bulge?: number };   // centerline of the framing layer, level-local
  height: Mm;                                         // plate-to-plate (default 97-1/8")
  baseOffset: Mm;                                     // from level elevation (default 0)
  justification: 'center' | 'interior' | 'exterior';
  framing: {
    studItem: string;            // 'lumber.spf.2x4' | '...2x6'
    spacing: Mm;                 // 16" O.C.
    layoutFrom: 'start' | 'end';
    plates: { bottom: 1; top: 1 | 2; bottomItem?: string /* PT for slab */; };
    corners: 'three-stud' | 'california' | 'ladder';
    blocking?: { rows: number[] /* heights */; item?: string };  // fire/backer blocking
    fireblockAt?: Mm;
  };
  layers: WallLayer[];           // ordered exterior → interior, excluding the framing core
  openings: Id[];                // hosted opening assemblies (relation 'hosts')
}
interface WallLayer { kind: 'sheathing' | 'wrb' | 'siding' | 'drywall' | 'insulation' | 'furring' | 'brickVeneer' | 'paint';
  catalogItemId: string; side: 'exterior' | 'interior'; orientation?: 'vertical' | 'horizontal'; stagger?: boolean;
  fastening?: FasteningSpec; finish?: FinishRef[] }
```
- **Generates:** `plates/bottom/<i>`, `plates/top/<n>/<i>` (split at max stock length with staggered splices),
  `studs/field/<grid>`, `studs/corner/<start|end>/<k>`, `studs/intersection/<wallId>/<k>`, `opening:<id>/king/<l|r>`,
  `opening:<id>/jack/<l|r>/<k>`, `opening:<id>/header/<k>`, `opening:<id>/sill`, `opening:<id>/cripple/<top|bottom>/<grid>`,
  `blocking/<row>/<bay>`, `layer:<idx>/sheet/<row>/<col>`, `layer:<idx>/course/<n>/<seg>` (siding).
- **Checks:** opening overlaps, opening beyond wall, header undersized for span (header span table), stud length exceeds stock, wall height vs. level height.
- **Joins:** corners are resolved from `joins` relations. The wall at the "through" end owns the corner studs.

### 3.2 `opening` (hosted on a wall)
```ts
interface OpeningParams { kind: 'door' | 'window' | 'passthrough'; fixtureItemId?: string;
  offset: Mm /* along wall from start to RO center */; sillHeight: Mm; roughWidth: Mm; roughHeight: Mm;
  header: { item: string; plies: number; flat?: boolean }; trim?: { casingItem?: string; stoolItem?: string; apronItem?: string };
  swing?: 'left' | 'right'; side?: 'interior' | 'exterior' }
```
- The opening's framing members are emitted **by the host wall's generator** (keys above). The opening itself generates `fixture`
  (door or window unit), `trim/<side>/casing/<head|left|right>`, `trim/stool`, and `trim/apron`.
- **Checks:** egress size (bedroom windows), header bearing (jack count).

### 3.3 `floor` (framed)
```ts
interface FloorParams { outline: Polygon2; joistItem: string; spacing: Mm; direction: Radians;
  rim: { item: string }; blocking: 'none' | 'midspan' | 'rows'; blockingRows?: Mm[];
  beams?: { line: [Vec2, Vec2]; item: string; plies: number }[];
  subfloor: { item: string; glued: boolean; stagger: boolean }; openings?: Polygon2[] /* stairwells */;
  bearing: 'sill' | 'ledger' | 'beam'; hangers?: string }
```
- **Generates:** `rim/<edge>/<i>`, `joists/<grid>` (split over beams `joists/<grid>/<span>`), `blocking/<row>/<bay>`,
  `hangers/<grid>/<end>`, `subfloor/sheet/<row>/<col>`, `header/<openingIdx>/<k>`, `trimmer/<openingIdx>/<side>`.
- **Checks:** joist span vs. span table (species, grade, size, spacing, 40 psf live / 10 psf dead default).

### 3.4 `slab` (concrete on grade)
```ts
interface SlabParams { outline: Polygon2; thickness: Mm; thickenedEdge?: { width: Mm; depth: Mm };
  base: { item: string; thickness: Mm }[];   // gravel, sand
  vaporBarrier?: string; reinforcement: { kind: 'none' | 'mesh' | 'rebarGrid'; item?: string; spacing?: Mm; chairs?: string };
  forms?: { item: string; stakeItem: string; stakeSpacing: Mm }; concreteItem: string; finish: 'broom' | 'trowel' | 'exposed' | 'stamped' }
```
- **Generates:** `concrete` (bulk, volume computed from the solid), `base/<i>` (bulk), `vapor` (coverage), `rebar/<dir>/<i>`
  (linear, with lap splices) or `mesh/sheet/<r>/<c>`, `forms/<edge>/<i>`, `stakes/<edge>/<i>`, `chairs` (count).

### 3.5 `roof`
```ts
interface RoofParams {
  form: 'gable' | 'hip' | 'shed' | 'gambrel' | 'custom';
  footprint: Polygon2;              // wall top-plate outline; first edge is the eave reference
  pitch: number | number[];         // rise per 12 (e.g. 6) — per-edge for hip/custom
  overhang: { eave: Mm; rake: Mm };
  framing: { kind: 'rafters'; rafterItem: string; spacing: Mm; ridgeItem: string; ceilingJoists?: string; collarTies?: boolean }
         | { kind: 'trusses'; trussItem?: string /* generic */; spacing: Mm; heelHeight: Mm };
  sheathing: { item: string }; underlayment: { item: string; iceAndWater?: { item: string; width: Mm } };
  roofing: { item: string /* shingle bundle, metal panel */; exposure?: Mm; starter?: string; ridgeCap?: string };
  dripEdge?: string; fascia?: { item: string }; soffit?: { item: string; vented: boolean }; ridgeVent?: string;
}
```
- **Generates:** `ridge/<i>`, `rafters/<side>/<grid>` (with `birdsmouth` and plumb cut ops), `hips/<k>`, `jacks/<hip>/<grid>`,
  `trusses/<grid>`, `ceilingJoists/<grid>`, `sheathing/<plane>/<row>/<col>`, `underlayment/<plane>` (coverage → rolls),
  `roofing/<plane>` (coverage → bundles/squares, counted not modeled at framing LOD; courses modeled at full LOD),
  `dripEdge/<edge>/<i>`, `fascia/<edge>/<i>`, `soffit/<edge>/<i>`.
- **Checks:** rafter span vs. table, low-slope roofing below its minimum pitch.

### 3.6 `stair`
```ts
interface StairParams { kind: 'straight' | 'L' | 'U'; start: Vec2; direction: Radians; width: Mm;
  totalRise: Mm; maxRiser: Mm /* 7-3/4" */; minTread: Mm /* 10" */; nosing: Mm;
  stringer: { item: string /* 2x12 */; count: number | 'auto' /* max 16" O.C. */ };
  tread: { item: string }; riser?: { item: string } | null; landing?: { depth: Mm; at: number };
  railing?: Id /* railing assembly */; bottomCondition: 'slab' | 'grade' | 'landingPad' }
```
- Computes riser count = `ceil(totalRise / maxRiser)`, then uniform riser height and run.
- **Generates:** `stringers/<k>` (sheet-like cut profile from linear stock: the `outline` op on a linear part becomes
  `dims.kind='sheet'` with the stock reference retained), `treads/<n>/<board>`, `risers/<n>`, `landing/...`, `kicker`.
- **Checks:** riser/tread code (IRC R311.7 defaults, configurable), headroom, uniformity.

### 3.7 `deck`
```ts
interface DeckParams {
  outline: Polygon2;               // deck surface outline, assembly-local
  height: Mm;                      // top of decking above grade at attachment
  attachment: { kind: 'ledger'; hostWallId?: Id; edgeIndex: number; ledgerItem: string; fastener: string; flashing?: string }
            | { kind: 'freestanding' };
  joists: { item: string; spacing: Mm; direction: 'perpendicularToLedger' | Radians; cantilever: Mm;
            hangers: string; blocking: 'midspan' | 'none'; tape?: string };
  beams: { item: string; plies: number; offsetFromEdge: Mm /* setback for cantilever */; count: number | 'auto' };
  posts: { item: string /* 6x6 PT */; maxSpacing: Mm; base: string /* post base */; capItem?: string };
  footings: { kind: 'sonotube' | 'precast' | 'helical'; diameter: Mm; depth: Mm /* frost */; concreteItem: string; gravelBase?: Mm };
  decking: { item: string; gap: Mm; pattern: 'parallel' | 'diagonal45' | 'pictureFrame' | 'herringbone';
             boardDirection?: Radians; fastening: { kind: 'screws' | 'hiddenClips'; item: string; perJoistCrossing: number };
             breakerBoards?: boolean; overhang: Mm };
  fascia?: { item: string }; skirt?: { item: string } | null;
  stairs?: Id[]; railings?: Id[];
}
```
- **Generates:** `ledger/<i>`, `ledgerFasteners` (implicit, pattern per IRC table), `footings/<b>/<p>` (bulk concrete + tube),
  `posts/<b>/<p>` (cut to terrain: length = beamBottom − terrain(z) at post + embed), `postBases/<b>/<p>`, `beams/<b>/ply/<k>/<seg>`,
  `joists/<grid>`, `rim/<edge>/<i>`, `hangers/<grid>`, `blocking/<grid>`, `decking/<row>/<seg>` (stock-length splices staggered over
  joists, with end cuts clipped to outline via `cutPlane` ops), `fascia/<edge>/<i>`.
- **Checks:** joist span and cantilever (≤ ¼ span), beam span per post spacing, post height, footing below frost depth,
  ledger attached to a wall that has a rim joist (warning only).

### 3.8 `railing`
```ts
interface RailingParams { path: Polyline2; height: Mm /* 36" */; postItem: string; postSpacing: Mm /* 6' max */;
  topRail: string; bottomRail?: string; infill: { kind: 'balusters'; item: string; maxGap: Mm /* 4" sphere rule */ }
  | { kind: 'cable'; item: string; spacing: Mm } | { kind: 'panel'; item: string }; mount: 'surface' | 'fascia' | 'inline';
  hostId?: Id /* deck or stair */ }
```

### 3.9 `patio` (pavers, flagstone, or poured)
```ts
interface PatioParams { outline: Polygon2; surface:
  | { kind: 'pavers'; item: string; pattern: 'runningBond' | 'herringbone45' | 'herringbone90' | 'basketweave' | 'stack' | 'random';
      jointWidth: Mm; borderCourse?: { item: string; rows: number }; patternAngle: Radians; patternOrigin?: Vec2 }
  | { kind: 'slab'; slabParams: Omit<SlabParams, 'outline'> }
  | { kind: 'flagstone'; item: string; jointMaterial: string };
  base: { item: string; thickness: Mm }[];         // e.g. 4" compacted gravel + 1" bedding sand
  geotextile?: string; edgeRestraint?: { item: string; spikeItem: string; spikeSpacing: Mm };
  jointSand?: string; slope: { direction: Radians; percent: number /* 2% */ } }
```
- **Generates:** `pavers/<i>` (full units as instanced `unit` parts) and `pavers/cut/<i>` (`cutUnit` with clipped outline),
  `border/<i>`, `base/<k>` (bulk, volume = area × thickness × compaction factor), `geotextile` (coverage), `edge/<i>`, `spikes`,
  `jointSand` (bulk from joint volume), plus `excavation` (bulk, reported as removed soil and not purchased).

### 3.10 `masonryWall` (brick, CMU, stone)
```ts
interface MasonryWallParams { path: Polyline2; height: Mm; unitItem: string; bond: 'running' | 'stack' | 'flemish' | 'english' | 'commonHeader6';
  mortarJoint: Mm /* 3/8" */; mortarItem: string; startCourseElevation: Mm;
  reinforcement?: { verticalItem?: string; verticalSpacing?: Mm; horizontalJointEvery?: number; jointReinforcementItem?: string; groutItem?: string; groutFill: 'none' | 'reinforcedCells' | 'all' };
  cap?: { item: string; overhang: Mm }; footing?: Id /* footing assembly */; corners: 'interlock' | 'butt' }
```
- **Generates:** `course/<n>/unit/<i>` (full units), `course/<n>/cut/<i>` (half or cut units), `course/<n>/bondBeam`, `rebar/<k>`,
  `jointReinf/<n>`, `mortar` (bulk, computed from joint volume, converted to bags), `grout` (bulk), `cap/<i>`.
- At `massing` LOD, units are counted by area (units/sq ft) without individual placement.

### 3.11 `retainingWall` (segmental)
Like `masonryWall`, plus `setbackPerCourse`, `buriedCourses`, `drainage { aggregateItem, width, pipeItem }`, and
`geogrid { item, everyNCourses, embedLength }`. **Checks:** height above which an engineer is required (default 4 ft, configurable).

### 3.12 `fence`
```ts
interface FenceParams { path: Polyline2; height: Mm; style: 'privacy' | 'picket' | 'shadowbox' | 'horizontal' | 'splitRail' | 'panel';
  postItem: string; postSpacing: Mm; postEmbed: Mm; postSetting: { kind: 'concrete'; item: string; holeDiameter: Mm } | { kind: 'gravel' } | { kind: 'spike' };
  rails: { item: string; count: number }; pickets?: { item: string; gap: Mm; topProfile: 'flat' | 'dogEar' | 'gothic' };
  panels?: { item: string }; gates?: { at: Mm; width: Mm; hardwareItems: string[] }[]; followTerrain: 'stepped' | 'racked' }
```

### 3.13 `foundation` (footing, stem wall, piers)
`kind: 'stripFooting' | 'stemWall' | 'pier' | 'monolithic'`, with outline/path, dimensions, rebar, forms, anchor bolts (`anchorBolts` with spacing).

### 3.14 `pool` (see `site-and-landscape.md` §6 for the details)

### 3.15 Site/yard assemblies
`yardZone` (lawn, bed, mulch, gravel), `path` (walkway/driveway: surface + base), `tree`/`plant`, `gradingPad`, `edging`,
`irrigation` (C). See `site-and-landscape.md`.

### 3.16 Interior and finish assemblies
- `ceiling` (drywall on joists/furring, with optional texture), `trimRun` (baseboard, crown, chair rail along wall faces, mitered at
  corners), `flooring` (outline, product, pattern, underlayment, transitions), `tile` (surface ref, tile item, pattern, grout,
  backer board, thinset), `paint` (surface refs, product, coats → gallons), `cabinetRun` (catalog fixtures in sequence + countertop sheet).
- Finishes applied directly to a face of a part or a wall layer use `FinishRef` (no assembly needed). Quantity comes from surface area.

## 4. Manual parts tooling
These are not assemblies, but they share helpers:
- **Place Part:** choose a catalog item and variant, then click two points (linear) or a polygon (sheet), or click once (unit).
- **Cut / Op tools:** miter, bevel, notch, hole, trim-to-plane (cut a board against a face), "trim/extend to".
- **Array:** linear (count/spacing), along a path, polar. "Layout on center" uses the same `layoutOnCenter` helper.

## 5. Adding a new assembly type: checklist
1. Folder `packages/assemblies/src/<type>/` with params (zod), defaults, generate, README (role keys), tests.
2. Golden test: canonical params → snapshot of `{roleKey, catalogItemId, dims, rounded transform}` + BOM summary.
3. Determinism test (run twice, compare deep-equal) and the property "no part has NaN or a zero-length dim".
4. UI: register a creation tool in `apps/desktop/src/tools/` and a property-panel schema (auto-generated from zod via `zod-to-form` metadata).
5. Docs: add a section to this file.

## 6. As built (P5-01, P5-03, P5-04, P5-05)

- **Framework** (`packages/assemblies`): `AssemblyRegistry`, `AssemblyDefinition` (as in §1; a definition's `paramsSchema` also fills in defaults) and `AssemblyEngine.resolve(doc, catalog, {lod, mode, site})`, which returns *all* parts of the project, hand-placed and generated, plus the diagnostics. Per assembly: migrate params (`migrations[from]` turn version `n` into `n+1`; params from a newer version are refused), validate, `generate`, apply overrides, put the parts in the world (host, level elevation, `placement`). Generated part ids are `<assemblyId>#<roleKey>`; the same ids the selection code already understands.
- **Ordering and caching:** assemblies are generated dependencies-first (host, relations and `dependencies()` feed `DependencyGraph`; a loop is reported as `DEPENDENCY_CYCLE` and its members generate without their dependencies). An assembly is generated again only when its inputs changed (params, overrides, relations, host, lod, name, phase), its dependencies were regenerated, or the catalog, settings or site changed. Moving an assembly (`placement`) only re-places its parts. A generator that throws, or params that no longer validate, give `ASSEMBLY_GENERATE_FAILED` / `ASSEMBLY_PARAMS_INVALID` and the **last good parts are kept** (marked stale).
- **Overrides** (suppress, material, nudge, dims, extra cuts, finish, phase) apply after generation. An override whose role key is gone is reported (`ORPHANED_OVERRIDE`), kept in the document, and can be moved with `assembly.retargetOverride`. Overrides are not copied into `orphanedOverrides`: that field stays empty, because the list is cheap to recompute and cannot go stale.
- **Owned add-ons** (`part.ownerAssemblyId`) are composed with the assembly's world frame, so they move with it and are not regenerated.
- **Explode:** `explodeCommand(doc, id, output, newId)` builds an `assembly.explode` command: every generated part (overrides baked in) becomes an explicit part at its world transform, owned add-ons become free, relations to the assembly are dropped, the assembly is removed. Refused while another assembly is built on it. One undo step.
- **Helpers** (`lib/`): `layoutOnCenter` (96" at 16" O.C. gives 7), `gridIndex`, `placeLinear`, `boardRuns` (parallel boards clipped to a region), `fillSheets`, `splitRun`, `splitAtSupports`, `stairCalc` (30" rise: 4 risers of 7-1/2", 3 treads), span tables in `data/span-tables/*.json`. The deck-joist table cites IRC 2021 R507.6 and is marked `"verified": false`: the numbers were typed in without access to the code book, so treat span warnings as advisory until someone checks them.
- **Generators:** `slab`, `footing` (pier, strip) and `deck`; role keys are in each folder's README. Concrete, base and vapor barrier are measured but not drawn yet (bulk and coverage have no shape).
- **Not done yet:** the regeneration scheduler's worker dispatch and preview-while-dragging, and the viewport edit handles (P5-02); both need the creation tools of P5-10. Today generation runs on the main thread, cached per assembly; the reference 12' × 16' deck (about 150 parts) is well inside a frame.

## 7. As built (P5-06 to P5-10)

- **Generators:** `stair` (straight; riser count from `stairCalc`; stringers, treads, optional risers and kicker), `railing` (posts, rails, balusters or cable, 4" sphere rule; stands on a deck by being hosted on it), `fence` (privacy, picket, shadowbox, prefab panels; posts cut to the terrain; gates; stepped or racked), `patio` (pavers in running bond, stack, herringbone 90/45, basketweave or random, with cut pavers clipped to the outline, a border course, base layers, fabric, edge restraint, joint sand; or a slab). Role keys are in each folder's README.
- **Drawing them** (`tools/assembly-tool.ts`, toolbar group Deck · Stairs · Railing · Fence · Patio · Slab · Footing): a deck, slab or patio takes two corners or a typed `width,depth`; a fence or railing takes points along its path (Enter finishes) or typed lengths; stairs take the foot and the direction; a footing takes a click. The new assembly is placed at its first corner, so moving it moves everything, and it is selected. With a deck selected, a railing is hosted on it at the deck surface and stairs take their rise from the deck's height. Only rectangles can be drawn; other outlines are set by editing the params (an L-shaped outline is valid, there is no editor for it yet).
- **Parameters panel** (`panels/ParamsForm.tsx`): built from the generator's own zod schema (`params-model.ts` walks the schema beside the values): lengths in the project's units, angles in degrees, switches, choices (enums and the `kind` of a union such as ledger or freestanding), catalog item ids. A rectangle outline shows Width and Depth. Each edit is an `assembly.updateParams` command (one undo step). Lists and shapes (paths, gates, base layers) have no editor yet.
- **Generated parts:** selecting one shows its role key and material; it can be hidden (an override that leaves it out of the lists) or given another material; the assembly lists its edits (those that no longer match a part are marked) with Reset for each, and **Explode into parts** turns the assembly into ordinary parts as one undo step.
- Not done: P5-11 (drawing fasteners as instances) and P5-12 (the expanded simple-deck example: its stored params use the older sketch of the deck parameters in §3.7 and need rewriting to the schema in `deck/params.ts`), landings and L/U stairs, split-rail and horizontal fences.

## 8. As built (P5-11, P5-12, P6-05, P6-07, P6-08)

- **Fasteners in the viewport** (`geometry/src/fasteners.ts`, View ▸ Fasteners): fastening rules are also drawn, as `unit` parts standing on the top face of the part they belong to (`<part id>~f<rule>.<n>`), so they batch and instance like any other unit. Modes: off, selected parts (and what is selected through an assembly or group), or all (at most 20,000). Display only: the material list counts from the rules. Picking a fastener picks the part (`baseIdOf`). Not done: near-camera culling.
- **Terrain** reaches the generators: `AppController.parts()` and the material-list worker give the engine a `TerrainQuery` built from `site.terrain` (flat, plane or TIN), so deck posts and fence posts follow the ground. Golden: a deck on a plane that falls 5% has posts of different lengths.
- **`yardZone`** and **`path`** generators (READMEs in their folders). Golden: a 200 sq ft mulch bed at 3" is 1.85 cu yd; a 3' × 40' paver walkway is covered to within the joints.
- **`examples/simple-deck.project.json`** is rewritten to the parameters in this document's generators (the old sketch used different names): the deck, stairs (foot beyond the far edge, climbing back to the deck), railing on the deck, paver landing pad, mulch bed and the hand-placed add-on. `simple-deck.expected-bom.json` is written by `packages/bom/src/simple-deck.test.ts` (`HOMECAD_WRITE_EXAMPLES=1`); the test requires no generator warnings or errors and checks cost within 2% and the same lines.

## 9. As built (P7-02 to P7-06, P7-08)
- **`wall`**, **`opening`**, **`floor`**, **`foundation`** (READMEs in each folder). A wall's framing is worked out from its own parameters plus the *parameters* of the openings built on it (`GenContext.hosted`): the wall does not read the openings' output, so there is no dependency loop, and changing an opening regenerates its wall. Openings sit in the wall's frame (the engine composes the host's frame automatically), so their fixtures and trim follow the wall.
- **Corners are parameters, not a search:** `ends` says whether each end is free, through or butt, and `tees` where other walls end on this one. `joinWalls` computes them from wall lines, and the drawing tool writes them (and the `joins` relations) when walls are drawn or one is drawn against an existing wall. Because the keys name the corner (`studs/corner/start/0`), lengthening a wall keeps them.
- **Drawing** (toolbar: Wall, Door, Window, Floor, Foundation): walls are clicked or typed point by point (counter-clockwise, so the inside is on the left); clicking the start again closes the room; Enter finishes an open run. A door or window is placed by clicking a wall (rejected too near its end). New command `assembly.setRelations`.
- Header sizes use `data-span-tables/irc-headers.json`, an approximate two-ply table typed in without the code book (`"verified": false`).
- Not done yet: levels and per-level visibility (P7-01), the roof (P7-07), stairs through floors, ceilings and headroom (P7-09), the small-house example (P7-10), a wall property panel beyond the generic Parameters form, curved walls.

## 10. As built (P7-01, P7-07, P7-09, P7-10)
- **Levels** (`LevelsPanel`, in the Project tab): add a building and levels, edit a level's name, floor elevation, floor-to-floor and wall height, hide or show it, delete it (not while something stands on it: `level.delete` refuses). Choosing a level makes it *active*: the working plane moves to its elevation, new walls, floors and foundations are built on it (their `host` is the level, so the assembly's own z stays 0), the Plan tab follows it, and a new wall takes the level's wall height. New commands: `level.update`, `level.delete`, `structure.update`, `structure.delete`.
- **`roof`** (gable, shed, hip), **`ceiling`**: READMEs in their folders. Shingle starter and ridge cap are sold by length, so the roof asks for them as a length in mm written as an area; the material list's coverage code reads a variant's `yield.length` for those.
- **Sheets laid sideways:** a sheet part's `grainAngle` (0 = its grain runs along its own x) is now honoured in the takeoff: such a piece is nested turned, so a whole roof sheet is one sheet of stock and not "does not fit". Roof sheathing and horizontally laid wall sheathing set it.
- **Stairs through a floor:** `headroom: { openingEdge, floorThickness }` on a stair reports `STAIR_HEADROOM` when the clear height under the floor above, where its opening begins, is under 80".
- **`examples/small-house.project.json`** (one-story 30' × 24' house on a 100' × 120' lot with setbacks, stem wall and footing, framed floor with a beam, four walls with a door and windows, ceiling joists, ceiling, 6:12 gable roof, and a back deck with railing) is built by `packages/assemblies/src/small-house.test.ts` with the commands the app uses; `small-house.expected-bom.json` by `packages/bom/src/small-house.test.ts` (cost within 2%, no errors, nothing unplaceable). The assemblies test also checks that nothing is an error or a warning, that the house stands inside its setbacks, that its top is at the ridge height, and that resolving it takes well under 5 s. The orbit frame rate on real hardware has not been measured.
- Not done: trusses, stairs drawn into the floor's stairwell automatically, a ceiling tool, partition walls and rooms (walls and openings can be drawn; interior partitions use the same tool).

## 7. As built (P10)
`masonryWall`, `retainingWall` and `pool` are in `packages/assemblies/src/<type>/` with READMEs that list their role keys, checks and what is not built. Shared layout: `lib/masonry.ts` (bonds as a pattern clipped to the run, `cutGap`, `courseCount`) and `lib/pool.ts` (depth profile, slice widths, volumes). Draw tools: *Masonry wall*, *Retaining wall* (two clicks; the exposed face is on the right as you draw) and *Pool* (two corners); a pool's Properties show **Add a paver patio round it**.

## 8. As built (P11)
- **Surfaces:** a generator may return `surfaces` (see `GeneratedSurface`): a flat region with a frame whose z is the face's normal, out of the face, and holes for openings. Walls offer `interior` and `exterior` (at the outside of the last layer), floors `top`, ceilings `bottom`. The engine returns `ResolvedSurface`s (`id` is `assemblyId#surface`, with a world frame and area) and gives a finish assembly the surfaces of the assemblies it points at, so it regenerates when they change. A reference to `wall#interior` also takes `wall#interior/0`, `/1` (a face an opening split in two).
- **Finish assemblies** (`paint`, `flooring`, `tile`, `trimRun`) have `surfaces: string[]` and nothing else to place. A reference whose assembly is gone is the warning `FINISH_SURFACE_MISSING`.
- **Quantities:** paint is `coverage` area × coats ÷ the item's default coats (the material list multiplies by that default). Flooring is coverage; tile is units, cut units, thinset and grout (bulk) and optional cement-board sheets; trim is `linear` parts with mitres at corners.
- **Cabinets:** `cabinetRun` fills a run with the widest cabinets that fit and warns how much is left over.
- **Looks:** `apps/desktop/src/viewport/materials.ts` maps catalog ids to nine procedural detail textures; the viewport's *Realistic* button wraps them by world position and turns on sun shadows.

## Deck hardware (as built)
Everything that holds a deck together is a line in the material list, counted from the model. The schedules below are typical installation schedules; the manufacturer's sheet for the exact connector you buy has the final say, and local code governs.

| Where | Hardware | Count |
|---|---|---|
| Footing (pier) | 1/2" J-bolt anchor cast into the concrete, with a nut and a washer | 1 each per post |
| Post base (adjustable, ABU66-type) | hanger nails 10d x 1-1/2" into the post | 12 per base |
| Beam on post | post cap sized for the plies of the beam (6x6) | 1 per post; 12 nails each |
| Joist on beam | hurricane tie (H2.5A-type) | 1 per joist per beam; 10 nails each |
| Joist at a ledger | joist hanger sized to the joist | 1 per joist; 10 nails each |
| Ledger to house | 5" structural ledger screws, 2 per 16", Z-flashing | by length |
| Rim joist to joist ends | #10 x 3" structural screws | 3 per joist |
| Blocking | 16d galvanized nails | 4 per block |
| Beam plies | 16d galvanized nails, two rows at 16" | by length |
| Joist tops | joist protection tape | by length |
| Decking, wood | deck screws #9 x 2-1/2" | 2 per joist crossing |
| Decking, composite (grooved) | hidden clips in the grooves | 1 per board per joist crossing; start clips on the outer boards |
| Picture-frame border, fascia | #10 x 2-1/2" composite face screws, a plug in every hole | 2 per joist crossing; fascia every 16", top and bottom |
| Guard post | two 1/2" x 6" hex bolts through the post and the inside face of the outermost joist, per member the post is against (corner posts are bolted to both) | 2 per face |
| Guard rails | 3" deck screws, 2 at each end of every rail; 2" screws, 2 at each end of every baluster | by rail and baluster |
| Stair stringer to rim | LSC-type connector, 8 SD9 x 1-1/2" screws | 1 per stringer |
| Stair stringer foot | 2 structural screws into the kicker; kicker anchored to the pad with concrete screws | per stringer; per 16" of kicker |
| Stair treads, risers | 2 screws into every stringer (composite treads: composite screws and plugs) | per board |
| Stair handrail | posts bolted to the outside of each outer stringer, two 1/2" bolts through solid board under the notches; a 2x2 graspable rail at 36" | per post |

Not modelled: construction adhesive, sealants, touch-up for cut ends of treated lumber, post-to-guard blocking between joists, drip cap flashing at the ledger beyond the Z-flashing, and decking notches around the guard posts.
