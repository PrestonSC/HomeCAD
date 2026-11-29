import { z } from 'zod';
import { CatalogItem, Price } from './catalog-item';
import { Annotation, DrawingSheet, SavedView } from './views';
import { Assembly, Group, Level, Part, Structure } from './entities';
import { IdSchema, Lod, Timestamp } from './primitives';
import { Site } from './site';

export const SCHEMA_VERSION = 1 as const;

export const Phase = z.strictObject({
  id: IdSchema,
  name: z.string(),
  kind: z.enum(['existing', 'new']),
  order: z.number().int().min(0),
  color: z.string().optional(),
});

export const OptionSet = z.strictObject({
  id: IdSchema,
  name: z.string(),
  optionIds: z.array(IdSchema).min(2),
  primaryOptionId: IdSchema,
});

export const DesignOption = z.strictObject({
  id: IdSchema,
  setId: IdSchema,
  name: z.string(),
  description: z.string().optional(),
});

export const Layer = z.strictObject({
  id: IdSchema,
  name: z.string(),
  color: z.string().optional(),
  visible: z.boolean().optional(),
  locked: z.boolean().optional(),
});

export const ProjectSettings = z.strictObject({
  unitSystem: z.enum(['imperial', 'metric']),
  imperialPrecision: z.union([z.literal(16), z.literal(32), z.literal(64)]),
  metricPrecision: z.union([z.literal(0), z.literal(1)]),
  currentPhaseId: IdSchema,
  activeOptionSelection: z.record(z.string(), IdSchema),
  defaults: z.strictObject({
    wallHeight: z.number().positive(),
    studSpacing: z.number().positive(),
    joistSpacing: z.number().positive(),
    lod: Lod,
    sawKerf: z.number().min(0),
    frostDepth: z.number().min(0).optional(),
    codeEdition: z.string().optional(),
  }),
  wasteFactors: z.record(z.string(), z.number().min(0).max(1)),
  catalogIds: z.array(z.string()),
  taxRate: z.number().min(0).max(1).optional(),
  autosaveSeconds: z.number().int().min(10).optional(),
});

export const MaterialScope = z.strictObject({
  id: IdSchema,
  name: z.string(),
  include: z.strictObject({
    kind: z.enum(['all', 'phase', 'option', 'assemblies', 'level', 'structure', 'selection']),
    phaseId: IdSchema.optional(),
    optionId: IdSchema.optional(),
    ids: z.array(IdSchema).optional(),
    levelId: IdSchema.optional(),
    structureId: IdSchema.optional(),
    partIds: z.array(z.string()).optional(),
  }),
  phaseFilter: z.enum(['newOnly', 'all']),
  optionSelection: z.record(z.string(), IdSchema).optional(),
  groupBy: z.enum(['category', 'department', 'assembly', 'phase']),
  optimizer: z.strictObject({
    kerf: z.number().min(0),
    minOffcut: z.number().min(0),
    allowMixedLengths: z.boolean(),
    preferVariants: z.record(z.string(), z.array(z.string())).optional(),
  }),
});

export const PublishedList = z.strictObject({
  remoteListId: z.uuid(),
  revision: z.number().int().min(1),
  publishedAt: Timestamp,
});

/** The whole `project.json` (docs/design/domain-model.md; schemas/project.schema.json). */
export const ProjectDocument = z.strictObject({
  $schema: z.string().optional(),
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: IdSchema,
  name: z.string().min(1),
  description: z.string().optional(),
  address: z.string().optional(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
  settings: ProjectSettings,
  site: Site,
  structures: z.record(z.string(), Structure),
  levels: z.record(z.string(), Level),
  assemblies: z.record(z.string(), Assembly),
  parts: z.record(z.string(), Part),
  groups: z.record(z.string(), Group),
  annotations: z.record(z.string(), Annotation),
  phases: z.array(Phase).min(1),
  optionSets: z.record(z.string(), OptionSet),
  options: z.record(z.string(), DesignOption),
  layers: z.record(z.string(), Layer),
  views: z.record(z.string(), SavedView),
  sheets: z.record(z.string(), DrawingSheet),
  catalog: z.strictObject({
    items: z.array(CatalogItem),
    priceOverrides: z
      .array(z.strictObject({ catalogItemId: z.string(), variantId: z.string(), price: Price }))
      .optional(),
  }),
  materialScopes: z.record(z.string(), MaterialScope),
  sync: z.strictObject({ publishedLists: z.record(z.string(), PublishedList) }),
  meta: z.record(z.string(), z.unknown()).optional(),
});

export type Phase = z.infer<typeof Phase>;
export type OptionSet = z.infer<typeof OptionSet>;
export type DesignOption = z.infer<typeof DesignOption>;
export type Layer = z.infer<typeof Layer>;
export type ProjectSettings = z.infer<typeof ProjectSettings>;
export type MaterialScope = z.infer<typeof MaterialScope>;
export type ProjectDocument = z.infer<typeof ProjectDocument>;
