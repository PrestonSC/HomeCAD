import type { Draft } from 'immer';
import { z } from 'zod';
import {
  Assembly,
  IdSchema,
  Group,
  Layer,
  Level,
  MaterialScope,
  Boundary,
  Relation,
  Terrain,
  Price,
  CatalogItem,
  Part,
  PartDims,
  PartOp,
  PartOverride,
  ProjectSettings,
  RoleKey,
  Structure,
  TransformSchema,
  Timestamp,
  SavedView,
  Annotation,
  DrawingSheet,
  Phase,
  Underlay,
  OptionSet,
  DesignOption,
  FasteningSpec,
  FinishRef,
  type ProjectDocument,
} from '../schema';
import { composeTransforms, invertTransform } from '../math/transform';
import { CommandError, defineCommand } from './types';

type Doc = Draft<ProjectDocument>;

// ───────────────────────────── reference checks ─────────────────────────────

const quote = (s: string | undefined, fallback: string): string => (s ? `"${s}"` : fallback);

function requirePhase(d: Doc, id: string): void {
  if (!d.phases.some((p) => p.id === id))
    throw new CommandError('INVALID_REFERENCE', `Phase ${id} does not exist`);
}

/** Phase, layer and option references shared by every entity. */
function checkBase(
  d: Doc,
  e: {
    phaseCreatedId: string;
    phaseDemolishedId?: string | null | undefined;
    layerId?: string | undefined;
    optionId?: string | null | undefined;
  },
): void {
  requirePhase(d, e.phaseCreatedId);
  if (e.phaseDemolishedId) requirePhase(d, e.phaseDemolishedId);
  if (e.layerId && !d.layers[e.layerId])
    throw new CommandError('INVALID_REFERENCE', `Layer ${e.layerId} does not exist`);
  if (e.optionId && !d.options[e.optionId])
    throw new CommandError('INVALID_REFERENCE', `Design option ${e.optionId} does not exist`);
}

type Host =
  { kind: 'level'; levelId: string } | { kind: 'site' } | { kind: 'assembly'; assemblyId: string };
function checkHost(d: Doc, host: Host | undefined): void {
  if (!host) return;
  if (host.kind === 'level' && !d.levels[host.levelId])
    throw new CommandError('INVALID_REFERENCE', `Level ${host.levelId} does not exist`);
  if (host.kind === 'assembly' && !d.assemblies[host.assemblyId])
    throw new CommandError('INVALID_REFERENCE', `Assembly ${host.assemblyId} does not exist`);
}

function requireAssembly(d: Doc, id: string) {
  const a = d.assemblies[id];
  if (!a) throw new CommandError('NOT_FOUND', `Assembly ${id} does not exist`);
  return a;
}
function requirePart(d: Doc, id: string) {
  const p = d.parts[id];
  if (!p) throw new CommandError('NOT_FOUND', `Part ${id} does not exist`);
  return p;
}
function requireNew(exists: boolean, kind: string, id: string): void {
  if (exists) throw new CommandError('ALREADY_EXISTS', `${kind} ${id} already exists`);
}

// ───────────────────────────── project & settings ─────────────────────────────

export const projectRename = defineCommand({
  type: 'project.rename',
  payload: z.strictObject({ name: z.string().min(1) }),
  label: (p) => `Rename project to ${quote(p.name, '')}`,
  apply(d, p) {
    d.name = p.name;
  },
});

const SettingsPatch = ProjectSettings.partial().extend({
  defaults: ProjectSettings.shape.defaults.partial().optional(),
});

export const settingsUpdate = defineCommand({
  type: 'settings.update',
  payload: z.strictObject({ patch: SettingsPatch }),
  label: () => 'Change project settings',
  apply(d, { patch }) {
    if (patch.currentPhaseId !== undefined) requirePhase(d, patch.currentPhaseId);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      if (key === 'defaults' || key === 'wasteFactors') {
        Object.assign((d.settings as Record<string, unknown>)[key] as object, value);
      } else {
        (d.settings as Record<string, unknown>)[key] = value;
      }
    }
  },
});

// ───────────────────────────── structures & levels ─────────────────────────────

export const structureCreate = defineCommand({
  type: 'structure.create',
  payload: z.strictObject({ structure: Structure }),
  label: (p) => `Add structure ${quote(p.structure.name, p.structure.kind)}`,
  apply(d, { structure }) {
    requireNew(d.structures[structure.id] !== undefined, 'Structure', structure.id);
    checkBase(d, structure);
    for (const id of structure.levelIds) {
      if (!d.levels[id]) throw new CommandError('INVALID_REFERENCE', `Level ${id} does not exist`);
    }
    d.structures[structure.id] = structure;
  },
});

export const levelCreate = defineCommand({
  type: 'level.create',
  payload: z.strictObject({ level: Level }),
  label: (p) => `Add level ${quote(p.level.name, '')}`.trim(),
  apply(d, { level }) {
    requireNew(d.levels[level.id] !== undefined, 'Level', level.id);
    checkBase(d, level);
    const structure = d.structures[level.structureId];
    if (!structure)
      throw new CommandError('INVALID_REFERENCE', `Structure ${level.structureId} does not exist`);
    d.levels[level.id] = level;
    structure.levelIds.push(level.id);
    // keep levels ordered bottom → top
    structure.levelIds.sort(
      (a, b) => (d.levels[a]?.elevation ?? 0) - (d.levels[b]?.elevation ?? 0),
    );
  },
});

export const structureUpdate = defineCommand({
  type: 'structure.update',
  payload: z.strictObject({
    id: IdSchema,
    patch: z.strictObject({
      name: z.string().optional(),
      kind: Structure.shape.kind.optional(),
      transform: TransformSchema.optional(),
      hidden: z.boolean().optional(),
      locked: z.boolean().optional(),
    }),
  }),
  label: (p) =>
    p.patch.hidden === undefined
      ? 'Edit structure'
      : p.patch.hidden
        ? 'Hide structure'
        : 'Show structure',
  apply(d, p) {
    const s = d.structures[p.id];
    if (!s) throw new CommandError('NOT_FOUND', `Structure ${p.id} does not exist`);
    for (const [k, v] of Object.entries(p.patch))
      if (v !== undefined) (s as Record<string, unknown>)[k] = v;
  },
});

/** A structure goes with its levels, and only when nothing is built on them. */
export const structureDelete = defineCommand({
  type: 'structure.delete',
  payload: z.strictObject({ id: IdSchema }),
  label: () => 'Delete structure',
  apply(d, p) {
    const s = d.structures[p.id];
    if (!s) throw new CommandError('NOT_FOUND', `Structure ${p.id} does not exist`);
    for (const lid of s.levelIds) requireLevelEmpty(d, lid);
    for (const lid of s.levelIds) delete d.levels[lid];
    delete d.structures[p.id];
  },
});

function requireLevelEmpty(d: Doc, id: string): void {
  const used =
    Object.values(d.assemblies).some((a) => a.host.kind === 'level' && a.host.levelId === id) ||
    Object.values(d.parts).some((x) => x.hostRef?.kind === 'level' && x.hostRef.levelId === id);
  if (used)
    throw new CommandError(
      'INVALID_STATE',
      `Something is built on ${d.levels[id]?.name || 'this level'}: move or delete it first`,
    );
}

