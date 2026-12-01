import { z } from 'zod';
import { entityBaseShape, IdSchema, Polygon2, RoleKey, Vec2Schema, Vec3Schema } from './primitives';

export const GeomRef = z.union([
  z.strictObject({
    entityId: z.string(),
    roleKey: RoleKey.optional(),
    feature: z.enum(['start', 'end', 'mid', 'center', 'face', 'edge']),
    index: z.number().int().min(0).optional(),
  }),
  z.strictObject({ point: Vec3Schema }),
]);

export const Annotation = z.strictObject({
  ...entityBaseShape,
  kind: z.enum([
    'dimension',
    'text',
    'leader',
    'tag',
    'sectionMarker',
    'elevationMarker',
    'region',
    'sketch',
  ]),
  viewId: IdSchema.nullable().optional(),
  levelId: IdSchema.nullable().optional(),
  style: z.enum(['linear', 'aligned', 'angular', 'radial']).optional(),
  refs: z.array(GeomRef).optional(),
  offset: z.number().optional(),
  textOverride: z.string().optional(),
  position: Vec3Schema.optional(),
  direction: Vec3Schema.optional(),
  points: z.array(Vec3Schema).optional(),
  text: z.string().optional(),
  size: z.number().positive().optional(),
  targetId: z.string().optional(),
  template: z.string().optional(),
  polygon: Polygon2.optional(),
  label: z.string().optional(),
  hatch: z.string().optional(),
  /** A sketch's last point joins its first: it outlines a shape (a room, a pad) rather than a line. */
  closed: z.boolean().optional(),
});

export const SavedView = z.strictObject({
  id: IdSchema,
  name: z.string(),
  kind: z.enum(['perspective', 'ortho3d', 'plan', 'elevation', 'section', 'detail']),
  camera: z.strictObject({
    position: Vec3Schema,
    target: Vec3Schema,
    up: Vec3Schema,
    fov: z.number().optional(),
    orthoHeight: z.number().optional(),
  }),
  levelId: IdSchema.optional(),
  cutHeight: z.number().optional(),
  viewDepth: z.number().optional(),
  clip: z
    .strictObject({
      box: z.strictObject({ min: Vec3Schema, max: Vec3Schema }).optional(),
      plane: z.strictObject({ origin: Vec3Schema, normal: Vec3Schema }).optional(),
    })
    .optional(),
  phaseId: IdSchema,
  phaseFilter: z.enum(['complete', 'existingDemo', 'newOnly', 'allPhases']).optional(),
  optionSelection: z.record(z.string(), IdSchema),
  style: z.enum(['shaded', 'realistic', 'wireframe', 'hiddenLine', 'xray']),
  colorBy: z.enum(['material', 'phase', 'assembly', 'layer']).optional(),
  hiddenLayerIds: z.array(IdSchema).optional(),
  hiddenEntityIds: z.array(z.string()).optional(),
  scale: z.number().positive().optional(),
});

export const DrawingSheet = z.strictObject({
  id: IdSchema,
  name: z.string(),
  number: z.string().optional(),
  size: z.enum([
    'letter',
    'tabloid',
    'arch-a',
    'arch-b',
    'arch-c',
    'arch-d',
    'a4',
    'a3',
    'a2',
    'a1',
  ]),
  orientation: z.enum(['landscape', 'portrait']),
  titleBlock: z.record(z.string(), z.string()),
  viewports: z.array(
    z.strictObject({
      viewId: IdSchema,
      position: Vec2Schema,
      scale: z.number().positive(),
      crop: Polygon2.optional(),
    }),
  ),
});

export type GeomRef = z.infer<typeof GeomRef>;
export type Annotation = z.infer<typeof Annotation>;
export type SavedView = z.infer<typeof SavedView>;
export type DrawingSheet = z.infer<typeof DrawingSheet>;
