import { z } from 'zod';

const Pt = z.object({ x: z.number(), y: z.number() });

/** A pier footing (a round hole with a form tube) or a strip footing under a path. Lengths in mm; z = 0 is the ground. */
export const FootingParams = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('pier'),
    diameter: z.number().positive().default(304.8),
    /** Depth of the hole below the ground; at least the frost depth. */
    depth: z.number().positive().default(914.4),
    /** How far the form tube stands above the ground. */
    above: z.number().min(0).default(0),
    gravelBase: z.number().min(0).default(101.6),
    concreteItem: z.string().default('concrete.mix.general'),
    gravelItem: z.string().default('aggregate.gravel.clean-3_4'),
    tubeItem: z.string().optional(),
  }),
  z.object({
    kind: z.literal('strip'),
    path: z.array(Pt).min(2),
    width: z.number().positive().default(406.4),
    thickness: z.number().positive().default(203.2),
    /** The bottom is this far below the ground. */
    depth: z.number().positive().default(914.4),
    rebar: z
      .object({ item: z.string(), count: z.number().int().min(0) })
      .default({ item: 'concrete.rebar.4', count: 2 }),
    concreteItem: z.string().default('concrete.mix.general'),
  }),
]);
export type FootingParams = z.infer<typeof FootingParams>;

/** Frost depth is a setting, so a new footing starts from it. */
export const TUBE_BY_DIAMETER: ReadonlyArray<readonly [number, string]> = [
  [203.2, 'concrete.sonotube.8in'],
  [254, 'concrete.sonotube.10in'],
  [304.8, 'concrete.sonotube.12in'],
  [406.4, 'concrete.sonotube.16in'],
];