export const levelUpdate = defineCommand({
  type: 'level.update',
  payload: z.strictObject({
    id: IdSchema,
    patch: z.strictObject({
      name: z.string().optional(),
      elevation: z.number().optional(),
      height: z.number().positive().optional(),
      defaultWallHeight: z.number().positive().nullable().optional(),
      hidden: z.boolean().optional(),
      locked: z.boolean().optional(),
    }),
  }),
  label: (p) =>
    p.patch.hidden !== undefined && Object.keys(p.patch).length === 1
      ? p.patch.hidden
        ? 'Hide level'
        : 'Show level'
      : 'Edit level',
  apply(d, p) {
    const l = d.levels[p.id];
    if (!l) throw new CommandError('NOT_FOUND', `Level ${p.id} does not exist`);
    for (const [k, v] of Object.entries(p.patch)) {
      if (v === undefined) continue;
      if (k === 'defaultWallHeight' && v === null) delete l.defaultWallHeight;
      else (l as Record<string, unknown>)[k] = v;
    }
    const s = d.structures[l.structureId];
    if (s) s.levelIds.sort((a, b) => (d.levels[a]?.elevation ?? 0) - (d.levels[b]?.elevation ?? 0));
  },
});

export const levelDelete = defineCommand({
  type: 'level.delete',
  payload: z.strictObject({ id: IdSchema }),
  label: () => 'Delete level',
  apply(d, p) {
    const l = d.levels[p.id];
    if (!l) throw new CommandError('NOT_FOUND', `Level ${p.id} does not exist`);
    requireLevelEmpty(d, p.id);
    const s = d.structures[l.structureId];
    if (s) s.levelIds = s.levelIds.filter((x) => x !== p.id);
    delete d.levels[p.id];
  },
});

// ───────────────────────────── assemblies ─────────────────────────────

export const assemblyCreate = defineCommand({
  type: 'assembly.create',
  payload: z.strictObject({ assembly: Assembly }),
  label: (p) => `Add ${p.assembly.type} ${quote(p.assembly.name, '')}`.trim(),
  apply(d, { assembly }) {
    requireNew(d.assemblies[assembly.id] !== undefined, 'Assembly', assembly.id);
    checkBase(d, assembly);
    checkHost(d, assembly.host);
    for (const r of assembly.relations) {
      const target = r.kind === 'hosts' ? r.childId : r.otherId;
      if (target && !d.assemblies[target] && !d.structures[target]) {
        throw new CommandError(
          'INVALID_REFERENCE',
          `Relation '${r.kind}' points at ${target}, which does not exist`,
        );
      }
    }
    d.assemblies[assembly.id] = assembly;
  },
});

export const assemblyUpdateParams = defineCommand({
  type: 'assembly.updateParams',
  payload: z.strictObject({
    id: IdSchema,
    /** Shallow-merged into `params`. */
    patch: z.record(z.string(), z.unknown()),
    /** Param keys to remove. */
    unset: z.array(z.string()).optional(),
  }),
  label: () => 'Edit assembly parameters',
  apply(d, p) {
    const a = requireAssembly(d, p.id);
    Object.assign(a.params, p.patch);
    for (const k of p.unset ?? []) delete a.params[k];
  },
});

export const assemblyPlace = defineCommand({
  type: 'assembly.place',
  payload: z.strictObject({ id: IdSchema, placement: TransformSchema }),
  label: () => 'Move assembly',
  apply(d, p) {
    requireAssembly(d, p.id).placement = p.placement;
  },
});

export const assemblyUpdate = defineCommand({
  type: 'assembly.update',
  payload: z.strictObject({
    id: IdSchema,
    patch: z.strictObject({
      name: z.string().optional(),
      notes: z.string().optional(),
      hidden: z.boolean().optional(),
      locked: z.boolean().optional(),
      layerId: IdSchema.optional(),
      lod: Assembly.shape.lod,
      tags: z.array(z.string()).optional(),
    }),
  }),
  label: () => 'Edit assembly',
  apply(d, p) {
    const a = requireAssembly(d, p.id);
    if (p.patch.layerId && !d.layers[p.patch.layerId])
      throw new CommandError('INVALID_REFERENCE', `Layer ${p.patch.layerId} does not exist`);
    for (const [k, v] of Object.entries(p.patch))
      if (v !== undefined) (a as Record<string, unknown>)[k] = v;
  },
});

export const assemblySetOverride = defineCommand({
  type: 'assembly.setOverride',
  payload: z.strictObject({
    id: IdSchema,
    roleKey: RoleKey,
    /** `null` removes the override. */
    override: PartOverride.nullable(),
  }),
  label: (p) => (p.override === null ? 'Reset part override' : 'Override part'),
  apply(d, p) {
    const a = requireAssembly(d, p.id);
    if (p.override === null) {
      delete a.overrides[p.roleKey];
      if (a.orphanedOverrides) delete a.orphanedOverrides[p.roleKey];
    } else {
      a.overrides[p.roleKey] = p.override;
    }
  },
});

/** Replaces an assembly's relations (what it joins, hangs on or bears on). Every target must exist. */
export const assemblySetRelations = defineCommand({
  type: 'assembly.setRelations',
  payload: z.strictObject({ id: IdSchema, relations: z.array(Relation) }),
  label: () => 'Connect assemblies',
  apply(d, p) {
    const a = requireAssembly(d, p.id);
    for (const r of p.relations) {
      const target = r.kind === 'hosts' ? r.childId : r.otherId;
      if (target && !d.assemblies[target] && !d.structures[target])
        throw new CommandError(
          'INVALID_REFERENCE',
          `Relation '${r.kind}' points at ${target}, which does not exist`,
        );
    }
    a.relations = p.relations;
  },
});

/** Moves an override from one role key to another: the way to re-attach an edit that the assembly's changes orphaned. */
export const assemblyRetargetOverride = defineCommand({
  type: 'assembly.retargetOverride',
  payload: z.strictObject({ id: IdSchema, from: RoleKey, to: RoleKey }),
  label: () => 'Re-target part edit',
  apply(d, p) {
    const a = requireAssembly(d, p.id);
    const o = a.overrides[p.from];
    if (!o) throw new CommandError('NOT_FOUND', `There is no edit for '${p.from}'`);
    if (a.overrides[p.to])
      throw new CommandError('ALREADY_EXISTS', `'${p.to}' already has an edit`);
    delete a.overrides[p.from];
    a.overrides[p.to] = o;
  },
});

/**
 * Explode (ADR-0004 §6): the generated parts, passed in already worked out by the generator with their overrides baked in,
 * become ordinary parts; add-ons the assembly owned become free (`owned` carries their new world transforms); the assembly goes.
 * Refused while other assemblies are hosted on it.
 */
export const assemblyExplode = defineCommand({
  type: 'assembly.explode',
  payload: z.strictObject({
    id: IdSchema,
    parts: z.array(Part),
    owned: z.array(z.strictObject({ id: IdSchema, transform: TransformSchema })),
  }),
  label: () => 'Explode assembly',
  apply(d, p) {
    const a = requireAssembly(d, p.id);
    for (const other of Object.values(d.assemblies)) {
      if (other.id !== p.id && other.host.kind === 'assembly' && other.host.assemblyId === p.id)
        throw new CommandError(
          'INVALID_STATE',
          `${other.name ?? other.type} is built on this assembly: explode or delete it first`,
        );
    }
    for (const part of p.parts) {
      requireNew(d.parts[part.id] !== undefined, 'Part', part.id);
      checkBase(d, part);
      checkHost(d, part.hostRef);
      d.parts[part.id] = part;
    }
    for (const o of p.owned) {
      const part = requirePart(d, o.id);
      if (part.ownerAssemblyId !== p.id)
        throw new CommandError('INVALID_STATE', `Part ${o.id} is not owned by this assembly`);
      part.transform = o.transform;
      part.ownerAssemblyId = null;
    }
    for (const other of Object.values(d.assemblies))
      other.relations = other.relations.filter((r) => r.otherId !== p.id && r.childId !== p.id);
    // keep what it was, so it can be rebuilt (assembly.restore)
    const meta = (d.meta ??= {}) as Record<string, unknown>;
    meta['exploded'] = {
      ...((meta['exploded'] as object | undefined) ?? {}),
      [a.id]: JSON.parse(JSON.stringify(a)),
    };
    for (const part of p.parts) d.parts[part.id]!.explodedFrom = a.id;
    delete d.assemblies[a.id];
  },
});

