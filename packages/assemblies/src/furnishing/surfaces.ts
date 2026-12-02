import type { Model } from './appliances';
import { shade } from './kit';

type V = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): V => ({ x, y, z });
const DARK = '#26272a';

/** A tiny deterministic spread (0..1) so grain and speckle look uneven without a random number. */
const spread = (i: number, seed = 1): number => {
  const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Masonry units, centred in the box, standing on z = 0:
 * `brick` (`kind` modular, king, utility, fire: a frog on the bed face and three cores through, with a faint arris on every edge),
 * `paver` (a bevelled top edge, and a spacer lug on each side; `hex=1` six-sided, `holland=1` with the herringbone nibs),
 * `retaining` (a lip-style block: the body, a rear lip, and two cores; `cap=1` a flat cap),
 * `flagstone` (an irregular slab with a rough top), `coping` (a bullnose edge), `veneer` (a thin stone veneer with a chiselled face and a bevelled edge).
 */
export const masonryUnit: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'brick';
  const col = c.main;
  if (kind === 'brick') {
    const t = 1.2;
    k.box('body', 'matte', col, -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.box('arris', 'matte', shade(col, 1.08), -w / 2, -d / 2, h - t, w / 2, -d / 2 + t, h);
    k.box('arris', 'matte', shade(col, 1.08), -w / 2, d / 2 - t, h - t, w / 2, d / 2, h);
    if ((a['frog'] ?? '1') === '1')
      k.box(
        'frog',
        'matte',
        shade(col, 0.6),
        -w * 0.32,
        -d * 0.3,
        h - 0.2,
        w * 0.32,
        d * 0.3,
        h + 0.4,
      );
    else
      for (const s of [-1, 0, 1])
        k.tube(
          'core',
          'matte',
          shade(col, 0.45),
          v(s * w * 0.27, 0, h - 0.3),
          v(s * w * 0.27, 0, h + 0.3),
          Math.min(d * 0.22, 12),
          10,
        );
    // the sanded stripes of a wire-cut face along the stretcher
    for (let i = 0; i < 5; i++)
      k.box(
        'face',
        'matte',
        shade(col, 0.92 + spread(i) * 0.1),
        -w / 2,
        d / 2 + 0.05,
        h * (0.1 + i * 0.18),
        w / 2,
        d / 2 + 0.25,
        h * (0.1 + i * 0.18) + 1.5,
      );
    return;
  }
  if (kind === 'paver') {
    const hex = (a['hex'] ?? '0') === '1';
    const bev = Math.min(4, h * 0.1);
    if (hex) {
      k.disc('body', 'stone', col, 0, 0, w / 2, 0, h - bev, 6);
      k.disc('top', 'stone', shade(col, 1.04), 0, 0, w / 2 - bev, h - bev, h, 6);
      return;
    }
    k.box('body', 'stone', col, -w / 2, -d / 2, 0, w / 2, d / 2, h - bev);
    k.box(
      'top',
      'stone',
      shade(col, 1.05),
      -w / 2 + bev,
      -d / 2 + bev,
      h - bev,
      w / 2 - bev,
      d / 2 - bev,
      h,
    );
    // the spacer lugs: a small nib on each side at mid height
    for (const s of [-1, 1]) {
      k.box(
        'lug',
        'stone',
        shade(col, 0.95),
        s * (w / 2) - (s < 0 ? 0 : -0),
        -3,
        h * 0.25,
        s * (w / 2) + (s < 0 ? -1.6 : 1.6),
        3,
        h * 0.55,
      );
      k.box(
        'lug',
        'stone',
        shade(col, 0.95),
        -3,
        s * (d / 2),
        h * 0.25,
        3,
        s * (d / 2) + (s < 0 ? -1.6 : 1.6),
        h * 0.55,
      );
    }
    return;
  }
  if (kind === 'retaining') {
    if ((a['cap'] ?? '0') === '1') {
      k.box('body', 'stone', col, -w / 2, -d / 2, 0, w / 2, d / 2, h);
      k.box('chamfer', 'stone', shade(col, 1.07), -w / 2, d / 2 - 8, h - 6, w / 2, d / 2, h);
      return;
    }
    const lip = Math.min(25, d * 0.15);
    k.box('body', 'stone', col, -w / 2, -d / 2 + lip, 0, w / 2, d / 2, h);
    k.box('lip', 'stone', shade(col, 0.92), -w / 2, -d / 2, 0, w / 2, -d / 2 + lip, h * 0.4);
    k.box(
      'face',
      'stone',
      shade(col, 1.06),
      -w / 2 + 6,
      d / 2 - 0.1,
      6,
      w / 2 - 6,
      d / 2 + 1.2,
      h - 6,
    );
    for (const s of [-1, 1])
      k.tube(
        'core',
        'matte',
        shade(col, 0.45),
        v(s * w * 0.25, 0, h - 0.3),
        v(s * w * 0.25, 0, h + 0.2),
        Math.min(d, w) * 0.12,
        10,
      );
    return;
  }
  if (kind === 'flagstone') {
    k.disc('slab', 'stone', col, 0, 0, Math.min(w, d) * 0.5, 0, h * 0.8, 7);
    k.disc(
      'rough',
      'stone',
      shade(col, 1.08),
      w * 0.05,
      -d * 0.04,
      Math.min(w, d) * 0.42,
      h * 0.8,
      h,
      7,
    );
    k.disc(
      'chip',
      'stone',
      shade(col, 0.9),
      -w * 0.18,
      d * 0.1,
      Math.min(w, d) * 0.2,
      h * 0.8,
      h * 0.95,
      5,
    );
    return;
  }
  if (kind === 'coping') {
    k.box('body', 'stone', col, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.7);
    k.box('nose', 'stone', shade(col, 1.04), -w / 2, d / 2 - d * 0.35, h * 0.7, w / 2, d / 2, h);
    k.box('drip', 'matte', DARK, -w / 2, d / 2 - 14, 0, w / 2, d / 2 - 11, 3);
    return;
  }
  // thin veneer: a chiselled face with three raised bands and a bevelled edge
  k.box('body', 'stone', col, -w / 2, -d / 2, 0, w / 2, d / 2, h);
  for (let i = 0; i < 4; i++)
    k.box(
      'face',
      'stone',
      shade(col, 0.9 + spread(i, 2) * 0.2),
      -w / 2 + 3,
      -d / 2 + 4 + i * (d / 4.2),
      h - 0.1,
      w / 2 - 3 - spread(i, 3) * 8,
      -d / 2 + 4 + i * (d / 4.2) + d / 5,
      h + 3,
    );
};

/**
 * Floor boards and planks, lying flat with the length along x, `species` setting the grain look:
 * the body, a micro-bevel on each long edge, a tongue on one long edge and a groove on the other (and on one end), and the grain running
 * the length of the top. `layers=1` shows an engineered board's thin wear layer on a ply core; `click=1` a click-lock lip instead of a tongue.
 */
export const plank: Model = (k, { w, d, h }, c, a) => {
  const col = c.main;
  const click = (a['click'] ?? '0') === '1';
  const layers = (a['layers'] ?? '0') === '1';
  const bev = Math.min(1.2, h * 0.12);
  if (layers) {
    k.box('core', 'wood', '#c9b58a', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.75);
    k.box('wear', 'wood', col, -w / 2, -d / 2, h * 0.75, w / 2, d / 2, h);
  } else k.box('body', click ? 'matte' : 'wood', col, -w / 2, -d / 2, 0, w / 2, d / 2, h);
  // bevels: a darker strip down each long edge of the top
  k.box(
    'bevel',
    'wood',
    shade(col, 0.72),
    -w / 2,
    -d / 2,
    h - 0.01,
    w / 2,
    -d / 2 + bev * 1.6,
    h + 0.3,
  );
  k.box(
    'bevel',
    'wood',
    shade(col, 0.72),
    -w / 2,
    d / 2 - bev * 1.6,
    h - 0.01,
    w / 2,
    d / 2,
    h + 0.3,
  );
  // the tongue: a strip standing out of one side, and its groove (a dark slot) on the other
  if (click) {
    k.box('lip', 'matte', shade(col, 0.8), -w / 2, d / 2, 0, w / 2, d / 2 + 4, h * 0.4);
    k.box('groove', 'matte', DARK, -w / 2, -d / 2 - 0.1, h * 0.15, w / 2, -d / 2 + 2.2, h * 0.5);
  } else {
    k.box('tongue', 'wood', shade(col, 0.9), -w / 2, d / 2, h * 0.3, w / 2, d / 2 + 5, h * 0.62);
    k.box('groove', 'matte', DARK, -w / 2, -d / 2 - 0.1, h * 0.3, w / 2, -d / 2 + 3, h * 0.62);
    k.box(
      'end-tongue',
      'wood',
      shade(col, 0.9),
      w / 2,
      -d * 0.4,
      h * 0.3,
      w / 2 + 5,
      d * 0.4,
      h * 0.62,
    );
    k.box(
      'end-groove',
      'matte',
      DARK,
      -w / 2 - 0.1,
      -d * 0.4,
      h * 0.3,
      -w / 2 + 3,
      d * 0.4,
      h * 0.62,
    );
  }
  // grain: thin darker streaks along the length, none of them the same
  const n = Math.max(3, Math.min(9, Math.round(d / 18)));
  for (let i = 0; i < n; i++) {
    const y = -d / 2 + (i + 0.5 + (spread(i) - 0.5) * 0.6) * (d / n);
    const x0 = -w / 2 + spread(i, 4) * w * 0.15;
    const x1 = w / 2 - spread(i, 5) * w * 0.25;
    k.box(
      'grain',
      'wood',
      shade(col, 0.82 + spread(i, 6) * 0.1),
      x0,
      y - 0.6,
      h,
      x1,
      y + 0.6,
      h + 0.25,
    );
  }
};

/**
 * Tile (centred, lying flat): `kind` plain (a biscuit body and a glazed top inside a bevelled edge), `sheet` (a mesh-backed sheet of small
 * tiles: `cols` x `rows`, `shape` square, hex or round), `encaustic` (a four-quarter patterned cement tile), `stone` (a natural face with
 * a cleft or honed surface and a few veins).
 */
export const tilePiece: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'plain';
  const col = c.main;
  if (kind === 'sheet') {
    const cols = Number(a['cols'] ?? 6);
    const rows = Number(a['rows'] ?? 6);
    const shape = a['shape'] ?? 'square';
    k.box('mesh', 'matte', '#d8d2c4', -w / 2, -d / 2, 0, w / 2, d / 2, 1);
    const gx = w / cols;
    const gy = d / rows;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const cx = -w / 2 + (i + 0.5) * gx + (shape === 'hex' && j % 2 ? gx / 2 : 0);
        const cy = -d / 2 + (j + 0.5) * gy;
        if (cx > w / 2 - gx * 0.2) continue;
        const tone = shade(col, 0.94 + spread(i * 7 + j, 1) * 0.12);
        if (shape === 'square')
          k.box(
            'tile',
            'gloss',
            tone,
            cx - gx * 0.44,
            cy - gy * 0.44,
            1,
            cx + gx * 0.44,
            cy + gy * 0.44,
            h,
          );
        else
          k.disc(
            'tile',
            'gloss',
            tone,
            cx,
            cy,
            Math.min(gx, gy) * 0.46,
            1,
            h,
            shape === 'hex' ? 6 : 14,
          );
      }
    return;
  }
  if (kind === 'encaustic') {
    k.box('body', 'stone', '#b9b3a6', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.7);
    const q = [
      [-1, -1, '#2f4f6f'],
      [1, -1, '#d8d2c4'],
      [-1, 1, '#d8d2c4'],
      [1, 1, '#2f4f6f'],
    ] as const;
    for (const [sx, sy, tone] of q)
      k.box(
        'motif',
        'stone',
        tone,
        sx < 0 ? -w / 2 + 1.2 : 0.4,
        sy < 0 ? -d / 2 + 1.2 : 0.4,
        h * 0.7,
        sx < 0 ? -0.4 : w / 2 - 1.2,
        sy < 0 ? -0.4 : d / 2 - 1.2,
        h,
      );
    k.disc('rosette', 'stone', '#c9a24a', 0, 0, Math.min(w, d) * 0.18, h * 0.7, h + 0.2, 12);
    return;
  }
  const bev = Math.min(0.8, h * 0.1);
  if (kind === 'stone') {
    k.box('body', 'stone', col, -w / 2, -d / 2, 0, w / 2, d / 2, h);
    for (let i = 0; i < 4; i++)
      k.box(
        'vein',
        'stone',
        shade(col, 0.75 + spread(i, 8) * 0.2),
        -w / 2 + spread(i, 9) * w * 0.4,
        -d / 2 + (i + 0.5) * (d / 4),
        h,
        w / 2 - spread(i, 10) * w * 0.3,
        -d / 2 + (i + 0.5) * (d / 4) + 1.1,
        h + 0.3,
      );
    return;
  }
  // plain tile: a body under a glaze, with the edge bevelled
  k.box('body', 'matte', '#d8d2c4', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.7);
  k.box('glaze', 'gloss', col, -w / 2 + bev, -d / 2 + bev, h * 0.7, w / 2 - bev, d / 2 - bev, h);
  k.box('edge', 'gloss', shade(col, 0.88), -w / 2, -d / 2, h * 0.7, w / 2, -d / 2 + bev, h * 0.95);
  k.box('edge', 'gloss', shade(col, 0.88), -w / 2, d / 2 - bev, h * 0.7, w / 2, d / 2, h * 0.95);
  k.box('edge', 'gloss', shade(col, 0.88), -w / 2, -d / 2, h * 0.7, -w / 2 + bev, d / 2, h * 0.95);
  k.box('edge', 'gloss', shade(col, 0.88), w / 2 - bev, -d / 2, h * 0.7, w / 2, d / 2, h * 0.95);
};
