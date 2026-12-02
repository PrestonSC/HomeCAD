import type { PartDims } from '@homecad/core';
import {
  drywallScrewSpots,
  intersect,
  pointInPolygon,
  supportedSpots,
  type Polygon,
} from '@homecad/geometry';
import type { GeneratedPart } from '../types';

/** A rectangle in the wall's plane: x along the wall, y up. */
export interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface Seam {
  /** A vertical seam runs up the wall at x = `at`; a horizontal one runs along it at y = `at`. */
  readonly vertical: boolean;
  readonly at: number;
  readonly from: number;
  readonly to: number;
}

const TOUCH = 1; // mm: sheets this close are meeting

/**
 * The joints between sheets, from where each sheet is: wherever the edge of one sheet has another sheet against it. Edges on the
 * border of the wall, or round an opening, are not seams.
 */
export function seamsOf(cells: readonly Rect[]): Seam[] {
  const out: Seam[] = [];
  const overlap = (a0: number, a1: number, b0: number, b1: number): [number, number] | null => {
    const lo = Math.max(a0, b0);
    const hi = Math.min(a1, b1);
    return hi - lo > TOUCH ? [lo, hi] : null;
  };
  cells.forEach((c, i) => {
    cells.forEach((d, j) => {
      if (i === j) return;
      // d is against c's right edge
      if (Math.abs(d.x0 - c.x1) < TOUCH) {
        const o = overlap(c.y0, c.y1, d.y0, d.y1);
        if (o) out.push({ vertical: true, at: c.x1, from: o[0], to: o[1] });
      }
      // d is against c's top edge
      if (Math.abs(d.y0 - c.y1) < TOUCH) {
        const o = overlap(c.x0, c.x1, d.x0, d.x1);
        if (o) out.push({ vertical: false, at: c.y1, from: o[0], to: o[1] });
      }
    });
  });
  return out;
}

/**
 * The joints between sheets that really are joints: where the material of two pieces meets edge to edge. A piece cut round a window
 * has a bounding box that reaches across the opening, so the box edges alone would put seams over the glass; here each stretch is kept
 * only where there is sheet on both sides of it.
 */
export function seamsOfCells(cells: ReadonlyArray<{ rect: Rect; outline: Polygon }>): Seam[] {
  const out: Seam[] = [];
  const box = (x0: number, y0: number, x1: number, y1: number): Polygon => ({
    outer: [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ],
  });
  /** The stretches along an edge where the piece has material in a one-millimetre band beside it. */
  const spans = (band: Polygon, outline: Polygon, vertical: boolean): Array<[number, number]> =>
    intersect([band], [outline]).map((q) => {
      const v = q.outer.map((pt) => (vertical ? pt.y : pt.x));
      return [Math.min(...v), Math.max(...v)] as [number, number];
    });
  const both = (
    a: Array<[number, number]>,
    b: Array<[number, number]>,
  ): Array<[number, number]> => {
    const r: Array<[number, number]> = [];
    for (const [a0, a1] of a)
      for (const [b0, b1] of b) {
        const lo = Math.max(a0, b0);
        const hi = Math.min(a1, b1);
        if (hi - lo > TOUCH) r.push([lo, hi]);
      }
    return r;
  };
  cells.forEach((c, i) => {
    cells.forEach((d, j) => {
      if (i === j) return;
      if (Math.abs(d.rect.x0 - c.rect.x1) < TOUCH) {
        const lo = Math.max(c.rect.y0, d.rect.y0);
        const hi = Math.min(c.rect.y1, d.rect.y1);
        if (hi - lo > TOUCH) {
          const at = c.rect.x1;
          const mine = spans(box(at - 1, lo, at, hi), c.outline, true);
          const theirs = spans(box(at, lo, at + 1, hi), d.outline, true);
          for (const [from, to] of both(mine, theirs)) out.push({ vertical: true, at, from, to });
        }
      }
      if (Math.abs(d.rect.y0 - c.rect.y1) < TOUCH) {
        const lo = Math.max(c.rect.x0, d.rect.x0);
        const hi = Math.min(c.rect.x1, d.rect.x1);
        if (hi - lo > TOUCH) {
          const at = c.rect.y1;
          const mine = spans(box(lo, at - 1, hi, at), c.outline, false);
          const theirs = spans(box(lo, at, hi, at + 1), d.outline, false);
          for (const [from, to] of both(mine, theirs)) out.push({ vertical: false, at, from, to });
        }
      }
    });
  });
  return out;
}

/** A strip `width` wide centred on a seam, as a polygon in the wall's plane. */
export function seamStrip(s: Seam, width: number): Polygon {
  const h = width / 2;
  return s.vertical
    ? {
        outer: [
          { x: s.at - h, y: s.from },
          { x: s.at + h, y: s.from },
          { x: s.at + h, y: s.to },
          { x: s.at - h, y: s.to },
        ],
      }
    : {
        outer: [
          { x: s.from, y: s.at - h },
          { x: s.to, y: s.at - h },
          { x: s.to, y: s.at + h },
          { x: s.from, y: s.at + h },
        ],
      };
}