/**
 * Rebuilds an assembly that was exploded: it comes back with the settings it had, and the parts that were made from it are removed
 * (including any that were edited since: they were its generated parts).
 */
export const assemblyRestore = defineCommand({
  type: 'assembly.restore',
  payload: z.strictObject({ id: IdSchema }),
  label: () => 'Rebuild assembly',
  apply(d, p) {
    const saved = ((d.meta?.['exploded'] ?? {}) as Record<string, unknown>)[p.id];
    if (!saved)
      throw new CommandError(
        'NOT_FOUND',
        'That assembly was not exploded here, so there is nothing to rebuild',
      );
    if (d.assemblies[p.id])
      throw new CommandError('ALREADY_EXISTS', 'That assembly is already there');
    const a = Assembly.parse(saved);
    checkBase(d, a);
    checkHost(d, a.host);
    for (const part of Object.values(d.parts))
      if (part.explodedFrom === p.id) delete d.parts[part.id];
    d.assemblies[a.id] = a;
    const rest = { ...(d.meta!['exploded'] as Record<string, unknown>) };
    delete rest[p.id];
    d.meta!['exploded'] = rest;
  },
});

export const assemblyDelete = defineCommand({
  type: 'assembly.delete',
  payload: z.strictObject({ id: IdSchema }),
  label: () => 'Delete assembly',
  apply(d, p) {
    requireAssembly(d, p.id);
    // Everything hosted on a deleted assembly goes with it, transitively.
    const doomed = new Set<string>([p.id]);
    for (let grew = true; grew;) {
      grew = false;
      for (const a of Object.values(d.assemblies)) {
        if (!doomed.has(a.id) && a.host.kind === 'assembly' && doomed.has(a.host.assemblyId)) {
          doomed.add(a.id);
          grew = true;
        }
      }
    }
    const doomedParts = new Set<string>();
    for (const part of Object.values(d.parts)) {
      const owned = part.ownerAssemblyId != null && doomed.has(part.ownerAssemblyId);
      const hosted = part.hostRef?.kind === 'assembly' && doomed.has(part.hostRef.assemblyId);
      if (owned || hosted) doomedParts.add(part.id);
    }
    for (const id of doomed) delete d.assemblies[id];
    for (const id of doomedParts) delete d.parts[id];
    // No dangling references left behind. Only write what actually changes: a spurious write marks an
    // unrelated assembly dirty and makes it regenerate.
    for (const a of Object.values(d.assemblies)) {
      const kept = a.relations.filter(
        (r) => !(r.otherId && doomed.has(r.otherId)) && !(r.childId && doomed.has(r.childId)),
      );
      if (kept.length !== a.relations.length) a.relations = kept;
    }
    for (const g of Object.values(d.groups)) {
      const kept = g.memberIds.filter((m) => !doomed.has(m) && !doomedParts.has(m));
      if (kept.length !== g.memberIds.length) g.memberIds = kept;
    }
  },
});

// ───────────────────────────── parts ─────────────────────────────

export const partCreate = defineCommand({
  type: 'part.create',
  payload: z.strictObject({ part: Part }),
  label: (p) => `Place ${p.part.catalogItemId}`,
  apply(d, { part }) {
    requireNew(d.parts[part.id] !== undefined, 'Part', part.id);
    checkBase(d, part);
    checkHost(d, part.hostRef);
    if (part.ownerAssemblyId && !d.assemblies[part.ownerAssemblyId]) {
      throw new CommandError(
        'INVALID_REFERENCE',
        `Owner assembly ${part.ownerAssemblyId} does not exist`,
      );
    }
    if (part.groupId && !d.groups[part.groupId])
      throw new CommandError('INVALID_REFERENCE', `Group ${part.groupId} does not exist`);
    d.parts[part.id] = part;
  },
});

export const partPlace = defineCommand({
  type: 'part.place',
  payload: z.strictObject({ id: IdSchema, transform: TransformSchema }),
  label: () => 'Move part',
  apply(d, p) {
    requirePart(d, p.id).transform = p.transform;
  },
});

export const partUpdate = defineCommand({
  type: 'part.update',
  payload: z.strictObject({
    id: IdSchema,
    patch: z.strictObject({
      catalogItemId: z.string().optional(),
      variantId: z.string().optional(),
      dims: PartDims.optional(),
      ops: z.array(PartOp).optional(),
      finish: z.array(FinishRef).optional(),
      fastening: FasteningSpec.optional(),
      name: z.string().optional(),
      notes: z.string().optional(),
      hidden: z.boolean().optional(),
      locked: z.boolean().optional(),
      layerId: IdSchema.optional(),
    }),
  }),
  label: () => 'Edit part',
  apply(d, p) {
    const part = requirePart(d, p.id);
    if (p.patch.layerId && !d.layers[p.patch.layerId])
      throw new CommandError('INVALID_REFERENCE', `Layer ${p.patch.layerId} does not exist`);
    for (const [k, v] of Object.entries(p.patch))
      if (v !== undefined) (part as Record<string, unknown>)[k] = v;
  },
});

export const partDelete = defineCommand({
  type: 'part.delete',
  payload: z.strictObject({ ids: z.array(IdSchema).min(1) }),
  label: (p) => (p.ids.length === 1 ? 'Delete part' : `Delete ${p.ids.length} parts`),
  apply(d, p) {
    for (const id of p.ids) requirePart(d, id);
    for (const id of p.ids) delete d.parts[id];
    for (const g of Object.values(d.groups)) {
      const kept = g.memberIds.filter((m) => !p.ids.includes(m));
      if (kept.length !== g.memberIds.length) g.memberIds = kept;
    }
  },
});

// ───────────────────────────── layers ─────────────────────────────

export const layerCreate = defineCommand({
  type: 'layer.create',
  payload: z.strictObject({ layer: Layer }),
  label: (p) => `Add layer ${quote(p.layer.name, '')}`.trim(),
  apply(d, { layer }) {
    requireNew(d.layers[layer.id] !== undefined, 'Layer', layer.id);
    d.layers[layer.id] = layer;
  },
});

export const layerUpdate = defineCommand({
  type: 'layer.update',
  payload: z.strictObject({
    id: IdSchema,
    patch: z.strictObject({
      name: z.string().min(1).optional(),
      color: z.string().optional(),
      visible: z.boolean().optional(),
      locked: z.boolean().optional(),
    }),
  }),
  label: (p) =>
    p.patch.visible !== undefined && Object.keys(p.patch).length === 1
      ? p.patch.visible
        ? 'Show layer'
        : 'Hide layer'
      : 'Edit layer',
  apply(d, p) {
    const layer = d.layers[p.id];
    if (!layer) throw new CommandError('NOT_FOUND', `Layer ${p.id} does not exist`);
    for (const [k, v] of Object.entries(p.patch))
      if (v !== undefined) (layer as Record<string, unknown>)[k] = v;
  },
});

