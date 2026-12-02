import { z } from 'zod';
import {
  entityBaseShape,
  HostRef,
  IdSchema,
  Lod,
  Polygon2,
  RoleKey,
  TransformSchema,
  Vec2Schema,
  Vec3Schema,
} from './primitives';

// ───────────────────────────── structures & levels ─────────────────────────────

export const Structure = z.strictObject({
  ...entityBaseShape,
  kind: z.enum(['house', 'garage', 'shed', 'pergola', 'other']),
  transform: TransformSchema,
  levelIds: z.array(IdSchema),
});

export const Level = z.strictObject({
  ...entityBaseShape,
  structureId: IdSchema,
  elevation: z.number(),
  height: z.number().positive(),
  defaultWallHeight: z.number().positive().optional(),
});

// ───────────────────────────── part building blocks ─────────────────────────────

export const FinishRef = z.strictObject({
  catalogItemId: z.string(),
  face: z
    .enum(['top', 'bottom', 'left', 'right', 'start', 'end', 'all', 'exterior', 'interior'])
    .optional(),
  coats: z.number().int().min(1).optional(),
  color: z.string().optional(),
  colorName: z.string().optional(),
});

export const FasteningSpec = z.strictObject({
  rules: z.array(
    z.strictObject({
      catalogItemId: z.string(),
      pattern: z.enum(['perInch', 'perJoint', 'perSqFt', 'count']),
      value: z.number().min(0),
      display: z.enum(['hidden', 'instanced']).optional(),
    }),
  ),
  /**
   * What lies behind a sheet, in the sheet's own frame, so drawn nails and screws go into it and not into nothing: the lines of the
   * framing that runs up the sheet (`x`: the stud at x, from y0 to y1) and across it (`y`: the plate or header at y, from x0 to x1).
   * Only for display: the material list counts from the rules.
   */
  supports: z
    .strictObject({
      x: z.array(z.strictObject({ at: z.number(), from: z.number(), to: z.number() })),
      y: z.array(z.strictObject({ at: z.number(), from: z.number(), to: z.number() })),
    })
    .optional(),
  /**
   * How the fasteners are driven into a board: through its face (the default), or `ends`: through the framing at each end into the end
   * of the board (the nails through a joist into a block), drawn at both ends.
   */
  drive: z.enum(['face', 'ends']).optional(),
});

export const PartFace = z.enum(['top', 'bottom', 'left', 'right', 'start', 'end']);
const End = z.enum(['start', 'end']);
const pos = z.number().positive();

export const PartOp = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('miter'),
    end: End,
    angle: z.number(),
    axis: z.enum(['width', 'thickness']),
  }),
  z.strictObject({
    op: z.literal('bevel'),
    end: End,
    angle: z.number(),
    axis: z.enum(['width', 'thickness']),
  }),
  z.strictObject({ op: z.literal('compound'), end: End, miter: z.number(), bevel: z.number() }),
  z.strictObject({
    op: z.literal('notch'),
    at: z.number(),
    width: pos,
    depth: pos,
    face: PartFace,
    along: z.enum(['length', 'width']).optional(),
  }),
  z.strictObject({
    op: z.literal('dado'),
    at: z.number(),
    width: pos,
    depth: pos,
    face: PartFace,
    along: z.enum(['length', 'width']).optional(),
  }),
  z.strictObject({
    op: z.literal('rabbet'),
    at: z.number(),
    width: pos,
    depth: pos,
    face: PartFace,
    along: z.enum(['length', 'width']).optional(),
  }),
  z.strictObject({
    op: z.literal('birdsmouth'),
    at: z.number(),
    seatDepth: pos,
    plumbAngle: z.number(),
  }),
  /**
   * A triangle taken out of one long edge, right through the thickness: its base runs along the edge from `from` to `to`
   * (measured from the board's start) and its tip is `depth` into the board at `apexAt`. `y+` and `y-` are the board's two
   * edges across its width. This is the notch of a cut stair stringer.
   */
  z.strictObject({
    op: z.literal('wedge'),
    edge: z.enum(['y+', 'y-']),
    from: z.number(),
    to: z.number(),
    apexAt: z.number(),
    depth: pos,
  }),
  z.strictObject({
    op: z.literal('hole'),
    center: Vec2Schema,
    face: PartFace,
    diameter: pos,
    depth: pos.optional(),
  }),
  z.strictObject({
    op: z.literal('taper'),
    from: z.number(),
    to: z.number(),
    startWidth: z.number().min(0),
    endWidth: z.number().min(0),
  }),
  z.strictObject({
    op: z.literal('cutPlane'),
    plane: z.strictObject({ origin: Vec3Schema, normal: Vec3Schema }),
  }),
  z.strictObject({ op: z.literal('subtractSolid'), solidRef: z.string() }),
]);

