import { groundOffset, liftResult } from './lib/ground';
import { withHardwareModels } from './hardware-draw';
import {
  composeTransforms,
  DependencyGraph,
  TRANSFORM_IDENTITY,
  transformPoint,
  type Assembly,
  type CatalogItem,
  type Diagnostic,
  type Lod,
  type Part,
  type ProjectDocument,
  type Transform,
} from '@homecad/core';
import { PartsDerivation, polygonArea, resolvePart, type ResolvedPart } from '@homecad/geometry';
import { applyOverride, orphanedKeys, type FinalPart } from './overrides';
import type { AssemblyRegistry } from './registry';
import {
  FLAT_SITE,
  type CatalogLookup,
  type DependencyInfo,
  type GeneratedSurface,
  type GenContext,
  type GenResult,
  type SiteQuery,
} from './types';
import { migrateParams } from './migrate';

export interface EngineOptions {
  readonly lod?: Lod;
  readonly mode?: 'full' | 'preview';
  readonly site?: SiteQuery;
}

/** What one assembly produced the last time it was generated. */
export interface AssemblyOutput {
  readonly assemblyId: string;
  /** Parts after overrides, in the assembly's frame. */
  readonly parts: readonly FinalPart[];
  readonly world: Transform;
  readonly diagnostics: readonly Diagnostic[];
  /** Where the assembly stands on the ground, in the world (for the plan, and for setback checks). */
  readonly footprint?: {
    readonly outer: ReadonlyArray<{ readonly x: number; readonly y: number }>;
  };
  /** The faces finishes can go on, in the assembly's frame. */
  readonly surfaces: readonly GeneratedSurface[];
  /** Override keys that no longer match a generated part. */
  readonly orphaned: readonly string[];
  /** `true` when this is the previous good result kept because the new one failed. */
  readonly stale: boolean;
}

/** A face a finish can go on, placed in the world. `id` is `${assemblyId}#${surface id}`. */
export interface ResolvedSurface {
  readonly id: string;
  readonly assemblyId: string;
  readonly surfaceId: string;
  readonly label: string;
  readonly kind: NonNullable<GeneratedSurface['kind']>;
  readonly side: GeneratedSurface['side'];
  readonly outline: GeneratedSurface['outline'];
  /** The face's frame in the world: z is its normal, out of the face. */
  readonly world: Transform;
  /** mm², openings taken out. */
  readonly area: number;
}

export interface EngineResult {
  readonly parts: ResolvedPart[];
  readonly diagnostics: Diagnostic[];
  readonly outputs: ReadonlyMap<string, AssemblyOutput>;
  readonly surfaces: ResolvedSurface[];
}

interface CacheEntry {
  readonly assembly: Assembly;
  readonly lod: Lod;
  readonly mode: string;
  readonly catalog: CatalogLookup;
  readonly settings: ProjectDocument['settings'];
  readonly site: SiteQuery;
  readonly worldKey: string;
  readonly depTokens: string;
  readonly token: number;
  readonly output: AssemblyOutput;
  readonly generated: GenResult;
  resolved: ResolvedPart[];
}

const MAX_HOPS = 32;

/** Everything about an assembly that can change what it generates. Moving it (`placement`) is not one: the parts just move. */
function sameInputs(a: Assembly, b: Assembly): boolean {
  return (
    a === b ||
    (a.type === b.type &&
      a.typeVersion === b.typeVersion &&
      a.params === b.params &&
      a.overrides === b.overrides &&
      a.relations === b.relations &&
      a.host === b.host &&
      a.lod === b.lod &&
      a.name === b.name &&
      a.optionId === b.optionId &&
      a.phaseCreatedId === b.phaseCreatedId &&
      a.phaseDemolishedId === b.phaseDemolishedId)
  );
}

