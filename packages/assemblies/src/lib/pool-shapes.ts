/** Ready-made pool shapes, each fitted to a length and width (x along the length from the shallow end, counter-clockwise). */
export type PoolShapeId = 'rectangle' | 'rounded' | 'roman' | 'oval' | 'kidney' | 'lShape';

export const POOL_SHAPES: ReadonlyArray<{ id: PoolShapeId; label: string }> = [
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'rounded', label: 'Rectangle with rounded corners' },
  { id: 'roman', label: 'Roman (corners cut)' },
  { id: 'oval', label: 'Oval' },
  { id: 'kidney', label: 'Kidney' },
  { id: 'lShape', label: 'L-shape' },
];

type Pt = { x: number; y: number };
const ellipse = (L: number, W: number, n = 48): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return { x: L / 2 + (L / 2) * Math.cos(a), y: W / 2 + (W / 2) * Math.sin(a) };
  });

/** The `shape` parameter of a pool for a preset. */
export function poolShapePreset(
  id: PoolShapeId,
  L: number,
  W: number,
):
  | { kind: 'rectangle'; length: number; width: number; cornerRadius: number }
  | { kind: 'freeform'; outline: Pt[] } {
  switch (id) {
    case 'rectangle':
      return { kind: 'rectangle', length: L, width: W, cornerRadius: 0 };
    case 'rounded':
      return { kind: 'rectangle', length: L, width: W, cornerRadius: Math.min(W / 3, 1200) };
    case 'roman': {
      const c = Math.min(W / 4, 900);
      return {
        kind: 'freeform',
        outline: [
          { x: c, y: 0 },
          { x: L - c, y: 0 },
          { x: L, y: c },
          { x: L, y: W - c },
          { x: L - c, y: W },
          { x: c, y: W },
          { x: 0, y: W - c },
          { x: 0, y: c },
        ],
      };
    }
    case 'oval':
      return { kind: 'freeform', outline: ellipse(L, W) };
    case 'kidney': {
      // an ellipse pinched on the north side by a smooth dip
      const n = 56;
      const outline = Array.from({ length: n }, (_, i) => {
        const a = (2 * Math.PI * i) / n;
        const x = L / 2 + (L / 2) * Math.cos(a);
        let y = W / 2 + (W / 2) * Math.sin(a);
        if (y > W / 2)
          y -= W * 0.22 * Math.max(0, Math.cos(((x - L / 2) / (L / 2)) * (Math.PI / 2))) ** 2;
        return { x, y };
      });
      return { kind: 'freeform', outline };
    }
    case 'lShape': {
      const w = W * 0.55;
      return {
        kind: 'freeform',
        outline: [
          { x: 0, y: 0 },
          { x: L, y: 0 },
          { x: L, y: w },
          { x: L * 0.45, y: w },
          { x: L * 0.45, y: W },
          { x: 0, y: W },
        ],
      };
    }
  }
}
