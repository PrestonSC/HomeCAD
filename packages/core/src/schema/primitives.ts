import { z } from 'zod';
import { ID_PATTERN } from '../ids';

export const IdSchema = z.string().regex(ID_PATTERN, 'Expected a 26-character ULID');
export const Timestamp = z.iso.datetime({ offset: true });
export const RoleKey = z.string().min(1);

export const Vec2Schema = z.strictObject({ x: z.number(), y: z.number() });
export const Vec3Schema = z.strictObject({ x: z.number(), y: z.number(), z: z.number() });
export const QuatSchema = z.strictObject({
  x: z.number(),
  y: z.number(),
  z: z.number(),
  w: z.number(),
});
export const TransformSchema = z.strictObject({ position: Vec3Schema, rotation: QuatSchema });

/** CCW outer ring, optional CW holes. Closed implicitly. */
export const Polygon2 = z.strictObject({
  outer: z.array(Vec2Schema).min(3),
  holes: z.array(z.array(Vec2Schema).min(3)).optional(),
});
/** `bulges[i]` is the DXF-style arc bulge of segment i. */
export const Polyline2 = z.strictObject({
  points: z.array(Vec2Schema).min(2),
  closed: z.boolean(),
  bulges: z.array(z.number()).optional(),
});

export const HostRef = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('level'), levelId: IdSchema }),
  z.strictObject({ kind: z.literal('site') }),
  z.strictObject({ kind: z.literal('assembly'), assemblyId: IdSchema }),
]);

export const Lod = z.enum(['massing', 'framing', 'full']);

/** Fields shared by every authored entity (domain-model.md §2). */
export const entityBaseShape = {
  id: IdSchema,
  name: z.string().optional(),
  layerId: IdSchema.optional(),
  phaseCreatedId: IdSchema,
  phaseDemolishedId: IdSchema.nullable().optional(),
  optionId: IdSchema.nullable().optional(),
  locked: z.boolean().optional(),
  hidden: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  notes: z.string().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
} as const;

export type Timestamp = z.infer<typeof Timestamp>;
export type RoleKey = z.infer<typeof RoleKey>;
export type Polygon2 = z.infer<typeof Polygon2>;
export type Polyline2 = z.infer<typeof Polyline2>;
export type HostRef = z.infer<typeof HostRef>;
export type Lod = z.infer<typeof Lod>;