/** Deleting a layer moves what was on it back to "no layer". */
export const layerDelete = defineCommand({
  type: 'layer.delete',
  payload: z.strictObject({ id: IdSchema }),
  label: () => 'Delete layer',
  apply(d, p) {
    if (!d.layers[p.id]) throw new CommandError('NOT_FOUND', `Layer ${p.id} does not exist`);
    delete d.layers[p.id];
    for (const section of [d.assemblies, d.parts, d.structures, d.levels, d.groups, d.annotations])
      for (const e of Object.values(section))
        if ((e as { layerId?: string }).layerId === p.id)
          delete (e as { layerId?: string }).layerId;
  },
});

// ───────────────────────────── site ─────────────────────────────

const SiteSetback = z.strictObject({
  edgeIndex: z.number().int().min(0),
  distance: z.number().min(0),
  label: z.string().optional(),
});

/** Changes the lot: its boundary, setbacks, terrain, location and true-north angle. Each field given replaces the one in the file. */
export const siteUpdate = defineCommand({
  type: 'site.update',
  payload: z.strictObject({
    boundary: Boundary.nullable().optional(),
    setbacks: z.array(SiteSetback).optional(),
    terrain: Terrain.optional(),
    location: z
      .strictObject({
        lat: z.number().min(-90).max(90),
        lon: z.number().min(-180).max(180),
        elevationM: z.number().optional(),
      })
      .nullable()
      .optional(),
    trueNorthAngle: z.number().optional(),
  }),
  label: (p) =>
    p.terrain
      ? 'Edit terrain'
      : p.boundary !== undefined
        ? 'Edit property boundary'
        : p.setbacks
          ? 'Edit setbacks'
          : 'Edit site',
  apply(d, p) {
    if (p.boundary !== undefined) {
      if (p.boundary === null) delete d.site.boundary;
      else d.site.boundary = p.boundary;
    }
    if (p.setbacks) {
      const n = d.site.boundary?.polygon.length ?? 0;
      for (const s of p.setbacks)
        if (s.edgeIndex >= n)
          throw new CommandError(
            'INVALID_REFERENCE',
            `Setback edge ${s.edgeIndex} is not an edge of the boundary`,
          );
      d.site.setbacks = p.setbacks;
    }
    if (p.terrain) d.site.terrain = p.terrain;
    if (p.location !== undefined) {
      if (p.location === null) delete d.site.location;
      else d.site.location = p.location;
    }
    if (p.trueNorthAngle !== undefined) d.site.trueNorthAngle = p.trueNorthAngle;
  },
});

// ───────────────────────────── underlays ─────────────────────────────

/** Linework to trace over (a surveyor's DXF): the entry names a file in the project's `assets/`. */
export const underlayAdd = defineCommand({
  type: 'underlay.add',
  payload: z.strictObject({ underlay: Underlay }),
  label: (p) => `Import ${p.underlay.kind.toUpperCase()} underlay`,
  apply(d, { underlay }) {
    requireNew(
      d.site.underlays.some((u) => u.id === underlay.id),
      'Underlay',
      underlay.id,
    );
    d.site.underlays.push(underlay);
  },
});

/** Moves, rescales, fades or locks an underlay (an image's `scale` is millimetres per pixel). */
export const underlayUpdate = defineCommand({
  type: 'underlay.update',
  payload: z.strictObject({
    id: IdSchema,
    transform: TransformSchema.optional(),
    scale: z.number().positive().optional(),
    opacity: z.number().min(0).max(1).optional(),
    locked: z.boolean().optional(),
  }),
  label: (p) => (p.scale !== undefined ? 'Calibrate underlay' : 'Change underlay'),
  apply(d, p) {
    const u = d.site.underlays.find((x) => x.id === p.id);
    if (!u) throw new CommandError('NOT_FOUND', `Underlay ${p.id} does not exist`);
    if (p.transform) u.transform = p.transform;
    if (p.scale !== undefined) u.scale = p.scale;
    if (p.opacity !== undefined) u.opacity = p.opacity;
    if (p.locked !== undefined) u.locked = p.locked;
  },
});

export const underlayRemove = defineCommand({
  type: 'underlay.remove',
  payload: z.strictObject({ id: IdSchema }),
  label: () => 'Remove underlay',
  apply(d, { id }) {
    if (!d.site.underlays.some((u) => u.id === id))
      throw new CommandError('NOT_FOUND', `Underlay ${id} does not exist`);
    d.site.underlays = d.site.underlays.filter((u) => u.id !== id);
  },
});

// ───────────────────────────── phases, demolition and design options ─────────────────────────────

/** Everything that stands in a phase: each has a creation phase, maybe a demolition phase, maybe an option. */
type Staged = {
  phaseCreatedId: string;
  phaseDemolishedId?: string | null | undefined;
  optionId?: string | null | undefined;
};
function staged(d: Doc): Staged[] {
  const out: Staged[] = [
    ...Object.values(d.assemblies),
    ...Object.values(d.parts),
    ...Object.values(d.structures),
    ...Object.values(d.levels),
    ...Object.values(d.groups),
    ...Object.values(d.annotations),
  ];
  for (const a of Object.values(d.assemblies))
    for (const o of Object.values(a.overrides))
      if (o.phaseCreatedId || o.phaseDemolishedId) out.push(o as Staged);
  return out;
}
const phaseOrder = (d: Doc, id: string): number =>
  d.phases.find((p) => p.id === id)?.order ?? Infinity;

export const phaseCreate = defineCommand({
  type: 'phase.create',
  payload: z.strictObject({ phase: Phase }),
  label: (p) => `Add phase ${quote(p.phase.name, '')}`.trim(),
  apply(d, { phase }) {
    requireNew(
      d.phases.some((x) => x.id === phase.id),
      'Phase',
      phase.id,
    );
    if (phase.kind === 'existing')
      throw new CommandError(
        'INVALID_REFERENCE',
        'A project has one Existing phase; add a new-construction phase',
      );
    // new phases go at the end, whatever order they came with
    d.phases.push({ ...phase, order: d.phases.length });
  },
});

export const phaseUpdate = defineCommand({
  type: 'phase.update',
  payload: z.strictObject({
    id: IdSchema,
    patch: z.strictObject({
      name: z.string().min(1).optional(),
      color: z.string().nullable().optional(),
    }),
  }),
  label: () => 'Edit phase',
  apply(d, { id, patch }) {
    const ph = d.phases.find((x) => x.id === id);
    if (!ph) throw new CommandError('NOT_FOUND', `Phase ${id} does not exist`);
    if (patch.name !== undefined) ph.name = patch.name;
    if (patch.color === null) delete ph.color;
    else if (patch.color !== undefined) ph.color = patch.color;
  },
});

/** Moves a new-construction phase to position `to` (0-based among all phases). Existing stays first. */
export const phaseMove = defineCommand({
  type: 'phase.move',
  payload: z.strictObject({ id: IdSchema, to: z.number().int().min(0) }),
  label: () => 'Reorder phases',
  apply(d, { id, to }) {
    const sorted = [...d.phases].sort((a, b) => a.order - b.order);
    const from = sorted.findIndex((x) => x.id === id);
    if (from < 0) throw new CommandError('NOT_FOUND', `Phase ${id} does not exist`);
    if (sorted[from]!.kind === 'existing')
      throw new CommandError('INVALID_REFERENCE', 'The Existing phase always comes first');
    const target = Math.min(Math.max(1, to), sorted.length - 1);
    const [moved] = sorted.splice(from, 1);
    sorted.splice(target, 0, moved!);
    sorted.forEach((ph, i) => {
      d.phases.find((x) => x.id === ph.id)!.order = i;
    });
    d.phases.sort((a, b) => a.order - b.order);
  },
});

/**
 * Deletes a new-construction phase. Everything made or demolished in it moves to the phase before it, so nothing is lost;
 * the current phase and saved views that pointed at it move too.
 */