/** The assembly's frame in the world: its host's frame (a level adds its elevation), then its own placement. */
export function worldTransformOf(doc: ProjectDocument, a: Assembly, hops = 0): Transform {
  if (hops > MAX_HOPS) return a.placement;
  let host: Transform = TRANSFORM_IDENTITY;
  if (a.host.kind === 'level') {
    const level = doc.levels[a.host.levelId];
    if (level)
      host = {
        position: { x: 0, y: 0, z: level.elevation },
        rotation: TRANSFORM_IDENTITY.rotation,
      };
  } else if (a.host.kind === 'assembly') {
    const other = doc.assemblies[a.host.assemblyId];
    if (other) host = worldTransformOf(doc, other, hops + 1);
  }
  return composeTransforms(host, a.placement);
}

/**
 * Turns every assembly in a document into parts (ADR-0004): migrate and validate the params, generate, apply overrides, put the
 * result in the world. Assemblies are generated dependencies-first. An assembly that is unchanged (same object, same inputs, same
 * dependencies) is not generated again, and one whose generator fails keeps its last good parts and reports the problem.
 */
export class AssemblyEngine {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly explicit = new PartsDerivation();
  private tokens = 0;
  private graph: { key: readonly unknown[]; graph: DependencyGraph } | undefined;
  private readonly ownedCache = new WeakMap<Part, { key: string; resolved: ResolvedPart }>();

  constructor(readonly registry: AssemblyRegistry) {}

  /** All parts of the document, hand-placed and generated, ready for meshing and for the material list. */
  resolve(doc: ProjectDocument, catalog: CatalogLookup, options: EngineOptions = {}): EngineResult {
    const lod = options.lod ?? 'framing';
    const mode = options.mode ?? 'full';
    const site = options.site ?? FLAT_SITE;
    const diagnostics: Diagnostic[] = [];
    const outputs = new Map<string, AssemblyOutput>();
    const resolved: ResolvedPart[] = [];

    const graph = this.graphFor(doc);
    diagnostics.push(...graph.diagnostics.filter((d) => d.severity !== 'info'));
    const cyclic = new Set(graph.findCycles().flatMap((c) => c.ids));
    for (const c of graph.findCycles())
      diagnostics.push({
        severity: 'error',
        code: 'DEPENDENCY_CYCLE',
        message: 'Assemblies depend on each other in a loop',
        relatedIds: c.ids,
      });

    const order = graph
      .regenerationOrder(Object.keys(doc.assemblies))
      .filter((id) => doc.assemblies[id]);
    const live = new Set<string>();
    for (const id of order) {
      const assembly = doc.assemblies[id]!;
      live.add(id);
      const entry = this.generateOne(doc, assembly, catalog, { lod, mode, site }, cyclic.has(id));
      outputs.set(id, entry.output);
      diagnostics.push(...entry.output.diagnostics);
      resolved.push(...entry.resolved);
    }
    for (const id of [...this.cache.keys()]) if (!live.has(id)) this.cache.delete(id);

    // hand-placed parts; add-ons owned by an assembly move with it
    const free: Record<string, Part> = {};
    const owned: Part[] = [];
    for (const p of Object.values(doc.parts)) {
      if (p.ownerAssemblyId && doc.assemblies[p.ownerAssemblyId]) owned.push(p);
      else free[p.id] = p;
    }
    resolved.push(...this.explicit.resolve({ parts: free }, (id) => catalog.get(id)));
    for (const p of owned) resolved.push(this.resolveOwned(doc, p, catalog));
    const surfaces: ResolvedSurface[] = [];
    for (const [assemblyId, out] of outputs)
      for (const sf of out.surfaces)
        surfaces.push({
          id: `${assemblyId}#${sf.id}`,
          assemblyId,
          surfaceId: sf.id,
          label: sf.label ?? sf.id,
          kind: sf.kind ?? 'other',
          side: sf.side,
          outline: sf.outline,
          world: composeTransforms(out.world, sf.transform),
          area: polygonArea(sf.outline),
        });
    return { parts: resolved, diagnostics, outputs, surfaces };
  }

