import { z } from 'zod';

const Pt = z.object({ x: z.number(), y: z.number() });
const Polygon = z.object({ outer: z.array(Pt).min(3) });

/**
 * A wood deck. Lengths in mm, angles in radians. The frame is the assembly's own: z = 0 is the ground where the assembly stands
 * (the site's terrain decides how far each post reaches down), and `height` is the top of the decking above it.
 */
export const DeckParams = z.object({
  /** The surface outline: where the decking ends. */
  outline: Polygon,
  height: z.number().positive().default(914.4),
  attachment: z
    .discriminatedUnion('kind', [
      z.object({
        kind: z.literal('ledger'),
        /** Which outline edge (vertex `i` to `i + 1`) is against the house. */
        edgeIndex: z.number().int().min(0).default(0),
        ledgerItem: z.string().optional(),
        fastener: z.string().default('fastener.screw.structural-ledger-5in'),
        flashing: z.string().optional(),
      }),
      z.object({ kind: z.literal('freestanding'), joistAngle: z.number().default(Math.PI / 2) }),
    ])
    .default({
      kind: 'ledger',
      edgeIndex: 0,
      fastener: 'fastener.screw.structural-ledger-5in',
    }),
  joists: z
    .object({
      item: z.string().default('pt-lumber.gc.2x8'),
      spacing: z.number().positive().default(406.4),
      /** How far the joists reach past the outermost beam. */
      cantilever: z.number().min(0).default(457.2),
      hangers: z.boolean().default(true),
      blocking: z.enum(['midspan', 'none']).default('midspan'),
      tape: z.string().optional(),
    })
    .default({
      item: 'pt-lumber.gc.2x8',
      spacing: 406.4,
      cantilever: 457.2,
      hangers: true,
      blocking: 'midspan',
    }),
  beams: z
    .object({
      item: z.string().default('pt-lumber.gc.2x10'),
      plies: z.number().int().min(1).max(4).default(2),
      count: z.union([z.literal('auto'), z.number().int().min(1).max(6)]).default('auto'),
    })
    .default({ item: 'pt-lumber.gc.2x10', plies: 2, count: 'auto' }),
  posts: z
    .object({
      item: z.string().default('pt-lumber.gc.6x6'),
      maxSpacing: z.number().positive().default(2438.4),
      /** How far a post reaches below the top of its footing (0 on a post base). */
      embed: z.number().min(0).default(0),
      /** Post base catalog id; left out it follows the post size (4x4 -> ABA44Z, 6x6 -> ABU66Z). An empty string means none. */
      base: z.string().optional(),
    })
    .default({
      item: 'pt-lumber.gc.6x6',
      maxSpacing: 2438.4,
      embed: 0,
    }),
  footings: z
    .object({
      diameter: z.number().positive().default(304.8),
      /** Depth below the ground; checked against the project's frost depth. */
      depth: z.number().positive().default(914.4),
      concreteItem: z.string().default('concrete.mix.general'),
      gravelBase: z.number().min(0).default(101.6),
    })
    .default({
      diameter: 304.8,
      depth: 914.4,
      concreteItem: 'concrete.mix.general',
      gravelBase: 101.6,
    }),
  decking: z
    .object({
      item: z.string().default('decking.pt.5_4x6'),
      gap: z.number().min(0).default(6.35),
      pattern: z.enum(['parallel', 'diagonal45', 'pictureFrame']).default('parallel'),
      fastening: z
        .object({
          kind: z.enum(['screws', 'hiddenClips']).default('screws'),
          item: z.string().optional(),
          perJoistCrossing: z.number().int().min(1).default(2),
        })
        .default({ kind: 'screws', perJoistCrossing: 2 }),
      /** The decking runs past the framing by this much at the edges. */
      overhang: z.number().min(0).default(19.05),
    })
    .default({
      item: 'decking.pt.5_4x6',
      gap: 6.35,
      pattern: 'parallel',
      fastening: { kind: 'screws', perJoistCrossing: 2 },
      overhang: 19.05,
    }),
  fascia: z.object({ item: z.string() }).optional(),
  /**
   * Skirting round the deck from the underside of the decking down to near the ground, on every edge but the one against the house:
   * `vertical` boards side by side on a rail at the top and the bottom, or `horizontal` boards stacked on upright furring strips.
   */
  skirting: z
    .object({
      kind: z.enum(['none', 'vertical', 'horizontal']).default('none'),
      item: z.string().default('lumber.cedar.1x6'),
      /** The gap between boards (mm): air gets under a deck. */
      gap: z.number().min(0).default(6.35),
      /** How far above the ground the bottom stops, mm. */
      groundClearance: z.number().min(0).default(38.1),
      /** The rails and furring strips behind the boards. */
      backer: z.string().default('lumber.spf.2x4'),
      /** An access gate in the skirting, mm wide (0 for none): boards on cleats with two hinges and a latch, so the space under the deck can be reached. */
      gateWidth: z.number().min(0).default(0),
      /** Which side the gate is on (the outline's edge number); -1 is the longest open side. */
      gateEdge: z.number().int().min(-1).default(-1),
      /** How far along that side its middle is, 0 to 1. */
      gateAt: z.number().min(0).max(1).default(0.5),
    })
    .default({
      kind: 'none',
      item: 'lumber.cedar.1x6',
      gap: 6.35,
      groundClearance: 38.1,
      backer: 'lumber.spf.2x4',
      gateWidth: 0,
      gateEdge: -1,
      gateAt: 0.5,
    }),
});
export type DeckParams = z.infer<typeof DeckParams>;
