import { z } from 'zod';
import { IdSchema, Polygon2, TransformSchema, Vec2Schema, Vec3Schema } from './primitives';

const Bearing = z.strictObject({
  ns: z.enum(['N', 'S']),
  deg: z.number().int().min(0).max(90),
  min: z.number().int().min(0).max(59),
  sec: z.number().min(0).lt(60),
  ew: z.enum(['E', 'W']),
});

export const SurveyCall = z.strictObject({
  kind: z.enum(['line', 'curve']),
  bearing: Bearing.optional(),
  distance: z.number().positive().optional(),
  curve: z
    .strictObject({
      radius: z.number().positive(),
      arcLength: z.number().positive().optional(),
      chordBearing: Bearing.optional(),
      chordLength: z.number().positive().optional(),
      direction: z.enum(['L', 'R']),
    })
    .optional(),
});

export const Boundary = z.strictObject({
  polygon: z.array(Vec2Schema).min(3),
  source: z.enum(['drawn', 'metesAndBounds', 'geojson']),
  calls: z.array(SurveyCall).optional(),
  pointOfBeginning: Vec2Schema.optional(),
  closureError: z.number().min(0).optional(),
});

export const Terrain = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('flat'), elevation: z.number() }),
  z.strictObject({
    kind: z.literal('plane'),
    origin: Vec3Schema,
    slopeX: z.number(),
    slopeY: z.number(),
  }),
  z.strictObject({
    kind: z.literal('tin'),
    points: z.array(Vec3Schema).min(3),
    breaklines: z.array(z.array(Vec3Schema).min(2)).optional(),
    boundary: z.array(Vec2Schema).min(3).optional(),
  }),
]);

export const Underlay = z.strictObject({
  id: IdSchema,
  kind: z.enum(['image', 'pdf', 'dxf']),
  assetPath: z.string().regex(/^assets\//),
  transform: TransformSchema,
  scale: z.number().positive(),
  opacity: z.number().min(0).max(1),
  levelId: IdSchema.optional(),
  locked: z.boolean(),
  page: z.number().int().min(1).optional(),
});

export const Site = z.strictObject({
  trueNorthAngle: z.number(),
  location: z
    .strictObject({
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
      elevationM: z.number().optional(),
    })
    .optional(),
  boundary: Boundary.optional(),
  terrain: Terrain,
  setbacks: z.array(
    z.strictObject({
      edgeIndex: z.number().int().min(0),
      distance: z.number().min(0),
      label: z.string().optional(),
    }),
  ),
  easements: z.array(z.strictObject({ polygon: Polygon2, label: z.string().optional() })),
  underlays: z.array(Underlay),
});

export type Site = z.infer<typeof Site>;
export type Terrain = z.infer<typeof Terrain>;
export type Boundary = z.infer<typeof Boundary>;
export type SurveyCall = z.infer<typeof SurveyCall>;
export type Underlay = z.infer<typeof Underlay>;
