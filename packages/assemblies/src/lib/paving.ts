export type PavingPattern =
  'runningBond' | 'stack' | 'herringbone90' | 'herringbone45' | 'basketweave' | 'random';

/** A paver laid in the pattern's own frame: its lower-left corner and size. */
export interface PavingCell {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Stable name for the cell, from the grid it came from: it does not change when the patio grows. */
  readonly key: string;
}

const mod = (n: number, m: number): number => ((n % m) + m) % m;

/** A fixed pseudo-random fraction from two integers (no `Math.random`: layouts must repeat). */
function hash01(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * The pavers of a pattern that touch a rectangle (in the pattern's frame). `length` is the long side, `width` the short one,
 * `joint` the gap between neighbours. Herringbone and basketweave want a length of two widths plus a joint.
 */
export function pavingCells(
  pattern: PavingPattern,
  unit: { length: number; width: number },
  joint: number,
  area: { x0: number; y0: number; x1: number; y1: number },
): PavingCell[] {
  const { length: L, width: W } = unit;
  const out: PavingCell[] = [];
  const p = W + joint;
  const rows = (): [number, number] => [Math.floor(area.y0 / p) - 1, Math.ceil(area.y1 / p) + 1];
  switch (pattern) {
    case 'runningBond':
    case 'stack':
    case 'random': {
      const q = L + joint;
      const [r0, r1] = rows();
      for (let r = r0; r <= r1; r++) {
        const shift =
          pattern === 'stack' ? 0 : pattern === 'random' ? hash01(r, 7) * q : mod(r, 2) * (q / 2);
        const c0 = Math.floor((area.x0 - shift) / q) - 1;
        const c1 = Math.ceil((area.x1 - shift) / q) + 1;
        for (let c = c0; c <= c1; c++)
          out.push({ x: shift + c * q, y: r * p, w: L, h: W, key: `${r}.${c}` });
      }
      break;
    }
    case 'herringbone90':
    case 'herringbone45': {
      // dominoes on a grid of one paver width: (x - y) mod 4 of 0 is a horizontal one, 3 a vertical one
      const [r0, r1] = rows();
      const c0 = Math.floor(area.x0 / p) - 2;
      const c1 = Math.ceil(area.x1 / p) + 2;
      for (let y = r0 - 2; y <= r1; y++)
        for (let x = c0; x <= c1; x++) {
          const m = mod(x - y, 4);
          if (m === 0) out.push({ x: x * p, y: y * p, w: L, h: W, key: `h${x}.${y}` });
          else if (m === 3) out.push({ x: x * p, y: y * p, w: W, h: L, key: `v${x}.${y}` });
        }
      break;
    }
    case 'basketweave': {
      const B = L + joint;
      const bx0 = Math.floor(area.x0 / B) - 1;
      const bx1 = Math.ceil(area.x1 / B) + 1;
      const by0 = Math.floor(area.y0 / B) - 1;
      const by1 = Math.ceil(area.y1 / B) + 1;
      for (let by = by0; by <= by1; by++)
        for (let bx = bx0; bx <= bx1; bx++) {
          const horizontal = mod(bx + by, 2) === 0;
          for (let k = 0; k < 2; k++)
            out.push(
              horizontal
                ? { x: bx * B, y: by * B + k * p, w: L, h: W, key: `b${bx}.${by}.${k}` }
                : { x: bx * B + k * p, y: by * B, w: W, h: L, key: `b${bx}.${by}.${k}` },
            );
        }
      break;
    }
  }
  return out;
}
