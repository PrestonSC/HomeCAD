import type { Vec2 } from '@homecad/core';
import { bounds, intersect, polygonArea, type Polygon } from '@homecad/geometry';

export interface CutFill {
  /** Soil removed (the ground is above the pad), mm³. */
  readonly cut: number;
  /** Soil brought in (the ground is below the pad), mm³. */
  readonly fill: number;
  /** Area of the pad, mm². */
  readonly area: number;
}

const inside = (poly: readonly Vec2[], x: number, y: number): boolean => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};

/**
 * Soil to cut and to fill to bring ground up or down to a level pad. The ground is sampled at the middle of cells `step` wide
 * (250 mm by default); a cell crossing the pad's edge counts for the part of it inside. For a pad at one elevation or a plane
 * (`target` may depend on the point), over any terrain.
 */
export function cutFill(
  ground: { elevationAt(x: number, y: number): number },
  pad: Polygon,
  target: number | ((x: number, y: number) => number),
  step = 250,
): CutFill {
  const level = typeof target === 'number' ? () => target : target;
  const b = bounds(pad.outer);
  let cut = 0;
  let fill = 0;
  for (let y = b.y0; y < b.y1; y += step) {
    const h = Math.min(step, b.y1 - y);
    for (let x = b.x0; x < b.x1; x += step) {
      const w = Math.min(step, b.x1 - x);
      const corners = [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ] as const;
      let areaIn = w * h;
      if (
        !corners.every(
          ([cx, cy]) =>
            inside(pad.outer, cx, cy) && !(pad.holes ?? []).some((hole) => inside(hole, cx, cy)),
        )
      ) {
        const cell: Polygon = { outer: corners.map(([cx, cy]) => ({ x: cx, y: cy })) };
        areaIn = intersect([cell], [pad]).reduce((s, q) => s + polygonArea(q), 0);
        if (areaIn < 1e-6) continue;
      }
      const mx = x + w / 2;
      const my = y + h / 2;
      const dz = level(mx, my) - ground.elevationAt(mx, my);
      if (dz > 0) fill += dz * areaIn;
      else cut += -dz * areaIn;
    }
  }
  return { cut, fill, area: polygonArea(pad) };
}