export const phaseDelete = defineCommand({
  type: 'phase.delete',
  payload: z.strictObject({ id: IdSchema }),
  label: () => 'Delete phase',
  apply(d, { id }) {
    const sorted = [...d.phases].sort((a, b) => a.order - b.order);
    const at = sorted.findIndex((x) => x.id === id);
    if (at < 0) throw new CommandError('NOT_FOUND', `Phase ${id} does not exist`);
    if (sorted[at]!.kind === 'existing')
      throw new CommandError('INVALID_REFERENCE', 'The Existing phase cannot be deleted');
    const into = sorted[at - 1]!.id;
    for (const e of staged(d)) {
      if (e.phaseCreatedId === id) e.phaseCreatedId = into;
      if (e.phaseDemolishedId === id) e.phaseDemolishedId = into;
    }
    for (const v of Object.values(d.views)) if (v.phaseId === id) v.phaseId = into;
    if (d.settings.currentPhaseId === id) d.settings.currentPhaseId = into;
    d.phases = d.phases.filter((x) => x.id !== id);
    d.phases.sort((a, b) => a.order - b.order).forEach((ph, i) => (ph.order = i));
  },
});

const DemolishTarget = z.union([
  z.strictObject({ kind: z.enum(['assembly', 'part', 'group', 'structure']), id: IdSchema }),
  z.strictObject({ kind: z.literal('generatedPart'), assemblyId: IdSchema, roleKey: RoleKey }),
]);
type DemolishTargetT = z.infer<typeof DemolishTarget>;

function stagedTarget(d: Doc, t: DemolishTargetT): Staged | null {
  switch (t.kind) {
    case 'assembly':
      return requireAssembly(d, t.id);
    case 'part':
      return requirePart(d, t.id);
    case 'group': {
      const g = d.groups[t.id];
      if (!g) throw new CommandError('NOT_FOUND', `Group ${t.id} does not exist`);
      return g;
    }
    case 'structure': {
      const s = d.structures[t.id];
      if (!s) throw new CommandError('NOT_FOUND', `Structure ${t.id} does not exist`);
      return s;
    }
    case 'generatedPart':
      return null;
  }
}

/** Tears something down in a phase: it is still drawn in earlier phases, and is a demolition line in this one. */
export const entityDemolish = defineCommand({
  type: 'entity.demolish',
  payload: z.strictObject({ target: DemolishTarget, phaseId: IdSchema }),
  label: () => 'Demolish',
  apply(d, { target, phaseId }) {
    requirePhase(d, phaseId);
    if (target.kind === 'generatedPart') {
      const a = requireAssembly(d, target.assemblyId);
      a.overrides[target.roleKey] = {
        ...(a.overrides[target.roleKey] ?? {}),
        phaseDemolishedId: phaseId,
      };
      return;
    }
    const e = stagedTarget(d, target)!;
    if (phaseOrder(d, phaseId) < phaseOrder(d, e.phaseCreatedId))
      throw new CommandError(
        'INVALID_REFERENCE',
        'It cannot be demolished in a phase before it was made',
      );
    e.phaseDemolishedId = phaseId;
  },
});

/** Takes the demolition back. */
export const entityRestore = defineCommand({
  type: 'entity.restore',
  payload: z.strictObject({ target: DemolishTarget }),
  label: () => 'Restore',
  apply(d, { target }) {
    if (target.kind === 'generatedPart') {
      const a = requireAssembly(d, target.assemblyId);
      const o = a.overrides[target.roleKey];
      if (!o) return;
      const { phaseDemolishedId: _gone, ...rest } = o;
      if (Object.keys(rest).length === 0) delete a.overrides[target.roleKey];
      else a.overrides[target.roleKey] = rest;
      return;
    }
    const e = stagedTarget(d, target)!;
    e.phaseDemolishedId = null;
  },
});

export const optionCreateSet = defineCommand({
  type: 'option.createSet',
  payload: z.strictObject({ set: OptionSet, options: z.array(DesignOption).min(2) }),
  label: (p) => `Add option set ${quote(p.set.name, '')}`.trim(),
  apply(d, { set, options }) {
    requireNew(d.optionSets[set.id] !== undefined, 'Option set', set.id);
    const ids = new Set(options.map((o) => o.id));
    if (
      ids.size !== options.length ||
      set.optionIds.length !== ids.size ||
      !set.optionIds.every((i) => ids.has(i))
    )
      throw new CommandError('INVALID_REFERENCE', 'The set must list exactly its options');
    if (!ids.has(set.primaryOptionId))
      throw new CommandError('INVALID_REFERENCE', 'The primary option must be one of the set');
    for (const o of options) {
      if (o.setId !== set.id)
        throw new CommandError('INVALID_REFERENCE', 'An option names another set');
      requireNew(d.options[o.id] !== undefined, 'Option', o.id);
      d.options[o.id] = o;
    }
    d.optionSets[set.id] = set;
  },
});

export const optionAdd = defineCommand({
  type: 'option.add',
  payload: z.strictObject({ option: DesignOption }),
  label: (p) => `Add option ${quote(p.option.name, '')}`.trim(),
  apply(d, { option }) {
    const set = d.optionSets[option.setId];
    if (!set) throw new CommandError('NOT_FOUND', `Option set ${option.setId} does not exist`);
    requireNew(d.options[option.id] !== undefined, 'Option', option.id);
    d.options[option.id] = option;
    set.optionIds.push(option.id);
  },
});

/** Chooses which option of a set the project shows and builds. */
export const optionSelect = defineCommand({
  type: 'option.select',
  payload: z.strictObject({ setId: IdSchema, optionId: IdSchema }),
  label: () => 'Switch design option',
  apply(d, { setId, optionId }) {
    const set = d.optionSets[setId];
    if (!set) throw new CommandError('NOT_FOUND', `Option set ${setId} does not exist`);
    if (!set.optionIds.includes(optionId))
      throw new CommandError('INVALID_REFERENCE', 'That option is not in the set');
    d.settings.activeOptionSelection[setId] = optionId;
  },
});

/** Puts something in an option (or back in every option with `null`). */
export const optionAssign = defineCommand({
  type: 'option.assign',
  payload: z.strictObject({ target: DemolishTarget, optionId: IdSchema.nullable() }),
  label: () => 'Assign to design option',
  apply(d, { target, optionId }) {
    if (optionId && !d.options[optionId])
      throw new CommandError('INVALID_REFERENCE', `Design option ${optionId} does not exist`);
    if (target.kind === 'generatedPart')
      throw new CommandError('INVALID_REFERENCE', 'An option applies to a whole assembly or part');
    stagedTarget(d, target)!.optionId = optionId;
  },
});

/**
 * Chooses an option for good: what belongs to it becomes part of the project, what belongs to the set's other options is
 * deleted, and the set goes away.
 */
