import type {
  Assembly,
  Diagnostic,
  FasteningSpec,
  FinishRef,
  Lod,
  PartDims,
  PartOp,
  Polygon2,
  ProjectDocument,
  ProjectSettings,
  RoleKey,
  Transform,
  Vec2,
  Vec3,
} from '@homecad/core';
import type { CatalogItem } from '@homecad/core';
import type { z } from 'zod';

/** Lengths are millimetres, angles radians, Z up (ADR-0003). */
export type Mm = number;

/** What a generator may ask about the site. Flat ground until the site package (P6) provides terrain. */
export interface SiteQuery {
  /** Ground height at a world point, mm. */
  elevationAt(x: number, y: number): number;
}
export const FLAT_SITE: SiteQuery = { elevationAt: () => 0 };

/** Where a generator looks things up. */
export interface CatalogLookup {
  get(id: string): CatalogItem | undefined;
}

/** A part of another assembly, as a dependent generator sees it. */
export interface PartLite {
  readonly roleKey: RoleKey;
  readonly catalogItemId: string;
  /** In the other assembly's own frame. */
  readonly transform: Transform;
  readonly dims: PartDims;
}

export interface DependencyInfo {
  readonly assemblyId: string;
  readonly type: Assembly['type'];
  readonly params: unknown;
  readonly parts: readonly PartLite[];
  readonly footprint?: Polygon2;
  /** The faces the other assembly offers finishes, in its own frame. */
  readonly surfaces?: readonly GeneratedSurface[];
  /** The other assembly's frame in the world. */
  readonly world: Transform;
}

/** An assembly built on this one (an opening in a wall): its parameters, so the host can frame round it. */
export interface HostedInfo {
  readonly assemblyId: string;
  readonly type: Assembly['type'];
  readonly params: Record<string, unknown>;
  readonly placement: Transform;
}

export interface GenContext {
  readonly assemblyId: string;
  readonly lod: Lod;
  readonly catalog: CatalogLookup;
  readonly deps: Readonly<Record<string, DependencyInfo>>;
  /** Assemblies hosted on this one, by id. Their output is not read (no dependency loop), only their parameters. */
  readonly hosted: readonly HostedInfo[];
  /** The parameters (never the output) of the assemblies named by the definition's `peers`: a corner's two walls read each other this way without a dependency loop. */
  readonly peers?: Readonly<
    Record<string, { readonly type: Assembly['type']; readonly params: unknown }>
  >;
  readonly site: SiteQuery;
  readonly settings: ProjectSettings;
  /** The assembly's frame in the world (host, level elevation and placement), so a generator can ask the site about its own points. */
  readonly world: Transform;
  /** `preview` may skip fasteners and cuts to keep up with a drag. */
  readonly mode: 'full' | 'preview';
  /** Resolves the phase an assembly was created in, for generators that care (rare). */
  readonly phaseOf: (id: string) => string | undefined;
}

export interface DefaultsContext {
  readonly settings: ProjectSettings;
  readonly catalog: CatalogLookup;
}

export interface GeneratedPart {
  readonly roleKey: RoleKey;
  readonly catalogItemId: string;
  readonly variantId?: string;
  /** In the assembly's own frame. */
  readonly transform: Transform;
  readonly dims: PartDims;
  readonly ops?: readonly PartOp[];
  readonly fastening?: FasteningSpec;
  readonly finish?: readonly FinishRef[];
  /** Which visibility layer the part belongs to: `framing`, `sheathing`, `finish`… */
  readonly layer?: string;
  /** The phase this part was built in, when it is not the assembly's own (new framing in an existing wall). */
  readonly phaseCreatedId?: string;
  /** The phase that takes this part down (the stud a new opening removes). */
  readonly phaseDemolishedId?: string | null;
}

/**
 * A face that a finish can go on (paint, tile, flooring, trim): a flat region with a normal. The plane's own frame has x and y
 * across the face and z along its normal, pointing out of the face into the room (or the air); `outline` is in that frame and
 * its holes are the openings. `transform` takes the plane's frame into the assembly's own.
 */
export interface GeneratedSurface {
  /** Unique within the assembly: `wall/interior`, `floor/top`. */
  readonly id: string;
  readonly outline: Polygon2;
  readonly transform: Transform;
  /** What it is, in words: "Interior face", "Floor". */
  readonly label?: string;
  readonly kind?: 'wall' | 'floor' | 'ceiling' | 'other';
  readonly side?: 'interior' | 'exterior' | 'top' | 'bottom';
}

export interface GenResult {
  readonly parts: readonly GeneratedPart[];
  readonly surfaces?: readonly GeneratedSurface[];
  readonly diagnostics: readonly Diagnostic[];
}

export interface EditHandle {
  readonly id: string;
  readonly label: string;
  /** In the assembly's frame. */
  readonly position: Vec3;
}

/** Turns the params of one version into the next. */
export interface ParamMigration {
  readonly from: number;
  migrate(params: Record<string, unknown>): Record<string, unknown>;
}

export interface AssemblyDefinition<P = unknown> {
  readonly type: Assembly['type'];
  /** The current `typeVersion`. */
  readonly version: number;
  /** Validates the params and fills in defaults. */
  readonly paramsSchema: z.ZodType<P, unknown>;
  readonly migrations: readonly ParamMigration[];
  /** Params for a new assembly of this type, from the project's settings. */
  defaults(ctx: DefaultsContext): P;
  /** Other assemblies whose output this one reads (besides its host and relations). */
  dependencies?(assembly: Assembly, doc: ProjectDocument): readonly string[];
  /** Assemblies whose *parameters* this one reads (so it is rebuilt when they change) but not their output: no loop is possible. */
  peers?(assembly: Assembly, doc: ProjectDocument): readonly string[];
  /** Pure and deterministic: no clock, no randomness. */
  generate(params: P, ctx: GenContext): GenResult;
  handles?(params: P): readonly EditHandle[];
  applyHandle?(params: P, handleId: string, to: Vec3): P;
  /** The outline on the ground, for the plan view and for clipping. */
  footprint?(params: P): Polygon2 | undefined;
}

export type { Vec2 };
