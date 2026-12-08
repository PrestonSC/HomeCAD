import type { Annotation, ProjectDocument, Vec3 } from '@homecad/core';

export interface Sketch {
  readonly id: string;
  readonly label: string;
  readonly points: readonly Vec3[];
  readonly closed: boolean;
  readonly levelId: string | null;
  /** Hidden sketches are kept but not drawn in any view and not snapped to. */
  readonly hidden: boolean;
}

/** The sketches in a project (quick 2D layouts to build from), in the order they were made. */
export function sketchesOf(doc: Pick<ProjectDocument, 'annotations'>): Sketch[] {
  return Object.values(doc.annotations)
    .filter((a): a is Annotation & { points: Vec3[] } => a.kind === 'sketch' && !!a.points)
    .map((a) => ({
      id: a.id,
      label: a.label ?? 'Sketch',
      points: a.points,
      closed: Boolean(a.closed),
      levelId: a.levelId ?? null,
      hidden: Boolean(a.hidden),
    }));
}

/** The straight pieces of a sketch: each one's ends and length, mm. A closed sketch has one more, back to the start. */
export function sketchEdges(s: Pick<Sketch, 'points' | 'closed'>): Array<{
  a: Vec3;
  b: Vec3;
  length: number;
}> {
  const out: Array<{ a: Vec3; b: Vec3; length: number }> = [];
  const n = s.points.length;
  for (let i = 0; i + 1 < n; i++) out.push(edge(s.points[i]!, s.points[i + 1]!));
  if (s.closed && n > 2) out.push(edge(s.points[n - 1]!, s.points[0]!));
  return out;
}

const edge = (a: Vec3, b: Vec3) => ({ a, b, length: Math.hypot(b.x - a.x, b.y - a.y) });

/** Every sketch as line segments (x1 y1 z1 x2 y2 z2 …) for drawing, raised a hair so they do not sink into the floor. */
export function sketchSegments(doc: Pick<ProjectDocument, 'annotations'>, lift = 4): number[] {
  const out: number[] = [];
  for (const s of sketchesOf(doc).filter((x) => !x.hidden))
    for (const e of sketchEdges(s))
      out.push(e.a.x, e.a.y, e.a.z + lift, e.b.x, e.b.y, e.b.z + lift);
  return out;
}

/** The ends and middles of every sketch's pieces, for snapping new work to. */
export function sketchSnapPoints(
  doc: Pick<ProjectDocument, 'annotations'>,
): Array<{ p: Vec3; kind: 'endpoint' | 'midpoint'; name: string }> {
  const out: Array<{ p: Vec3; kind: 'endpoint' | 'midpoint'; name: string }> = [];
  for (const s of sketchesOf(doc).filter((x) => !x.hidden)) {
    for (const p of s.points) out.push({ p, kind: 'endpoint', name: s.label });
    for (const e of sketchEdges(s))
      out.push({
        p: { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2, z: (e.a.z + e.b.z) / 2 },
        kind: 'midpoint',
        name: s.label,
      });
  }
  return out;
}

/** Signed area of a closed sketch in mm² (positive counter-clockwise), and whether it is a plain rectangle along x and y. */
export function sketchArea(points: readonly Vec3[]): number {
  let a = 0;
  points.forEach((p, i) => {
    const n = points[(i + 1) % points.length]!;
    a += p.x * n.y - n.x * p.y;
  });
  return a / 2;
}