export const optionAccept = defineCommand({
  type: 'option.accept',
  payload: z.strictObject({ setId: IdSchema, optionId: IdSchema }),
  label: () => 'Accept design option',
  apply(d, { setId, optionId }) {
    const set = d.optionSets[setId];
    if (!set) throw new CommandError('NOT_FOUND', `Option set ${setId} does not exist`);
    if (!set.optionIds.includes(optionId))
      throw new CommandError('INVALID_REFERENCE', 'That option is not in the set');
    const others = new Set(set.optionIds.filter((i) => i !== optionId));
    // what the other options made goes, with anything hosted on it or owned by it
    const gone = new Set<string>();
    for (const a of Object.values(d.assemblies))
      if (a.optionId && others.has(a.optionId)) gone.add(a.id);
    let grew = true;
    while (grew) {
      grew = false;
      for (const a of Object.values(d.assemblies))
        if (!gone.has(a.id) && a.host.kind === 'assembly' && gone.has(a.host.assemblyId)) {
          gone.add(a.id);
          grew = true;
        }
    }
    for (const id of gone) delete d.assemblies[id];
    for (const [id, pt] of Object.entries(d.parts))
      if (
        (pt.optionId && others.has(pt.optionId)) ||
        (pt.ownerAssemblyId && gone.has(pt.ownerAssemblyId))
      )
        delete d.parts[id];
    for (const [id, g] of Object.entries(d.groups))
      if (g.optionId && others.has(g.optionId)) delete d.groups[id];
    for (const [id, an] of Object.entries(d.annotations))
      if (an.optionId && others.has(an.optionId)) delete d.annotations[id];
    for (const [id, s] of Object.entries(d.structures))
      if (s.optionId && others.has(s.optionId)) delete d.structures[id];
    // relations that pointed at what is gone are dropped
    for (const a of Object.values(d.assemblies))
      a.relations = a.relations.filter(
        (r) => !(r.otherId && gone.has(r.otherId)) && !(r.childId && gone.has(r.childId)),
      );
    // what the accepted option made is now plain project
    for (const e of staged(d)) if (e.optionId === optionId) e.optionId = null;
    for (const v of Object.values(d.views)) delete v.optionSelection[setId];
    delete d.settings.activeOptionSelection[setId];
    for (const o of set.optionIds) delete d.options[o];
    delete d.optionSets[setId];
  },
});

// ───────────────────────────── saved views and annotations ─────────────────────────────

export const viewCreate = defineCommand({
  type: 'view.create',
  payload: z.strictObject({ view: SavedView }),
  label: (p) => `Add view ${quote(p.view.name, '')}`.trim(),
  apply(d, { view }) {
    requireNew(d.views[view.id] !== undefined, 'View', view.id);
    d.views[view.id] = view;
  },
});

export const viewUpdate = defineCommand({
  type: 'view.update',
  payload: z.strictObject({ view: SavedView }),
  label: (p) => `Edit view ${quote(p.view.name, '')}`.trim(),
  apply(d, { view }) {
    if (!d.views[view.id]) throw new CommandError('NOT_FOUND', `View ${view.id} does not exist`);
    d.views[view.id] = view;
  },
});

/** Deletes a view, the markers that point at it, and its viewports on sheets. */
export const viewDelete = defineCommand({
  type: 'view.delete',
  payload: z.strictObject({ id: IdSchema }),
  label: () => 'Delete view',
  apply(d, p) {
    if (!d.views[p.id]) throw new CommandError('NOT_FOUND', `View ${p.id} does not exist`);
    delete d.views[p.id];
    for (const [id, a] of Object.entries(d.annotations))
      if (a.viewId === p.id && (a.kind === 'sectionMarker' || a.kind === 'elevationMarker'))
        delete d.annotations[id];
    for (const sheet of Object.values(d.sheets))
      sheet.viewports = sheet.viewports.filter((v) => v.viewId !== p.id);
  },
});

export const annotationCreate = defineCommand({
  type: 'annotation.create',
  payload: z.strictObject({ annotation: Annotation }),
  label: (p) => `Add ${p.annotation.kind}`,
  apply(d, { annotation }) {
    requireNew(d.annotations[annotation.id] !== undefined, 'Annotation', annotation.id);
    if (annotation.viewId && !d.views[annotation.viewId])
      throw new CommandError('NOT_FOUND', `View ${annotation.viewId} does not exist`);
    d.annotations[annotation.id] = annotation;
  },
});

export const annotationUpdate = defineCommand({
  type: 'annotation.update',
  payload: z.strictObject({ annotation: Annotation }),
  label: (p) => `Edit ${p.annotation.kind}`,
  apply(d, { annotation }) {
    if (!d.annotations[annotation.id])
      throw new CommandError('NOT_FOUND', `Annotation ${annotation.id} does not exist`);
    if (annotation.viewId && !d.views[annotation.viewId])
      throw new CommandError('NOT_FOUND', `View ${annotation.viewId} does not exist`);
    d.annotations[annotation.id] = annotation;
  },
});

export const annotationDelete = defineCommand({
  type: 'annotation.delete',
  payload: z.strictObject({ id: IdSchema }),
  label: () => 'Delete annotation',
  apply(d, p) {
    if (!d.annotations[p.id])
      throw new CommandError('NOT_FOUND', `Annotation ${p.id} does not exist`);
    delete d.annotations[p.id];
  },
});

export const sheetCreate = defineCommand({
  type: 'sheet.create',
  payload: z.strictObject({ sheet: DrawingSheet }),
  label: (p) => `Add sheet ${quote(p.sheet.name, '')}`.trim(),
  apply(d, { sheet }) {
    requireNew(d.sheets[sheet.id] !== undefined, 'Sheet', sheet.id);
    for (const v of sheet.viewports)
      if (!d.views[v.viewId])
        throw new CommandError('NOT_FOUND', `View ${v.viewId} does not exist`);
    d.sheets[sheet.id] = sheet;
  },
});

export const sheetUpdate = defineCommand({
  type: 'sheet.update',
  payload: z.strictObject({ sheet: DrawingSheet }),
  label: (p) => `Edit sheet ${quote(p.sheet.name, '')}`.trim(),
  apply(d, { sheet }) {
    if (!d.sheets[sheet.id])
      throw new CommandError('NOT_FOUND', `Sheet ${sheet.id} does not exist`);
    for (const v of sheet.viewports)
      if (!d.views[v.viewId])
        throw new CommandError('NOT_FOUND', `View ${v.viewId} does not exist`);
    d.sheets[sheet.id] = sheet;
  },
});

export const sheetDelete = defineCommand({
  type: 'sheet.delete',
  payload: z.strictObject({ id: IdSchema }),
  label: () => 'Delete sheet',
  apply(d, p) {
    if (!d.sheets[p.id]) throw new CommandError('NOT_FOUND', `Sheet ${p.id} does not exist`);
    delete d.sheets[p.id];
  },
});

// ───────────────────────────── cloud publishing ─────────────────────────────

/** Records that a scope's material list is on the phone: which remote list it is, and which revision. */
export const syncPublished = defineCommand({
  type: 'sync.published',
  payload: z.strictObject({
    scopeKey: z.string().min(1),
    remoteListId: z.uuid(),
    revision: z.number().int().min(1),
    publishedAt: Timestamp,
  }),
  label: () => 'Publish material list',
  apply(d, p) {
    d.sync.publishedLists[p.scopeKey] = {
      remoteListId: p.remoteListId,
      revision: p.revision,
      publishedAt: p.publishedAt,
    };
  },
});

// ───────────────────────────── saved material scopes ─────────────────────────────

export const scopeCreate = defineCommand({
  type: 'scope.create',
  payload: z.strictObject({ scope: MaterialScope }),
  label: (p) => `Save scope ${quote(p.scope.name, '')}`.trim(),
  apply(d, { scope }) {
    requireNew(d.materialScopes[scope.id] !== undefined, 'Scope', scope.id);
    d.materialScopes[scope.id] = scope;
  },
});

/** Replaces a saved scope with an edited copy. */
export const scopeUpdate = defineCommand({
  type: 'scope.update',
  payload: z.strictObject({ scope: MaterialScope }),
  label: (p) => `Edit scope ${quote(p.scope.name, '')}`.trim(),
  apply(d, { scope }) {
    if (!d.materialScopes[scope.id])
      throw new CommandError('NOT_FOUND', `Scope ${scope.id} does not exist`);
    d.materialScopes[scope.id] = scope;
  },
});

