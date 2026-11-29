import type { StockPiece } from './cut-optimizer';
import type { PlannedSheet } from './sheet-nesting';

/** A rectangle to draw, in mm from the top-left of its stock piece or sheet. */
export interface DiagramRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly id: string;
  readonly label: string;
  /** Text to put in the rectangle, like `1500` or `610 × 1219`. */
  readonly caption: string;
  readonly rotated?: boolean;
}

/** Everything a drawing of one stock piece or sheet needs. The same data feeds the on-screen SVG and the PDF. */
export interface Diagram {
  readonly width: number;
  readonly height: number;
  readonly pieces: readonly DiagramRect[];
  /** Waste between and after the pieces (offcut), as rectangles. */
  readonly waste: readonly {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }[];
}

/** Height of a bar diagram: boards are drawn long and thin, so the bar height is a fixed share of the length, within limits. */
export const BAR_HEIGHT = 89;

/** One piece of stock as a bar with its cuts laid along it and the unused rest marked as waste. */
export function barDiagram(stock: Pick<StockPiece, 'length' | 'cuts'>): Diagram {
  const pieces: DiagramRect[] = stock.cuts.map((c) => ({
    x: c.position,
    y: 0,
    width: c.length,
    height: BAR_HEIGHT,
    id: c.id,
    label: c.label ?? c.id,
    caption: `${Math.round(c.length)}`,
  }));
  const waste: Diagram['waste'][number][] = [];
  let at = 0;
  for (const p of [...pieces].sort((a, b) => a.x - b.x)) {
    if (p.x - at > 0.5) waste.push({ x: at, y: 0, width: p.x - at, height: BAR_HEIGHT });
    at = p.x + p.width;
  }
  if (stock.length - at > 0.5)
    waste.push({ x: at, y: 0, width: stock.length - at, height: BAR_HEIGHT });
  return { width: stock.length, height: BAR_HEIGHT, pieces, waste };
}

/** One sheet with its pieces placed on it. The waste is the sheet minus the pieces; it is not itemised. */
export function sheetDiagram(
  sheet: Pick<PlannedSheet, 'width' | 'length' | 'placements'>,
): Diagram {
  return {
    width: sheet.width,
    height: sheet.length,
    pieces: sheet.placements.map((p) => ({
      x: p.x,
      y: p.y,
      width: p.width,
      height: p.height,
      id: p.id,
      label: p.label ?? p.id,
      caption: `${Math.round(p.width)} × ${Math.round(p.height)}`,
      rotated: p.rotated,
    })),
    waste: [],
  };
}
