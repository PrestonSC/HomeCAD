import type { PartDims } from '@homecad/core';
import { drywallScrewSpots, pointInPolygon, type Polygon } from '@homecad/geometry';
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
  const seams = seamsOf(o.cells.map((c) => c.rect));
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
  seams.forEach((s, n) =>
    parts.push(
      strip(`${o.roleBase}/seam/${n}`, seamStrip(s, o.look.seamWidth), 0, 0.3, o.look.seamColor),
    ),
  );
  if (o.finish) {
    if (o.finish.tape)
      seams.forEach((s, n) =>
        parts.push(
          strip(`${o.roleBase}/tape/${n}`, seamStrip(s, TAPE_WIDTH), 0.3, 0.3, TAPE_COLOR),
        ),
      );
    if (o.finish.compound) {
      seams.forEach((s, n) =>
        parts.push(strip(`${o.roleBase}/mud/${n}`, seamStrip(s, MUD_WIDTH), 0.6, 0.8, MUD_COLOR)),
      );
      let k = 0;
      for (const c of o.cells) {
        const w = c.rect.x1 - c.rect.x0;
        const h = c.rect.y1 - c.rect.y0;
        for (const [sx, sy] of drywallScrewSpots(w, h, 16)) {
          const cx = c.rect.x0 + w / 2 + sx;
          const cy = c.rect.y0 + h / 2 + sy;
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