export const scopeDelete = defineCommand({
  type: 'scope.delete',
  payload: z.strictObject({ id: IdSchema }),
  label: () => 'Delete scope',
  apply(d, p) {
    if (!d.materialScopes[p.id])
      throw new CommandError('NOT_FOUND', `Scope ${p.id} does not exist`);
    delete d.materialScopes[p.id];
  },
});

// ───────────────────────────── groups and components ─────────────────────────────

const isDefinition = (g: { meta?: Record<string, unknown> | undefined }): boolean =>
  g.meta?.['component'] === 'definition';

/** A group's members are parts or assemblies. */
function requireUngrouped(d: Doc, ids: readonly string[]): void {
  for (const id of ids) {
    const a = d.assemblies[id];
    const item = a ?? requirePart(d, id);
    if (item.groupId)
      throw new CommandError(
        'INVALID_STATE',
        `${a ? 'Assembly' : 'Part'} ${id} is already in a group`,
      );
  }
}

export const groupCreate = defineCommand({
  type: 'group.create',
  payload: z.strictObject({
    group: Group.refine((g) => g.memberIds.length > 0, 'a group needs members'),
  }),
  label: (p) => `Group ${p.group.memberIds.length} items`,
  apply(d, { group }) {
    requireNew(d.groups[group.id] !== undefined, 'Group', group.id);
    checkBase(d, group);
    requireUngrouped(d, group.memberIds);
    for (const id of group.memberIds) (d.assemblies[id] ?? d.parts[id]!).groupId = group.id;
    d.groups[group.id] = group;
  },
});

/** A group with nothing in it yet: somewhere new things can be put. */
export const groupNew = defineCommand({
  type: 'group.new',
  payload: z.strictObject({
    group: Group.refine((g) => g.memberIds.length === 0, 'it starts empty'),
  }),
  label: (p) => `New group "${p.group.name ?? 'group'}"`,
  apply(d, { group }) {
    requireNew(d.groups[group.id] !== undefined, 'Group', group.id);
    checkBase(d, group);
    d.groups[group.id] = group;
  },
});

export const groupRename = defineCommand({
  type: 'group.rename',
  payload: z.strictObject({ id: IdSchema, name: z.string().min(1) }),
  label: (p) => `Rename group to "${p.name}"`,
  apply(d, p) {
    const g = d.groups[p.id];
    if (!g) throw new CommandError('NOT_FOUND', `Group ${p.id} does not exist`);
    g.name = p.name;
  },
});

/**
 * Moves assemblies and parts into a group (or out of every group, with `to: null`), taking each out of the one it was in. A component's
 * own group cannot be added to or taken from this way: it is the component.
 */
export const groupMoveItems = defineCommand({
  type: 'group.moveItems',
  payload: z.strictObject({ ids: z.array(IdSchema).min(1), to: IdSchema.nullable() }),
  label: (p) =>
    p.to ? `Move ${p.ids.length} to a group` : `Take ${p.ids.length} out of their group`,
  apply(d, p) {
    const target = p.to ? d.groups[p.to] : undefined;
    if (p.to && !target) throw new CommandError('NOT_FOUND', `Group ${p.to} does not exist`);
    if (target && (target.meta?.['component'] !== undefined || target.componentId))
      throw new CommandError('INVALID_STATE', 'That is a component, not a group you can add to');
    for (const id of p.ids) {
      const item = d.assemblies[id] ?? requirePart(d, id);
      const from = item.groupId ? d.groups[item.groupId] : undefined;
      if (from && (from.meta?.['component'] !== undefined || from.componentId))
        throw new CommandError(
          'INVALID_STATE',
          'That belongs to a component: ungroup the component first',
        );
      if (from) from.memberIds = from.memberIds.filter((m) => m !== id);
      if (target) {
        item.groupId = target.id;
        if (!target.memberIds.includes(id)) target.memberIds.push(id);
      } else delete item.groupId;
    }
  },
});

export const groupUngroup = defineCommand({
  type: 'group.ungroup',
  payload: z.strictObject({ id: IdSchema }),
  label: () => 'Ungroup',
  apply(d, { id }) {
    const g = d.groups[id];
    if (!g) throw new CommandError('NOT_FOUND', `Group ${id} does not exist`);
    if (isDefinition(g))
      throw new CommandError(
        'INVALID_STATE',
        'A component definition cannot be ungrouped; delete the component instead',
      );
    for (const m of g.memberIds) {
      const member = d.assemblies[m] ?? d.parts[m];
      if (member?.groupId === id) delete member.groupId;
    }
    delete d.groups[id];
  },
});

/** Makes parts that already exist into the first instance of a new component, keeping a hidden master copy of them as its definition. */
export const componentCreate = defineCommand({
  type: 'component.create',
  payload: z.strictObject({
    definitionId: IdSchema,
    instanceId: IdSchema,
    name: z.string().min(1),
    phaseCreatedId: IdSchema,
    partIds: z.array(IdSchema).min(1),
    /** Ids for the master copies, in the same order as `partIds`. */
    definitionPartIds: z.array(IdSchema).min(1),
    /** Where the component's own frame is in the project: the master copies are stored relative to it. */
    origin: TransformSchema,
  }),
  label: (p) => `Make component "${p.name}"`,
  apply(d, p) {
    if (p.partIds.length !== p.definitionPartIds.length)
      throw new CommandError('INVALID_PAYLOAD', 'One master copy is needed for each part');
    requireNew(d.groups[p.definitionId] !== undefined, 'Group', p.definitionId);
    requireNew(d.groups[p.instanceId] !== undefined, 'Group', p.instanceId);
    requirePhase(d, p.phaseCreatedId);
    requireUngrouped(d, p.partIds);
    const toLocal = invertTransform(p.origin);
    p.partIds.forEach((id, i) => {
      const src = requirePart(d, id);
      const copyId = p.definitionPartIds[i]!;
      requireNew(d.parts[copyId] !== undefined, 'Part', copyId);
      const {
        ownerAssemblyId: _o,
        groupId: _g,
        hostRef: _h,
        ...rest
      } = JSON.parse(JSON.stringify(src)) as typeof src;
      d.parts[copyId] = {
        ...rest,
        id: copyId,
        transform: composeTransforms(toLocal, src.transform),
        hidden: true,
        groupId: p.definitionId,
      };
      src.groupId = p.instanceId;
    });
    d.groups[p.definitionId] = {
      id: p.definitionId,
      name: p.name,
      phaseCreatedId: p.phaseCreatedId,
      memberIds: [...p.definitionPartIds],
      componentId: p.definitionId,
      meta: { component: 'definition' },
    };
    d.groups[p.instanceId] = {
      id: p.instanceId,
      name: p.name,
      phaseCreatedId: p.phaseCreatedId,
      memberIds: [...p.partIds],
      componentId: p.definitionId,
      transform: p.origin,
    };
  },
});

function definitionOf(d: Doc, id: string) {
  const g = d.groups[id];
  if (!g || !isDefinition(g)) throw new CommandError('NOT_FOUND', `Component ${id} does not exist`);
  return g;
}

