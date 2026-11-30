import type { Pt } from '@homecad/geometry';

/** The convex hull of some points, counter-clockwise (Andrew's monotone chain). */
export function hull(points: readonly Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const uniq = p.filter((v, i) => i === 0 || v.x !== p[i - 1]!.x || v.y !== p[i - 1]!.y);
  if (uniq.length < 3) return uniq;
  const cross = (o: Pt, a: Pt, b: Pt): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Pt[] = [];
  for (const v of uniq) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2]!, lower[lower.length - 1]!, v) <= 1e-9
    )
      lower.pop();
    lower.push(v);
  }
  const upper: Pt[] = [];
  for (const v of [...uniq].reverse()) {
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2]!, upper[upper.length - 1]!, v) <= 1e-9
    )
      upper.pop();
    upper.push(v);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}
