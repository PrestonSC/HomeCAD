import { z } from 'zod';
import { Vec2Schema, Vec3Schema } from './primitives';

/**
 * Catalog item schema. It lives in `core` (not `catalog`) because project files embed snapshots of the
 * items they use, and `catalog` depends on `core`. `@homecad/catalog` builds loading/resolution on top.
 * Mirrors schemas/catalog.schema.json `$defs/catalogItem`.
 */
const pos = z.number().positive();

export const CatalogCategory = z.enum([
  'lumber',
  'pt-lumber',
  'engineered',
  'sheet',
  'masonry',
  'concrete',
  'aggregate',
  'fastener',
  'hardware',
  'decking',
  'trim',
  'roofing',
  'siding',
  'insulation',
  'drywall',
  'paint',
  'flooring',
  'tile',
  'door',
  'window',
  'plumbing',
  'electrical',
  'landscape',
  'pool',
  'furniture',
  'appliance',
  'misc',
]);
export const CatalogKind = z.enum(['linear', 'sheet', 'unit', 'bulk', 'coverage']);
export const PurchaseUnit = z.enum([
  'piece',
  'sheet',
  'box',
  'bag',
  'bundle',
  'roll',
  'gallon',
  'quart',
  'cuyd',
  'ton',
  'lb',
  'pallet',
  'square',
  'each',
  'linearFt',
  'sqft',
]);

export const Price = z.strictObject({
  amount: z.number().min(0),
  currency: z.string(),
  asOf: z.string().optional(),
  source: z.string().optional(),
});

export const Variant = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9_.-]*$/),
  label: z.string(),
  length: pos.optional(),
  sheetSize: z.strictObject({ width: pos, length: pos }).optional(),
  yield: z
    .strictObject({
      count: pos.optional(),
      volume: pos.optional(),
      area: pos.optional(),
      length: pos.optional(),
    })
    .refine(
      (y) => Object.values(y).some((v) => v !== undefined),
      'yield needs at least one property',
    )
    .optional(),
  purchaseUnit: PurchaseUnit,
  price: Price.optional(),
  sku: z.record(z.string(), z.string()).optional(),
  default: z.boolean().optional(),
});

export const ProfileShape = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('rect'),
    width: pos,
    thickness: pos,
    edge: z.enum(['square', 'eased', 'rounded']).optional(),
  }),
  z.strictObject({ type: z.literal('round'), diameter: pos, wall: pos.optional() }),
  z.strictObject({ type: z.literal('polygon'), points: z.array(Vec2Schema).min(3) }),
]);

export const FastenerSpec = z.strictObject({
  type: z.enum(['nail', 'screw', 'bolt', 'lag', 'anchor', 'staple']),
  length: pos,
  diameter: pos,
  head: z.enum(['flat', 'hex', 'pan', 'trim', 'carriage', 'washer']),
});

export const CatalogItem = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)+$/),
    name: z.string().min(1),
    category: CatalogCategory,
    kind: CatalogKind,
    nominal: z.string().optional(),
    tags: z.array(z.string()).optional(),
    source: z.enum(['seed', 'user', 'project', 'snapshot']).optional(),
    snapshotOf: z.string().optional(),
    spec: z
      .strictObject({
        species: z.string().optional(),
        grade: z.string().optional(),
        treatment: z.string().optional(),
        rating: z.string().optional(),
        color: z.string().optional(),
        brand: z.string().optional(),
        model: z.string().optional(),
      })
      .optional(),
    profile: ProfileShape.optional(),
    sheet: z
      .strictObject({
        width: pos,
        length: pos,
        thickness: pos,
        grain: z.enum(['length', 'width', 'none']),
      })
      .optional(),
    unit: z
      .strictObject({
        shape: z.enum(['box', 'cylinder', 'mesh', 'fastener']),
        size: Vec3Schema,
        insertion: z.enum(['bottomCenter', 'origin']).optional(),
        asset: z.string().optional(),
        /** A built-in model that draws it in detail (`fridge:french`, `bed`, `cabinet:base`): the item is then counted but not drawn as a block. */
        model: z.string().optional(),
        fastener: FastenerSpec.optional(),
        /**
         * A hollow concrete block: vertical cores straight through, between the face shells (the two long sides), the end shells
         * and, in a two-core block, a web across the middle. All in mm. A box shape without this is solid.
         */
        hollow: z
          .strictObject({
            faceShell: pos,
            endShell: pos,
            web: pos,
            cores: z.union([z.literal(1), z.literal(2)]),
          })
          .optional(),
      })
      .optional(),
    bulk: z.strictObject({ density: pos.optional() }).optional(),
    coverage: z.strictObject({ coatsDefault: z.number().int().min(1).optional() }).optional(),
    variants: z.array(Variant).min(1),
    appearance: z
      .strictObject({
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
        texture: z.string().optional(),
        roughness: z.number().min(0).max(1).optional(),
        metalness: z.number().min(0).max(1).optional(),
      })
      .optional(),
    store: z
      .strictObject({ department: z.string().optional(), aisleHint: z.string().optional() })
      .optional(),
    wasteFactor: z.number().min(0).max(1).optional(),
  })
  .superRefine((item, ctx) => {
    const need = { linear: 'profile', sheet: 'sheet', unit: 'unit' } as const;
    if (item.kind === 'linear' || item.kind === 'sheet' || item.kind === 'unit') {
      const key = need[item.kind];
      if (item[key] === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `${item.kind} items require '${key}'`,
        });
      }
    }
  });

export type CatalogItem = z.infer<typeof CatalogItem>;
export type CatalogVariant = z.infer<typeof Variant>;
export type CatalogCategory = z.infer<typeof CatalogCategory>;
export type CatalogKind = z.infer<typeof CatalogKind>;
export type PurchaseUnit = z.infer<typeof PurchaseUnit>;
export type Price = z.infer<typeof Price>;