const disc = (cx: number, cy: number, r: number): Polygon => ({
  outer: Array.from({ length: 8 }, (_, k) => ({
    x: cx + r * Math.cos((k * Math.PI) / 4 + Math.PI / 8),
    y: cy + r * Math.sin((k * Math.PI) / 4 + Math.PI / 8),
  })),
});

/** What the finishing of a sheet layer looks like. Colours are `#rrggbb`. */
export interface SheetLook {
  /** The joint between sheets: a thin dark line (a gap, for sheathing; the recessed edge, for drywall). */
  readonly seamWidth: number;
  readonly seamColor: string;
}

export interface DetailOptions {
  readonly roleBase: string;
  /** Where the strips lie: the position y the sheets were put at, and which way is out (+1 into the room, -1 outside). */
  readonly y: number;
  readonly thickness: number;
  readonly side: 'interior' | 'exterior';
  readonly look: SheetLook;
  /** Drywall only: tape, joint compound and the dimples over the screw heads. */
  readonly finish?: { readonly tape: boolean; readonly compound: boolean };
  /** Sheathing: tape over each seam (ZIP System tape), this wide, in this colour. */
  readonly seamTape?: { readonly width: number; readonly color: string };
  /** The layer's real material (openings cut out): strips are kept inside it, so tape never lies across a window. */
  readonly region?: readonly Polygon[];
  /** The framing behind the sheets: spots over the screw heads are over studs and plates, not over nothing. */
  readonly supports?: Parameters<typeof supportedSpots>[1];
  readonly cells: ReadonlyArray<{ rect: Rect; outline: Polygon }>;
}

const TAPE_WIDTH = 50.8; // 2 in paper tape
const MUD_WIDTH = 203.2; // an 8 in finished coat over the tape
const DIMPLE_R = 11;
const TAPE_COLOR = '#cdbf9a'; // kraft-paper tan, seen when the compound is hidden
const MUD_COLOR = '#dcd8c8'; // dried compound, a little darker than the paper face

/**
 * Drawn on top of a layer of sheets, so the layer reads as individual sheets: the seams between them, and, for drywall that is being
 * finished, paper tape over each seam, joint compound over the tape, and a spot of compound over every screw head. Nothing here is
 * bought: it is drawn with display material, and the tape and compound on the material list come from the wall's finish settings.
 */
export function sheetDetailParts(o: DetailOptions): GeneratedPart[] {
  const parts: GeneratedPart[] = [];
  const seams = seamsOfCells(o.cells);
  // a strip lies on the outer face of the layer; its own thickness stacks outward
  const strip = (
    key: string,
    poly: Polygon,
    lift: number,
    th: number,
    color: string,
  ): GeneratedPart => ({
    roleKey: key,
    catalogItemId: 'display.mat.matte',
    // sheets extrude toward -y from where they are put: inside, the face is at y; outside, it is a sheet's thickness further -y
    transform: {
      position: {
        x: 0,
        y: o.side === 'interior' ? o.y + lift + th : o.y - o.thickness - lift,
        z: 0,
      },
      rotation: { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 },
    },
    dims: {
      kind: 'sheet',
      outline: {
        outer: poly.outer.map((q) => ({ x: q.x, y: q.y })),
      },
      thicknessOverride: th,
    } as PartDims,
    layer: 'finish',
    finish: [{ catalogItemId: 'display.mat.matte', color }],
  });
  /** A strip along a seam, kept inside the material: one part, or several where an opening cuts across it. */
  const along = (
    key: string,
    n: number,
    s: Seam,
    width: number,
    lift: number,
    th: number,
    color: string,
  ): void => {
    const pieces = o.region
      ? intersect([seamStrip(s, width)], [...o.region])
      : [seamStrip(s, width)];
    pieces.forEach((poly, k) =>
      parts.push(strip(`${o.roleBase}/${key}/${n}${k > 0 ? `.${k}` : ''}`, poly, lift, th, color)),
    );
  };
  seams.forEach((s, n) => along('seam', n, s, o.look.seamWidth, 0, 0.3, o.look.seamColor));
  if (o.seamTape)
    seams.forEach((s, n) => along('tape', n, s, o.seamTape!.width, 0.3, 0.4, o.seamTape!.color));
  if (o.finish) {
    if (o.finish.tape)
      seams.forEach((s, n) => along('tape', n, s, TAPE_WIDTH, 0.3, 0.3, TAPE_COLOR));
    if (o.finish.compound) {
      seams.forEach((s, n) => along('mud', n, s, MUD_WIDTH, 0.6, 0.8, MUD_COLOR));
      let k = 0;
      for (const c of o.cells) {
        const w = c.rect.x1 - c.rect.x0;
        const h = c.rect.y1 - c.rect.y0;
        const spots: Array<[number, number]> = o.supports
          ? supportedSpots(c.outline, o.supports, 8, 16)
          : drywallScrewSpots(w, h, 16).map(([sx, sy]) => [
              c.rect.x0 + w / 2 + sx,
              c.rect.y0 + h / 2 + sy,
            ]);
        for (const [cx, cy] of spots) {
          if (!pointInPolygon({ x: cx, y: cy }, c.outline)) continue;
          parts.push(
            strip(`${o.roleBase}/mud/dimple/${k++}`, disc(cx, cy, DIMPLE_R), 0.6, 0.6, MUD_COLOR),
          );
        }
      }
    }
  }
  return parts;
}
