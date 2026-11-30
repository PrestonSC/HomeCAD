import { TRANSFORM_IDENTITY, type Polygon2 } from '@homecad/core';
import type { GeneratedPart } from '../types';

/** What a bulk material looks like when it is drawn. */
export type DisplayKind =
  | 'concrete'
  | 'gunite'
  | 'gravel'
  | 'sand'
  | 'soil'
  | 'mulch'
  | 'lawn'
  | 'asphalt'
  | 'plaster'
  | 'paint';

type Pt = { readonly x: number; readonly y: number };

/**
 * Concrete, gravel, soil and the like are bought by volume, so their parts have no shape and are not drawn. To show them, a
 * generator adds one of these beside the bulk part: a flat-topped slab of the same outline and thickness, made of a catalog
 * item tagged `display`, which the material list never counts. Role key: `display/` and the bulk part's.
 */
export function displayLayer(
  roleKey: string,
  kind: DisplayKind,
  outline: Polygon2,
  z: number,
  thickness: number,
  layer = 'display',
  color?: string,
  colorItem?: string,
): GeneratedPart {
  return {
    roleKey: `display/${roleKey}`,
    catalogItemId: `landscape.display.${kind}`,
    transform: { position: { x: 0, y: 0, z }, rotation: TRANSFORM_IDENTITY.rotation },
    dims: { kind: 'sheet', outline, thicknessOverride: Math.max(1, thickness) },
    layer,
    // a colour of its own (ground paint): the drawing honours the first finish colour
    ...(color
      ? { finish: [{ catalogItemId: colorItem ?? `landscape.display.${kind}`, color }] }
      : {}),
  };
}

/** A rectangle `width` wide along the line from a to b (centred on it), as a polygon. */
export function stripOutline(a: Pt, b: Pt, width: number): Polygon2 {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = (-(b.y - a.y) / len) * (width / 2);
  const ny = ((b.x - a.x) / len) * (width / 2);
  return {
    outer: [
      { x: a.x + nx, y: a.y + ny },
      { x: b.x + nx, y: b.y + ny },
      { x: b.x - nx, y: b.y - ny },
      { x: a.x - nx, y: a.y - ny },
    ],
  };
}

export const rectOutline = (x0: number, y0: number, x1: number, y1: number): Polygon2 => ({
  outer: [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ],
});

export function discOutline(r: number, sides = 20): Polygon2 {
  return {
    outer: Array.from({ length: sides }, (_, i) => ({
      x: r * Math.cos((2 * Math.PI * i) / sides),
      y: r * Math.sin((2 * Math.PI * i) / sides),
    })),
  };
}
