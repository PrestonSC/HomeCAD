import {
  bounds,
  clipSegment,
  intersect,
  polygonArea,
  type Polygon,
  type Pt,
} from '@homecad/geometry';
import type { Vec2 } from '@homecad/core';

const rot = (p: Pt, a: number): Pt => ({
  x: p.x * Math.cos(a) - p.y * Math.sin(a),
  y: p.x * Math.sin(a) + p.y * Math.cos(a),
});

const rotPoly = (poly: Polygon, a: number): Polygon => ({
  outer: poly.outer.map((p) => rot(p, a)),
  ...(poly.holes ? { holes: poly.holes.map((h) => h.map((p) => rot(p, a))) } : {}),
});

export interface BoardRun {
  /** Row number, counted from the pattern's origin. */
  readonly row: number;
  /** The run's start and end on the row's center line, in the polygon's frame. */
  readonly a: Vec2;
  readonly b: Vec2;
  /** Which separate stretch of the row this is (an L-shape or a hole splits a row in two). */
  readonly seg: number;
}

/**
 * Parallel boards across a region (decking, siding, flooring): rows of `width` with `gap` between, running at `angle`
 * (radians), each clipped to the region along its center line. A row that the region cuts into several stretches gives several
 * runs. Row 0 is the one nearest the pattern's origin edge, so adding area at the far side keeps existing rows.
 */
export function boardRuns(
  region: Polygon,
  opts: { width: number; gap: number; angle?: number; origin?: Vec2 },
): BoardRun[] {
  const angle = opts.angle ?? 0;
  const local = rotPoly(region, -angle);
  const b = bounds(local.outer);
  const y0 = opts.origin ? rot(opts.origin, -angle).y : b.y0;
  const pitch = opts.width + opts.gap;
  const first = Math.floor((b.y0 - y0 - opts.width / 2) / pitch + 1e-9) + 0;
  const out: BoardRun[] = [];
  for (let k = first; ; k++) {
    const y = y0 + k * pitch + opts.width / 2;
    if (y - opts.width / 2 > b.y1) break;
    if (y + opts.width / 2 < b.y0) continue;
    const pieces = clipSegment(local, { x: b.x0 - 1, y }, { x: b.x1 + 1, y });
    pieces.forEach(([p, q], seg) => {
      if (Math.hypot(q.x - p.x, q.y - p.y) < 1) return;
      const a2 = rot(p, angle);
      const b2 = rot(q, angle);
      out.push({ row: k, a: { x: a2.x, y: a2.y }, b: { x: b2.x, y: b2.y }, seg });
    });
  }
  return out;
}

export interface SheetCell {
  readonly row: number;
  readonly col: number;
  /** The piece of sheet that lies inside the region. */
  readonly outline: Polygon;
  /** The sheet lies wholly inside: no cutting needed. */
  readonly full: boolean;
}

/**
 * Sheets laid over a region from `origin` (default: its lower-left corner): `width` across (x), `length` along (y). With
 * `stagger`, every other row starts half a sheet over, so joints do not line up. Each sheet is clipped to the region.
 */
export function fillSheets(
  region: Polygon,
  sheet: { width: number; length: number },
  opts: { stagger?: boolean; origin?: Vec2 } = {},
): SheetCell[] {
  const b = bounds(region.outer);
  const ox = opts.origin?.x ?? b.x0;
  const oy = opts.origin?.y ?? b.y0;
  const out: SheetCell[] = [];
  const rows0 = Math.floor((b.y0 - oy) / sheet.length + 1e-9);
  for (let r = rows0; oy + r * sheet.length < b.y1; r++) {
    const shift = opts.stagger && ((r % 2) + 2) % 2 === 1 ? sheet.width / 2 : 0;
    const cols0 = Math.floor((b.x0 - ox - shift) / sheet.width + 1e-9);
    for (let c = cols0; ox + shift + c * sheet.width < b.x1; c++) {
      const x0 = ox + shift + c * sheet.width;
      const y0 = oy + r * sheet.length;
      const cell: Polygon = {
        outer: [
          { x: x0, y: y0 },
          { x: x0 + sheet.width, y: y0 },
          { x: x0 + sheet.width, y: y0 + sheet.length },
          { x: x0, y: y0 + sheet.length },
        ],
      };
      for (const piece of intersect([cell], [region])) {
        if (polygonArea(piece) < 1) continue;
        out.push({
          row: r,
          col: c,
          outline: piece,
          full: Math.abs(polygonArea(piece) - sheet.width * sheet.length) < 1,
        });
      }
    }
  }
  return out;
}