export const PartDims = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('linear'),
    length: pos,
    ripWidth: pos.optional(),
    ripThickness: pos.optional(),
  }),
  z.strictObject({
    kind: z.literal('sheet'),
    outline: Polygon2,
    thicknessOverride: pos.optional(),
    grainAngle: z.number().optional(),
  }),
  z.strictObject({ kind: z.literal('unit') }),
  z.strictObject({ kind: z.literal('cutUnit'), outline: Polygon2 }),
  z.strictObject({
    kind: z.literal('bulk'),
    volume: z.discriminatedUnion('mode', [
      z.strictObject({ mode: z.literal('solid'), solidRef: z.string() }),
      z.strictObject({ mode: z.literal('explicit'), mm3: z.number().min(0) }),
    ]),
  }),
  z.strictObject({
    kind: z.literal('coverage'),
    area: z.number().min(0),
    surfaceRef: z.string().optional(),
  }),
]);

export const PartOverride = z.strictObject({
  suppress: z.boolean().optional(),
  catalogItemId: z.string().optional(),
  variantId: z.string().optional(),
  transformDelta: TransformSchema.optional(),
  dims: z.record(z.string(), z.unknown()).optional(),
  extraOps: z.array(PartOp).optional(),
  finish: z.array(FinishRef).optional(),
  phaseCreatedId: IdSchema.optional(),
  phaseDemolishedId: IdSchema.nullable().optional(),
  notes: z.string().optional(),
});

// ───────────────────────────── assemblies & parts ─────────────────────────────

export const AssemblyType = z.enum([
  'wall',
  'opening',
  'wallBox',
  'closet',
  'ceilingFixture',
  'rack',
  'floor',
  'slab',
  'roof',
  'stair',
  'deck',
  'railing',
  'patio',
  'masonryWall',
  'retainingWall',
  'fence',
  'foundation',
  'footing',
  'pool',
  'yardZone',
  'path',
  'tree',
  'plant',
  'gradingPad',
  'edging',
  'ceiling',
  'trimRun',
  'flooring',
  'tile',
  'veneer',
  'paint',
  'cabinetRun',
  'fixture',
  'pipeRun',
  'cableRun',
  'ductRun',
  'furnishing',
]);

export const Relation = z
  .strictObject({
    kind: z.enum(['joins', 'hosts', 'attachedTo', 'bearsOn', 'clipsTo']),
    otherId: IdSchema.optional(),
    childId: IdSchema.optional(),
    atEnd: End.optional(),
    otherAt: z.enum(['start', 'end', 'mid']).optional(),
    style: z.enum(['butt', 'lap', 'miter', 'california', 'three-stud']).optional(),
    via: z.enum(['ledger', 'bearing', 'fastened']).optional(),
  })
  .superRefine((r, ctx) => {
    const need = r.kind === 'hosts' ? 'childId' : 'otherId';
    if (r[need] === undefined)
      ctx.addIssue({
        code: 'custom',
        path: [need],
        message: `'${r.kind}' relations require '${need}'`,
      });
  });

export const Assembly = z.strictObject({
  ...entityBaseShape,
  type: AssemblyType,
  typeVersion: z.number().int().min(1),
  host: HostRef,
  placement: TransformSchema,
  /** Validated per `(type, typeVersion)` by that generator's own zod schema, not here. */
  params: z.record(z.string(), z.unknown()),
  relations: z.array(Relation),
  overrides: z.record(RoleKey, PartOverride),
  orphanedOverrides: z.record(RoleKey, PartOverride).optional(),
  lod: Lod.optional(),
  /** The group this assembly belongs to (a way to select, hide and tidy assemblies together). */
  groupId: IdSchema.nullable().optional(),
});

export const Part = z.strictObject({
  ...entityBaseShape,
  catalogItemId: z.string(),
  variantId: z.string().optional(),
  ownerAssemblyId: IdSchema.nullable().optional(),
  /** The assembly this part was made from by exploding it: the assembly can be rebuilt from its saved settings, replacing these parts. */
  explodedFrom: IdSchema.nullable().optional(),
  groupId: IdSchema.nullable().optional(),
  hostRef: HostRef.optional(),
  transform: TransformSchema,
  dims: PartDims,
  ops: z.array(PartOp),
  finish: z.array(FinishRef).optional(),
  fastening: FasteningSpec.optional(),
});

export const Group = z.strictObject({
  ...entityBaseShape,
  memberIds: z.array(z.string()),
  componentId: z.string().optional(),
  transform: TransformSchema.optional(),
});

export type Structure = z.infer<typeof Structure>;
export type Level = z.infer<typeof Level>;
export type FinishRef = z.infer<typeof FinishRef>;
export type FasteningSpec = z.infer<typeof FasteningSpec>;
export type PartFace = z.infer<typeof PartFace>;
export type PartOp = z.infer<typeof PartOp>;
export type PartDims = z.infer<typeof PartDims>;
export type PartOverride = z.infer<typeof PartOverride>;
export type AssemblyType = z.infer<typeof AssemblyType>;
export type Relation = z.infer<typeof Relation>;
export type Assembly = z.infer<typeof Assembly>;
export type Part = z.infer<typeof Part>;
export type Group = z.infer<typeof Group>;
