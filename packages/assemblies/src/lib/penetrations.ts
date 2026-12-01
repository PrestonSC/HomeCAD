/**
 * Holes through framing (IRC R502.8 for joists, R602.6 for studs, and the usual manufacturer rules for I-joists and trusses). A hole is
 * judged where it would be bored: at the middle of the depth, across the member.
 */
export type FramingKind = 'solid' | 'ijoist' | 'truss' | 'stud';

export interface BoreInput {
  readonly kind: FramingKind;
  /** The member's depth across the hole (a joist's depth; a stud's depth in the wall), mm. */
  readonly depth: number;
  /** The hole's diameter, mm. */
  readonly hole: number;
  /** Where along the member the hole is, from the nearer support, and the member's span, mm. Not needed for studs. */
  readonly fromSupport?: number;
  readonly span?: number;
  /** How far the hole's centre is from the middle of the depth, mm: a solid joist keeps 2 in at the top and bottom wherever the hole is. */
  readonly offset?: number;
  /** A stud in a load-bearing wall may lose less. */
  readonly bearing?: boolean;
}

export interface BoreCheck {
  readonly ok: boolean;
  /** `size` (too big), `location` (too near a support or an edge), or `web` (a truss member is in the way). */
  readonly problem?: 'size' | 'location';
  /** The largest hole this member takes here, mm. */
  readonly max: number;
  readonly message: string;
}

const IN = 25.4;
const inch = (mm: number): string =>
  `${(mm / IN).toFixed(mm / IN < 10 ? 2 : 1).replace(/\.?0+$/, '')}"`;

/**
 * - **Solid sawn joist** (R502.8.1): a bored hole is no more than a third of the depth and at least 2 in from the top and bottom.
 * - **I-joist**: holes go in the web only, never the flanges; a small hole (up to 1-1/2 in) is allowed anywhere past 6 in from the support, a larger
 *   one (up to 30 % of the depth) must be further from the support the bigger it is. The manufacturer's hole chart governs.
 * - **Open-web floor truss**: nothing is cut; pipes and ducts pass through the open panels (a clear hole about half the depth), so a hole is
 *   fine if it fits the opening.
 * - **Stud** (R602.6): a hole is at most 60 % of a non-bearing stud's depth, 40 % of a bearing one's, and the stud keeps 5/8 in at each edge.
 */
export function checkBore(i: BoreInput): BoreCheck {
  const { kind, depth, hole } = i;
  if (kind === 'solid') {
    const max = Math.min(depth / 3, depth - 2 * 50.8);
    // off the middle, the nearer edge may be less than 2 in
    const edge = depth / 2 - Math.abs(i.offset ?? 0) - hole / 2;
    if (hole <= max + 0.5 && edge < 50.8 - 0.5)
      return {
        ok: false,
        problem: 'location',
        max,
        message: `a ${inch(hole)} hole is only ${inch(Math.max(0, edge))} from the edge of a ${inch(depth)} joist: keep 2 in from the top and bottom (centre it in the depth)`,
      };
    return hole <= max + 0.5
      ? {
          ok: true,
          max,
          message: `a ${inch(hole)} hole is allowed in a ${inch(depth)} joist (up to ${inch(max)}, 2 in from the edges)`,
        }
      : {
          ok: false,
          problem: 'size',
          max,
          message: `a ${inch(hole)} hole is more than a third of a ${inch(depth)} joist (the most is ${inch(max)}): go round it, use a deeper joist, or run parallel in the bay`,
        };
  }
  if (kind === 'ijoist') {
    const max = depth * 0.3;
    if (hole > max + 0.5)
      return {
        ok: false,
        problem: 'size',
        max,
        message: `a ${inch(hole)} hole is too big for the web of a ${inch(depth)} I-joist (about ${inch(max)} at the most): never cut a flange; go round, or run parallel`,
      };
    const need = hole <= 1.5 * IN ? 6 * IN : (6 + 2.5 * ((hole - 1.5 * IN) / IN)) * IN;
    const at = i.fromSupport ?? Infinity;
    return at + 0.5 >= need
      ? {
          ok: true,
          max,
          message: `a ${inch(hole)} hole in the web is allowed here (past ${inch(need)} from the support)`,
        }
      : {
          ok: false,
          problem: 'location',
          max,
          message: `a ${inch(hole)} hole is ${inch(at)} from the support of an I-joist and needs ${inch(need)}: move it towards the middle of the span`,
        };
  }
  if (kind === 'truss') {
    const max = depth * 0.5;
    return hole <= max + 0.5
      ? {
          ok: true,
          max,
          message: `pass through the open web (a ${inch(hole)} hole fits the ${inch(max)} opening)`,
        }
      : {
          ok: false,
          problem: 'size',
          max,
          message: `a ${inch(hole)} pipe does not fit the ${inch(max)} opening in the web of a ${inch(depth)} truss: never cut a web or chord, ask the truss maker for a bigger opening or go round`,
        };
  }
  const max = Math.min(depth * (i.bearing ? 0.4 : 0.6), depth - 2 * 15.9);
  return hole <= max + 0.5
    ? {
        ok: true,
        max,
        message: `a ${inch(hole)} hole is allowed in a ${inch(depth)} ${i.bearing ? 'bearing' : 'non-bearing'} stud`,
      }
    : {
        ok: false,
        problem: 'size',
        max,
        message: `a ${inch(hole)} hole is more than ${i.bearing ? 40 : 60}% of a ${inch(depth)} ${i.bearing ? 'bearing' : 'non-bearing'} stud (the most is ${inch(max)}): use a 2x6 wall for a pipe this size, or a stud shoe plate`,
      };
}