  private graphFor(doc: ProjectDocument): DependencyGraph {
    const key = [doc.assemblies, doc.levels, doc.structures, doc.parts] as const;
    if (this.graph && this.graph.key.every((k, i) => k === key[i])) return this.graph.graph;
    const graph = DependencyGraph.build(doc, {
      declaredDependencies: (a, d) => this.registry.get(a.type)?.dependencies?.(a, d) ?? [],
    });
    this.graph = { key, graph };
    return graph;
  }

  private resolveOwned(doc: ProjectDocument, p: Part, catalog: CatalogLookup): ResolvedPart {
    const owner = doc.assemblies[p.ownerAssemblyId!]!;
    const world = worldTransformOf(doc, owner);
    const key = JSON.stringify(world) + (catalog.get(p.catalogItemId)?.id ?? '');
    const hit = this.ownedCache.get(p);
    if (hit && hit.key === key) return hit.resolved;
    const resolved = resolvePart(
      { ...p, transform: composeTransforms(world, p.transform) },
      catalog.get(p.catalogItemId),
    );
    this.ownedCache.set(p, { key, resolved });
    return resolved;
  }

  private generateOne(
    doc: ProjectDocument,
    assembly: Assembly,
    catalog: CatalogLookup,
    opts: { lod: Lod; mode: 'full' | 'preview'; site: SiteQuery },
    inCycle: boolean,
  ): CacheEntry {
    const def = this.registry.get(assembly.type);
    const world = worldTransformOf(doc, assembly);
    const worldKey = JSON.stringify(world);
    const lod = assembly.lod ?? opts.lod;
    const depIds = inCycle ? [] : this.depsOf(doc, assembly);
    const hosted = this.hostedOn(doc, assembly);
    const peerIds = (def?.peers?.(assembly, doc) ?? []).filter(
      (id) => id !== assembly.id && doc.assemblies[id],
    );
    const depTokens =
      peerIds.map((id) => `p${id}:${this.identity(doc.assemblies[id]!.params)}`).join(',') +
      '|' +
      depIds.map((d) => `${d}:${this.cache.get(d)?.token ?? 0}`).join('|') +
      '|h:' +
      hosted
        .map(
          (h) => `${h.assemblyId}:${this.identity(h.raw.params)}:${this.identity(h.raw.placement)}`,
        )
        .join(',');
    const prev = this.cache.get(assembly.id);
    if (
      prev &&
      sameInputs(prev.assembly, assembly) &&
      prev.lod === lod &&
      prev.mode === opts.mode &&
      prev.catalog === catalog &&
      prev.settings === doc.settings &&
      prev.site === opts.site &&
      prev.depTokens === depTokens &&
      !prev.output.stale
    ) {
      if (prev.worldKey === worldKey) return prev;
      // only moved: the parts are the same, the world changed
      const moved = this.finish(
        doc,
        assembly,
        catalog,
        prev.generated,
        prev.token,
        world,
        worldKey,
        depTokens,
        opts,
        lod,
        false,
        [],
      );
      this.cache.set(assembly.id, moved);
      return moved;
    }

    const problems: Diagnostic[] = [];
    let generated: GenResult | undefined;
    if (!def) {
      problems.push({
        severity: 'error',
        code: 'ASSEMBLY_TYPE_UNKNOWN',
        message: `No generator for assemblies of type '${assembly.type}'`,
        entityId: assembly.id,
      });
    } else {
      try {
        const migrated = migrateParams(def, assembly);
        const parsed = def.paramsSchema.safeParse(migrated);
        if (!parsed.success) {
          problems.push({
            severity: 'error',
            code: 'ASSEMBLY_PARAMS_INVALID',
            message: `${assembly.name ?? assembly.type}: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'params'} ${i.message}`).join('; ')}`,
            entityId: assembly.id,
          });
        } else {
          const deps: Record<string, DependencyInfo> = {};
          for (const d of depIds) {
            const e = this.cache.get(d);
            const other = doc.assemblies[d];
            if (e && other)
              deps[d] = {
                assemblyId: d,
                type: other.type,
                params: other.params,
                parts: e.output.parts.map((p) => ({
                  roleKey: p.roleKey,
                  catalogItemId: p.catalogItemId,
                  transform: p.transform,
                  dims: p.dims,
                })),
                surfaces: e.output.surfaces,
                world: e.output.world,
              };
          }
          const ctx: GenContext = {
            assemblyId: assembly.id,
            lod,
            catalog,
            deps,
            hosted: hosted.map(({ raw: _raw, ...h }) => h),
            peers: Object.fromEntries(
              peerIds.map((id) => [
                id,
                { type: doc.assemblies[id]!.type, params: doc.assemblies[id]!.params },
              ]),
            ),
            site: opts.site,
            settings: doc.settings,
            world,
            mode: opts.mode,
            phaseOf: (id) => doc.assemblies[id]?.phaseCreatedId,
          };
          const result = liftResult(
            def.generate(parsed.data, ctx),
            groundOffset(
              assembly.type,
              parsed.data as Record<string, unknown>,
              ctx,
              assembly.host.kind === 'site',
            ),
          );
          generated = {
            ...result,
            parts: withHardwareModels(result.parts, catalog, lod),
            footprint: def.footprint?.(parsed.data),
          } as GenResult;
        }
      } catch (e) {
        problems.push({
          severity: 'error',
          code: 'ASSEMBLY_GENERATE_FAILED',
          message: `${assembly.name ?? assembly.type}: ${e instanceof Error ? e.message : String(e)}`,
          entityId: assembly.id,
        });
      }
    }

    if (!generated) {
      // keep what was there: a typo in a parameter should not make the deck vanish
      if (prev) {
        const kept: CacheEntry = {
          ...prev,
          output: {
            ...prev.output,
            stale: true,
            diagnostics: [
              ...problems,
              ...prev.output.diagnostics.filter((d) => !problems.some((p) => p.code === d.code)),
            ],
          },
        };
        this.cache.set(assembly.id, kept);
        return kept;
      }
      const empty = this.finish(
        doc,
        assembly,
        catalog,
        { parts: [], diagnostics: problems },
        ++this.tokens,
        world,
        worldKey,
        depTokens,
        opts,
        lod,
        true,
        [],
      );
      this.cache.set(assembly.id, empty);
      return empty;
    }
    const entry = this.finish(
      doc,
      assembly,
      catalog,
      generated,
      ++this.tokens,
      world,
      worldKey,
      depTokens,
      opts,
      lod,
      false,
      problems,
    );
    this.cache.set(assembly.id, entry);
    return entry;
  }

  private finish(
    doc: ProjectDocument,
    assembly: Assembly,
    catalog: CatalogLookup,
    generated: GenResult,
    token: number,
    world: Transform,
    worldKey: string,
    depTokens: string,
    opts: { mode: 'full' | 'preview'; site: SiteQuery },
    lod: Lod,
    stale: boolean,
    extra: readonly Diagnostic[],
  ): CacheEntry {
    const diagnostics: Diagnostic[] = [...extra];
    const seen = new Set<string>();
    const parts: FinalPart[] = [];
    for (const g of generated.parts) {
      if (seen.has(g.roleKey)) {
        diagnostics.push({
          severity: 'error',
          code: 'DUPLICATE_ROLE_KEY',
          message: `Two parts share the role key '${g.roleKey}'`,
          entityId: assembly.id,
          roleKey: g.roleKey,
        });
        continue;
      }
      seen.add(g.roleKey);
      const final = applyOverride(g, assembly.overrides[g.roleKey]);
      if (final) parts.push(final);
    }
    for (const d of generated.diagnostics)
      diagnostics.push({ ...d, entityId: d.entityId ?? assembly.id });
    const orphaned = orphanedKeys(assembly.overrides, seen);
    for (const k of orphaned)
      diagnostics.push({
        severity: 'warning',
        code: 'ORPHANED_OVERRIDE',
        message: `An edit to '${k}' no longer matches any part (the assembly changed)`,
        entityId: assembly.id,
        roleKey: k,
      });
    const fp = (generated as GenResult & { footprint?: { outer: Array<{ x: number; y: number }> } })
      .footprint;
    const output: AssemblyOutput = {
      assemblyId: assembly.id,
      ...(fp
        ? {
            footprint: {
              outer: fp.outer.map((q) => {
                const w = transformPoint(world, { x: q.x, y: q.y, z: 0 });
                return { x: w.x, y: w.y };
              }),
            },
          }
        : {}),
      parts,
      world,
      diagnostics,
      surfaces: generated.surfaces ?? [],
      orphaned,
      stale,
    };
    const resolved = parts.map((p) => this.toResolved(assembly, p, world, catalog));
    return {
      assembly,
      lod,
      mode: opts.mode,
      catalog,
      settings: doc.settings,
      site: opts.site,
      worldKey,
      depTokens,
      token,
      output,
      generated,
      resolved,
    };
  }

  private toResolved(
    assembly: Assembly,
    p: FinalPart,
    world: Transform,
    catalog: CatalogLookup,
  ): ResolvedPart {
    const item: CatalogItem | undefined = catalog.get(p.catalogItemId);
    const part: Part = {
      id: `${assembly.id}#${p.roleKey}`,
      phaseCreatedId: p.phaseCreatedId ?? assembly.phaseCreatedId,
      phaseDemolishedId: p.phaseDemolishedId ?? assembly.phaseDemolishedId ?? null,
      ...(assembly.optionId ? { optionId: assembly.optionId } : {}),
      catalogItemId: p.catalogItemId,
      ...(p.variantId !== undefined ? { variantId: p.variantId } : {}),
      transform: composeTransforms(world, p.transform),
      dims: p.dims,
      ops: [...(p.ops ?? [])],
      ...(p.finish ? { finish: [...p.finish] } : {}),
      ...(p.fastening ? { fastening: p.fastening } : {}),
    } as Part;
    const r = resolvePart(part, item);
    return { ...r, source: 'generated', assemblyId: assembly.id };
  }

  private readonly ids = new WeakMap<object, number>();
  private idCounter = 0;
  /** A small number that stays the same for as long as the object does: a cheap way to notice an edit. */
  private identity(o: object): number {
    let n = this.ids.get(o);
    if (n === undefined) this.ids.set(o, (n = ++this.idCounter));
    return n;
  }

  /** What is built on an assembly (openings in a wall), with parameters migrated and filled in where the generator is known. */
  private hostedOn(
    doc: ProjectDocument,
    a: Assembly,
  ): Array<{
    assemblyId: string;
    type: Assembly['type'];
    params: Record<string, unknown>;
    placement: Transform;
    raw: Assembly;
  }> {
    const out = [];
    for (const h of Object.values(doc.assemblies)) {
      if (h.host.kind !== 'assembly' || h.host.assemblyId !== a.id) continue;
      const def = this.registry.get(h.type);
      let params: Record<string, unknown> = h.params;
      try {
        if (def) {
          const r = def.paramsSchema.safeParse(migrateParams(def, h));
          if (r.success) params = r.data as Record<string, unknown>;
        }
      } catch {
        /* a newer or broken child: the host sees its raw parameters */
      }
      out.push({ assemblyId: h.id, type: h.type, params, placement: h.placement, raw: h });
    }
    return out.sort((x, y) => x.assemblyId.localeCompare(y.assemblyId));
  }

  private depsOf(doc: ProjectDocument, a: Assembly): string[] {
    const ids = new Set<string>();
    if (a.host.kind === 'assembly') ids.add(a.host.assemblyId);
    for (const d of this.registry.get(a.type)?.dependencies?.(a, doc) ?? []) ids.add(d);
    for (const r of a.relations)
      if ((r.kind === 'attachedTo' || r.kind === 'bearsOn' || r.kind === 'clipsTo') && r.otherId)
        ids.add(r.otherId);
    ids.delete(a.id);
    return [...ids].filter((d) => doc.assemblies[d]).sort();
  }
}
