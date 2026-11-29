import { z } from 'zod';

const Pt = z.object({ x: z.number(), y: z.number() });
const Polygon = z.object({
  outer: z.array(Pt).min(3),
  holes: z.array(z.array(Pt).min(3)).optional(),
});

/** A concrete slab on grade. Lengths in mm. The origin is the top of the slab at its outline's frame; the slab goes down. */
export const SlabParams = z.object({
  outline: Polygon,
  thickness: z.number().positive().default(101.6),
  /** A thicker, deeper rim all round, as under a load-bearing edge. */
  thickenedEdge: z
    .object({ width: z.number().positive(), depth: z.number().positive() })
    .optional(),
  /** Compacted layers under the slab, top first. */
  base: z
    .array(z.object({ item: z.string(), thickness: z.number().positive() }))
    .default([{ item: 'aggregate.crusher-run', thickness: 101.6 }]),
  vaporBarrier: z.string().optional(),
  reinforcement: z
    .object({
      kind: z.enum(['none', 'mesh', 'rebarGrid']).default('mesh'),
      item: z.string().optional(),
      /** Bar spacing for a grid. */
      spacing: z.number().positive().default(406.4),
      chairs: z.string().optional(),
      /** Concrete cover at the edge. */
      cover: z.number().min(0).default(50.8),
    })
    .default({ kind: 'mesh', spacing: 406.4, cover: 50.8 }),
  forms: z
    .object({
      item: z.string(),
      stakeItem: z.string(),
      stakeSpacing: z.number().positive().default(914.4),
    })
    .optional(),
  concreteItem: z.string().default('concrete.mix.general'),
  finish: z.enum(['broom', 'trowel', 'exposed', 'stamped']).default('broom'),
});
export type SlabParams = z.infer<typeof SlabParams>;
