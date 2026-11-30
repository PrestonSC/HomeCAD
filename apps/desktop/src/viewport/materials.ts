/**
 * The texture library: which material a catalog item looks like, and the pixels of each, made by code (no image files to
 * ship or license). A texture is a detail map: values near 1 that darken or lighten the item's own colour, so a bleached 2×4
 * and a dark one share grain.
 */
export type TextureKind =
  'wood' | 'osb' | 'drywall' | 'brick' | 'paver' | 'concrete' | 'grass' | 'mulch' | 'water';

export const TEXTURE_KINDS: readonly TextureKind[] = [
  'wood',
  'osb',
  'drywall',
  'brick',
  'paver',
  'concrete',
  'grass',
  'mulch',
  'water',
];

/** Which texture a catalog item gets, from its id, or `null` to leave it plain. */
export function textureKind(catalogItemId: string): TextureKind | null {
  const id = catalogItemId;
  if (id.includes('mulch')) return 'mulch';
  if (id.includes('.sod.') || id.includes('grass')) return 'grass';
  if (id.startsWith('landscape.soil') || id.startsWith('landscape.topsoil')) return 'mulch';
  if (id.includes('water') && !id.includes('proof') && !id.includes('icewater')) return 'water';
  if (id.startsWith('sheet.osb')) return 'osb';
  if (
    id.startsWith('drywall.') &&
    !id.includes('compound') &&
    !id.includes('tape') &&
    !id.includes('cornerbead')
  )
    return 'drywall';
  if (id.startsWith('masonry.brick')) return 'brick';
  if (
    id.startsWith('masonry.paver') ||
    id.startsWith('masonry.retaining') ||
    id.startsWith('masonry.coping') ||
    id.startsWith('tile.')
  )
    return 'paver';
  if (
    id.startsWith('masonry.cmu') ||
    id.startsWith('concrete.') ||
    id.startsWith('pool.gunite') ||
    id.startsWith('aggregate.')
  )
    return 'concrete';
  if (
    id.startsWith('lumber.') ||
    id.startsWith('decking.') ||
    id.startsWith('trim.') ||
    id.startsWith('sheet.plywood') ||
    id.startsWith('flooring.hardwood') ||
    id.startsWith('flooring.laminate') ||
    id.startsWith('flooring.lvp')
  )
    return 'wood';
  return null;
}

/** How big one repeat of a texture is in the world, in millimetres. */
export const TEXTURE_SIZE_MM: Readonly<Record<TextureKind, number>> = {
  wood: 600,
  osb: 1200,
  drywall: 1200,
  brick: 600,
  paver: 600,
  concrete: 900,
  grass: 500,
  mulch: 400,
  water: 1500,
};

export const TEXTURE_PX = 128;

/** A fixed pseudo-random value in [0, 1) from three integers: textures must come out the same every time. */
export function hash3(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise on a grid of cells that repeats every `period` cells. */
function noise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const mod = (n: number): number => ((n % period) + period) % period;
  const v = (a: number, b: number): number => hash3(mod(a), mod(b), seed);
  const s = (t: number): number => t * t * (3 - 2 * t);
  const top = v(xi, yi) * (1 - s(fx)) + v(xi + 1, yi) * s(fx);
  const bot = v(xi, yi + 1) * (1 - s(fx)) + v(xi + 1, yi + 1) * s(fx);
  return top * (1 - s(fy)) + bot * s(fy);
}

export interface Pixels {
  readonly width: number;
  readonly height: number;
  /** RGBA, 8 bits each. */
  readonly data: Uint8Array;
}

