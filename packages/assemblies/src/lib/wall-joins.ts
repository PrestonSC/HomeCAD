import type { Relation, Vec2 } from '@homecad/core';

export interface WallLine {
  readonly id: string;
  readonly start: Vec2;
  readonly end: Vec2;
}

export interface WallEnd {
  readonly kind: 'free' | 'through' | 'butt';
  readonly style: 'three-stud' | 'california' | 'ladder';
  /** The wall this end meets (its thickness decides how far this one runs past or stops short). */
  readonly meets?: string;
}

export interface WallJoin {
  readonly ends: { readonly start: WallEnd; readonly end: WallEnd };
  /** Where other walls end on this one (distance along it from its start). */
  readonly tees: ReadonlyArray<{ readonly at: number }>;
  /** What the document should record: one `joins` relation for each wall this one meets. */
  readonly relations: readonly Relation[];
}

const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Where a point falls on a wall's centre line: the distance along it, or `null` when it is not on it (not near, or beyond the ends). */
function along(w: WallLine, p: Vec2, tol: number): number | null {
  const L = dist(w.start, w.end);
  if (L < 1) return null;
  const ux = (w.end.x - w.start.x) / L;
  const uy = (w.end.y - w.start.y) / L;
  const t = (p.x - w.start.x) * ux + (p.y - w.start.y) * uy;
  const off = Math.abs(-(p.x - w.start.x) * uy + (p.y - w.start.y) * ux);
  return off <= tol && t > tol && t < L - tol ? t : null;
}

/**
 * Works out how connected walls meet. Where two walls end at the same point the corner is framed with one *through* wall (the one
 * with the lower id: it runs past to cover the corner) and one *butt* wall (it stops at the first one's face); where a wall ends
 * on the side of another, it butts and the other gets studs to nail to. Everything else is free. The result is what each wall's
 * `ends` and `tees` parameters and its `joins` relations should be.
 */
export function joinWalls(
  walls: readonly WallLine[],
  options: { tolerance?: number; style?: WallEnd['style'] } = {},
): Map<string, WallJoin> {
  const tol = options.tolerance ?? 25;
  const style = options.style ?? 'three-stud';
  // a ladder corner is recorded as a butt joint: the relation has no name for it
  const relStyle = style === 'ladder' ? 'butt' : style;
  const out = new Map<
    string,
    { start: WallEnd; end: WallEnd; tees: Array<{ at: number }>; relations: Relation[] }
  >();
  for (const w of walls)
    out.set(w.id, {
      start: { kind: 'free', style },
      end: { kind: 'free', style },
      tees: [],
      relations: [],
    });
  const sorted = [...walls].sort((a, b) => a.id.localeCompare(b.id));
  for (const w of sorted) {
    for (const which of ['start', 'end'] as const) {
      const p = w[which];
      const mine = out.get(w.id)!;
      for (const o of sorted) {
        if (o.id === w.id) continue;
        const theirs = out.get(o.id)!;
        const otherEnd = (['start', 'end'] as const).find((e) => dist(o[e], p) <= tol);
        if (otherEnd) {
          // a corner: the lower id runs through (decided once, from the lower id's side)
          if (w.id < o.id) {
            mine[which] = { kind: 'through', style, meets: o.id };
            theirs[otherEnd] = { kind: 'butt', style, meets: w.id };
            mine.relations.push({
              kind: 'joins',
              otherId: o.id,
              atEnd: which,
              otherAt: otherEnd,
              style: relStyle,
            });
            theirs.relations.push({
              kind: 'joins',
              otherId: w.id,
              atEnd: otherEnd,
              otherAt: which,
              style: relStyle,
            });
          }
          continue;
        }
        const t = along(o, p, tol);
        if (t !== null) {
          mine[which] = { kind: 'butt', style, meets: o.id };
          theirs.tees.push({ at: t });
          mine.relations.push({
            kind: 'joins',
            otherId: o.id,
            atEnd: which,
            otherAt: 'mid',
            style: relStyle,
          });
        }
      }
    }
  }
  return new Map(
    [...out].map(([id, j]) => [
      id,
      {
        ends: { start: j.start, end: j.end },
        tees: j.tees.sort((a, b) => a.at - b.at),
        relations: j.relations,
      },
    ]),
  );
}
