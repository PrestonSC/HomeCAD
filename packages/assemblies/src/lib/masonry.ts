export type Bond = 'running' | 'stack' | 'flemish' | 'english';

/** One unit (or the cut part of one) in a course: along the run from `a` to `b`. */
export interface Piece {
  readonly a: number;
  readonly b: number;
  /** A stretcher lies along the wall; a header lies across it. */
  readonly orient: 'stretcher' | 'header';
  /** Stretchers in a two-unit-thick wall sit in row 0 or 1; everything else is row 0. */
  readonly row: 0 | 1;
  /** Is this the whole unit, or a cut one? */
  readonly full: boolean;
}

export interface CourseSpec {
  readonly bond: Bond;
  /** Course number from the bottom, 0 first. */
  readonly course: number;
  /** The run along the wall that this course covers, from `from` to `to` (0 is the wall's start). */
  readonly from: number;
  readonly to: number;
  /** The unit's length, and its thickness (the width of its stretcher face seen from above), and the joint. */
  readonly length: number;
  readonly thickness: number;
  readonly joint: number;
}

/** Pieces shorter than this are not worth a unit. */
export const MIN_PIECE = 25;

/** The thickness of the wall a bond makes: one unit for stretcher bonds, a whole unit length for bonds with headers. */
export const wallThickness = (bond: Bond, length: number, thickness: number): number =>
  bond === 'running' || bond === 'stack' ? thickness : length;

/** Whether a bond has courses of units two thick (stretchers in two rows). */
export const isDoubleWythe = (bond: Bond): boolean => bond === 'flemish' || bond === 'english';

/**
 * The units of one course, in order. The pattern is laid from the wall's start and cut where it runs past `from`/`to`, so
 * the ends of a run come out as halves and cuts without any special case.
 */
export function coursePieces(c: CourseSpec): Piece[] {
  const { length: L, thickness: t, joint: j } = c;
  const odd = ((c.course % 2) + 2) % 2 === 1;
  const out: Piece[] = [];
  const add = (
    a: number,
    b: number,
    nominal: number,
    orient: Piece['orient'],
    rows: readonly (0 | 1)[],
  ): void => {
    const lo = Math.max(a, c.from);
    let hi = Math.min(b, c.to);
    // a half that would end a joint's width past the wall's end is a half: the wall stops at its last whole joint
    const half = (nominal - j) / 2;
    if (b > c.to && hi - lo > half + 0.5 && hi - lo <= half + j + 0.5) hi = lo + half;
    if (hi - lo < MIN_PIECE) return;
    const full = Math.abs(hi - lo - nominal) < 0.5;
    for (const row of rows) out.push({ a: lo, b: hi, orient, row, full });
  };
  const sweep = (start: number, period: number, each: (s: number, k: number) => void): void => {
    let k = Math.floor((c.from - start) / period) - 1;
    for (; start + k * period < c.to; k++) each(start + k * period, k);
  };
  switch (c.bond) {
    case 'stack':
      sweep(0, L + j, (s) => add(s, s + L, L, 'stretcher', [0]));
      break;
    case 'running':
      sweep(odd ? (L + j) / 2 : 0, L + j, (s) => add(s, s + L, L, 'stretcher', [0]));
      break;
    case 'english':
      // courses of stretchers (two rows) alternate with courses of headers, each laid half a unit along from the one below
      if (!odd) sweep(0, L + j, (s) => add(s, s + L, L, 'stretcher', [0, 1]));
      else sweep((t + j) / 2, t + j, (s) => add(s, s + t, t, 'header', [0]));
      break;
    case 'flemish': {
      // stretcher, header, stretcher, header in every course; the next course is shifted so each header sits over a stretcher's middle
      const period = L + t + 2 * j;
      sweep(odd ? period / 2 : 0, period, (s) => {
        add(s, s + L, L, 'stretcher', [0, 1]);
        add(s + L + j, s + L + j + t, t, 'header', [0]);
      });
      break;
    }
  }
  return out.sort((p, q) => p.a - q.a || p.row - q.row);
}

/** Takes a gap out of a course: pieces that touch it are shortened or split, and become cuts. */
export function cutGap(pieces: readonly Piece[], from: number, to: number): Piece[] {
  const out: Piece[] = [];
  for (const p of pieces) {
    if (p.b <= from || p.a >= to) {
      out.push(p);
      continue;
    }
    if (p.a < from - MIN_PIECE + 1e-9 && from - p.a >= MIN_PIECE)
      out.push({ ...p, b: from, full: false });
    if (p.b > to + MIN_PIECE - 1e-9 && p.b - to >= MIN_PIECE)
      out.push({ ...p, a: to, full: false });
  }
  return out;
}

/** How many courses fit under `height`, and the height they make. */
export function courseCount(
  height: number,
  unitHeight: number,
  joint: number,
): { courses: number; built: number } {
  const courses = Math.max(1, Math.floor((height + joint) / (unitHeight + joint) + 1e-6));
  return { courses, built: courses * (unitHeight + joint) - joint };
}
