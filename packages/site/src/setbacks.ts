import type { Vec2 } from '@homecad/core';
import { bandAroundPath, difference, polygonArea, type Polygon } from '@homecad/geometry';

export interface Setback {
  readonly edgeIndex: number;
  readonly distance: number;
}

/** The part of the lot where building is allowed: the boundary with a strip of the given width taken off each listed edge. */
export function buildableArea(boundary: readonly Vec2[], setbacks: readonly Setback[]): Polygon[] {
  if (boundary.length < 3) return [];
  let region: Polygon[] = [{ outer: boundary }];
  for (const s of setbacks) {
    if (s.distance <= 0) continue;
    const a = boundary[s.edgeIndex % boundary.length];
    const b = boundary[(s.edgeIndex + 1) % boundary.length];
    if (!a || !b) continue;
    // a band centred on the edge, twice the setback wide: the half outside the lot changes nothing
    const strips = bandAroundPath([a, b], s.distance * 2);
    region = difference(region, strips);
  }
  return region;
}

/** How much of each footprint lies outside the buildable area, mm²; footprints that are wholly inside are left out. */
export function setbackViolations(
  boundary: readonly Vec2[],
  setbacks: readonly Setback[],
  footprints: ReadonlyMap<string, Polygon>,
  tolerance = 100,
): Map<string, number> {
  const allowed = buildableArea(boundary, setbacks);
  const out = new Map<string, number>();
  for (const [id, fp] of footprints) {
    const outside = difference([fp], allowed).reduce((s, q) => s + polygonArea(q), 0);
    if (outside > tolerance) out.set(id, outside);
  }
  return out;
}