/** Writes the definition's parts into the project as an instance at `transform`. */
function instantiate(
  d: Doc,
  def: ReturnType<typeof definitionOf>,
  instanceId: string,
  partIds: readonly string[],
  transform: z.infer<typeof TransformSchema>,
  phaseCreatedId: string,
): void {
  if (partIds.length !== def.memberIds.length)
    throw new CommandError(
      'INVALID_PAYLOAD',
      'One new part id is needed for each part of the component',
    );
  def.memberIds.forEach((memberId, i) => {
    const master = requirePart(d, memberId);
    const id = partIds[i]!;
    requireNew(d.parts[id] !== undefined, 'Part', id);
    const {
      hidden: _hidden,
      ownerAssemblyId: _o,
      groupId: _g,
      hostRef: _h,
      ...rest
    } = JSON.parse(JSON.stringify(master)) as typeof master;
    d.parts[id] = {
      ...rest,
      id,
      phaseCreatedId,
      transform: composeTransforms(transform, master.transform),
      groupId: instanceId,
    };
  });
}

export const componentInsert = defineCommand({
  type: 'component.insert',
  payload: z.strictObject({
    definitionId: IdSchema,
    instanceId: IdSchema,
    partIds: z.array(IdSchema).min(1),
    transform: TransformSchema,
    phaseCreatedId: IdSchema,
  }),
  label: () => 'Insert component',
  apply(d, p) {
    const def = definitionOf(d, p.definitionId);
    requireNew(d.groups[p.instanceId] !== undefined, 'Group', p.instanceId);
    requirePhase(d, p.phaseCreatedId);
    instantiate(d, def, p.instanceId, p.partIds, p.transform, p.phaseCreatedId);
    d.groups[p.instanceId] = {
      id: p.instanceId,
      name: def.name,
      phaseCreatedId: p.phaseCreatedId,
      memberIds: [...p.partIds],
      componentId: p.definitionId,
      transform: p.transform,
    };
  },
});

/** After the definition was edited: every instance is rebuilt from it, where it stands. */
export const componentSync = defineCommand({
  type: 'component.sync',
  payload: z.strictObject({
    definitionId: IdSchema,
    /** For each instance, ids for its new parts (one per part of the definition). */
    newIds: z.record(IdSchema, z.array(IdSchema)),
  }),
  label: () => 'Update component instances',
  apply(d, p) {
    const def = definitionOf(d, p.definitionId);
    const instances = Object.values(d.groups).filter(
      (g) => g.componentId === p.definitionId && !isDefinition(g),
    );
    for (const g of instances) {
      const ids = p.newIds[g.id];
      if (!ids)
        throw new CommandError('INVALID_PAYLOAD', `New part ids for instance ${g.id} are missing`);
      const phase = g.phaseCreatedId;
      const at = g.transform ?? {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
      };
      for (const old of g.memberIds) delete d.parts[old];
      instantiate(d, def, g.id, ids, at, phase);
      g.memberIds = [...ids];
    }
  },
});

/** Shows the master copies of a component so they can be edited, or hides them again. */
export const componentSetEditing = defineCommand({
  type: 'component.setEditing',
  payload: z.strictObject({ definitionId: IdSchema, editing: z.boolean() }),
  label: (p) => (p.editing ? 'Edit component' : 'Finish editing component'),
  apply(d, p) {
    const def = definitionOf(d, p.definitionId);
    for (const id of def.memberIds) {
      const part = d.parts[id];
      if (!part) continue;
      if (p.editing) delete part.hidden;
      else part.hidden = true;
    }
  },
});

export const componentDelete = defineCommand({
  type: 'component.delete',
  payload: z.strictObject({ definitionId: IdSchema }),
  label: () => 'Delete component',
  apply(d, p) {
    const def = definitionOf(d, p.definitionId);
    const used = Object.values(d.groups).some(
      (g) => g.componentId === p.definitionId && !isDefinition(g),
    );
    if (used)
      throw new CommandError(
        'INVALID_STATE',
        'This component is still used: ungroup or delete its instances first',
      );
    for (const id of def.memberIds) delete d.parts[id];
    delete d.groups[p.definitionId];
  },
});

// ───────────────────────────── catalog ─────────────────────────────

/** A price for this project only: it overrides the catalog's price without touching the catalog (materials-catalog.md §5). */
export const catalogSetPrice = defineCommand({
  type: 'catalog.setPrice',
  payload: z.strictObject({ catalogItemId: z.string(), variantId: z.string(), price: Price }),
  label: () => 'Set project price',
  apply(d, p) {
    const list = (d.catalog.priceOverrides ??= []);
    const i = list.findIndex(
      (o) => o.catalogItemId === p.catalogItemId && o.variantId === p.variantId,
    );
    if (i >= 0) list[i] = p;
    else list.push(p);
  },
});

/** Adds an item of the project's own (a piece of furniture someone designed, a custom appliance size). It is saved inside the project file. */
export const catalogAddItem = defineCommand({
  type: 'catalog.addItem',
  payload: z.strictObject({ item: CatalogItem }),
  label: (p) => `Add "${p.item.name}" to the catalog`,
  apply(d, p) {
    if (d.catalog.items.some((i) => i.id === p.item.id))
      throw new Error(`There is already a catalog item "${p.item.id}"`);
    d.catalog.items.push({ ...p.item, source: 'project' });
  },
});

export const catalogRemoveItem = defineCommand({
  type: 'catalog.removeItem',
  payload: z.strictObject({ catalogItemId: z.string() }),
  label: () => 'Remove the project item from the catalog',
  apply(d, p) {
    const i = d.catalog.items.findIndex((x) => x.id === p.catalogItemId);
    if (i < 0) throw new Error(`There is no project item "${p.catalogItemId}"`);
    d.catalog.items.splice(i, 1);
  },
});

export const catalogClearPrice = defineCommand({
  type: 'catalog.clearPrice',
  payload: z.strictObject({ catalogItemId: z.string(), variantId: z.string() }),
  label: () => 'Use catalog price',
  apply(d, p) {
    const list = d.catalog.priceOverrides;
    if (!list) return;
    const kept = list.filter(
      (o) => !(o.catalogItemId === p.catalogItemId && o.variantId === p.variantId),
    );
    if (kept.length === list.length) return;
    if (kept.length === 0) delete d.catalog.priceOverrides;
    else d.catalog.priceOverrides = kept;
  },
});

/** Every command shipped with `@homecad/core`. Register them all with `bus.registerAll(builtinCommands)`. */
export const builtinCommands = [
  projectRename,
  settingsUpdate,
  structureCreate,
  levelCreate,
  levelUpdate,
  levelDelete,
  structureUpdate,
  structureDelete,
  assemblyCreate,
  assemblyUpdateParams,
  assemblyPlace,
  assemblyUpdate,
  assemblySetOverride,
  assemblySetRelations,
  assemblyRetargetOverride,
  assemblyExplode,
  assemblyRestore,
  groupNew,
  groupRename,
  groupMoveItems,
  assemblyDelete,
  partCreate,
  partPlace,
  partUpdate,
  partDelete,
  layerCreate,
  layerUpdate,
  layerDelete,
  siteUpdate,
  scopeCreate,
  scopeUpdate,
  scopeDelete,
  syncPublished,
  viewCreate,
  viewUpdate,
  viewDelete,
  sheetCreate,
  underlayAdd,
  underlayUpdate,
  underlayRemove,
  phaseCreate,
  phaseUpdate,
  phaseMove,
  phaseDelete,
  entityDemolish,
  entityRestore,
  optionCreateSet,
  optionAdd,
  optionSelect,
  optionAssign,
  optionAccept,
  sheetUpdate,
  sheetDelete,
  annotationCreate,
  annotationUpdate,
  annotationDelete,
  catalogSetPrice,
  catalogClearPrice,
  catalogAddItem,
  catalogRemoveItem,
  groupCreate,
  groupUngroup,
  componentCreate,
  componentInsert,
  componentSync,
  componentSetEditing,
  componentDelete,
] as const;
