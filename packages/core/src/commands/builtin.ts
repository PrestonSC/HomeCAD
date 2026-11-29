import type { Draft } from 'immer';
import { z } from 'zod';
import {
  Assembly,
  IdSchema,
  Layer,
  Level,
  Price,
  Part,
  PartDims,
  PartOp,
  PartOverride,
  ProjectSettings,
  RoleKey,
  Structure,
  TransformSchema,
  FasteningSpec,
  FinishRef,
  type ProjectDocument,
} from '../schema';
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
  assemblyCreate,
  assemblyUpdateParams,
  assemblyPlace,
  assemblyUpdate,
  assemblySetOverride,
  assemblyDelete,
  partCreate,
  partPlace,
  partUpdate,
  partDelete,
  layerCreate,
  layerUpdate,
  layerDelete,
  catalogSetPrice,
  catalogClearPrice,
] as const;