/** The pixels of a texture. Always `TEXTURE_PX` square; repeated across a surface the seams are soft, not matched. */
export function texturePixels(kind: TextureKind): Pixels {
  const n = TEXTURE_PX;
  const data = new Uint8Array(n * n * 4);
  const put = (x: number, y: number, r: number, g: number, b: number): void => {
    const i = (y * n + x) * 4;
    data[i] = Math.max(0, Math.min(255, r * 255));
    data[i + 1] = Math.max(0, Math.min(255, g * 255));
    data[i + 2] = Math.max(0, Math.min(255, b * 255));
    data[i + 3] = 255;
  };
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let r = 1,
        g = 1,
        b = 1;
      switch (kind) {
        case 'wood': {
          // long grain along x, with knots of low-frequency noise bending the rings
          const bend = noise(x / 24, y / 6, 6, 1) * 5 + noise(x / 60, y / 20, 3, 2) * 3;
          const ring = 0.5 + 0.5 * Math.sin(((y / n) * 14 + bend) * Math.PI * 2 * 0.5);
          const fine = noise(x / 2, y / 8, 64, 3);
          const v = 0.78 + 0.16 * ring + 0.08 * fine;
          r = v * 1.04;
          g = v;
          b = v * 0.9;
          break;
        }
        case 'osb': {
          // flakes: blocks of a random tone, each a few pixels long
          const fx = Math.floor(x / 10);
          const fy = Math.floor(y / 4);
          const tone = hash3(fx + (fy % 2) * 5, fy, 4);
          const v = 0.72 + 0.3 * tone;
          r = v * 1.03;
          g = v;
          b = v * 0.9;
          break;
        }
        case 'drywall': {
          const v = 0.96 + 0.04 * noise(x / 3, y / 3, 43, 5) - 0.02 * hash3(x, y, 6);
          r = v;
          g = v;
          b = v;
          break;
        }
        case 'brick': {
          const rowH = 16,
            brickW = 32,
            mortar = 2;
          const row = Math.floor(y / rowH);
          const bx = (x + (row % 2) * (brickW / 2)) % brickW;
          const inMortar = y % rowH < mortar || bx < mortar;
          if (inMortar) {
            const v = 0.78 + 0.05 * hash3(x, y, 7);
            r = v;
            g = v * 0.97;
            b = v * 0.92;
          } else {
            const tone = hash3(Math.floor((x + (row % 2) * 16) / brickW), row, 8);
            const v = 0.82 + 0.28 * tone + 0.05 * hash3(x, y, 9);
            r = v * 1.05;
            g = v * 0.92;
            b = v * 0.88;
          }
          break;
        }
        case 'paver': {
          const cell = 32;
          const joint = x % cell < 2 || y % cell < 2;
          const tone = hash3(Math.floor(x / cell), Math.floor(y / cell), 10);
          const v = joint ? 0.62 : 0.86 + 0.12 * tone + 0.06 * hash3(x, y, 11);
          r = v;
          g = v;
          b = v * 0.97;
          break;
        }
        case 'concrete': {
          const v = 0.86 + 0.1 * noise(x / 5, y / 5, 26, 12) + 0.08 * (hash3(x, y, 13) - 0.5);
          r = v;
          g = v;
          b = v * 0.98;
          break;
        }
        case 'grass': {
          const blade = noise(x / 1.5, y / 9, 85, 14);
          const v = 0.7 + 0.35 * blade + 0.1 * hash3(x, y, 15);
          r = v * 0.85;
          g = v;
          b = v * 0.7;
          break;
        }
        case 'mulch': {
          const chip = hash3(Math.floor(x / 3), Math.floor(y / 3), 16);
          const fleck = hash3(x, y, 17) > 0.93 ? 1.5 : 1;
          const v = (0.55 + 0.5 * chip) * fleck;
          r = v;
          g = v * 0.92;
          b = v * 0.85;
          break;
        }
        case 'water': {
          const w = 0.5 + 0.5 * Math.sin((x / n) * Math.PI * 6 + noise(x / 20, y / 20, 7, 18) * 5);
          const w2 = 0.5 + 0.5 * Math.sin((y / n) * Math.PI * 8 + noise(x / 15, y / 15, 9, 19) * 4);
          const v = 0.85 + 0.12 * w * w2;
          r = v * 0.9;
          g = v;
          b = v * 1.08;
          break;
        }
      }
      put(x, y, r, g, b);
    }
  return { width: n, height: n, data };
}
