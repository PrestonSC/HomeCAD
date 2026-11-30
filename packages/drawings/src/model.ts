/** Drawing space is millimetres on paper-independent "model" units, y up (like the world plan). The renderers flip y. */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}
export interface Box2 {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** What a line is, which decides its weight (see `styles.ts`). */
export type LineClass =
  'cut' | 'profile' | 'visible' | 'light' | 'hidden' | 'overhead' | 'dim' | 'grid';

export interface StrokeStyle {
  readonly cls: LineClass;
  /** Plotted weight in paper millimetres. Left out, the renderer picks it from the class and the drawing's scale. */
  readonly weight?: number;
}
export interface FillStyle {
  /** A CSS colour, or `none`. */
  readonly color: string;
}

export type DrawItem =
  | {
      readonly t: 'poly';
      readonly pts: readonly Vec2[];
      readonly closed: boolean;
      readonly stroke?: StrokeStyle;
      readonly fill?: FillStyle;
      /** A key into `HATCHES`. */
      readonly hatch?: string;
      /** Painting order within a layer: low first. */
      readonly zOrder: number;
      /** The part or assembly this came from, so a click can select it. */
      readonly ref?: string;
    }
  | {
      readonly t: 'text';
      readonly at: Vec2;
      readonly text: string;
      /** Height in mm at the drawing's scale. */
      readonly size: number;
      readonly rotation: number;
      readonly anchor: 'start' | 'middle' | 'end';
      /** A CSS colour; default black. */
      readonly color?: string;
      readonly ref?: string;
    };

export interface DrawLayer {
  readonly id: string;
  readonly items: readonly DrawItem[];
}

export interface Drawing2D {
  readonly bounds: Box2;
  readonly layers: readonly DrawLayer[];
}

export const EMPTY_BOX: Box2 = { x0: 0, y0: 0, x1: 0, y1: 0 };

export function boundsOfPoints(pts: Iterable<Vec2>): Box2 {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  return x0 === Infinity ? EMPTY_BOX : { x0, y0, x1, y1 };
}

/** The drawing from its layers, with bounds that cover every item. */
export function makeDrawing(layers: readonly DrawLayer[]): Drawing2D {
  const pts: Vec2[] = [];
  for (const l of layers)
    for (const i of l.items) {
      if (i.t === 'poly') pts.push(...i.pts);
      else pts.push(i.at);
    }
  return { bounds: boundsOfPoints(pts), layers };
}
