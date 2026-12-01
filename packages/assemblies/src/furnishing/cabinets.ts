import type { Model } from './appliances';
import { IN, shade, type Kit, type Palette } from './kit';

/** A shaker door or drawer front: a flat frame, a slightly raised centre panel, and nothing else; the pull is added by the caller. */
export function doorFront(
  k: Kit,
  c: Palette,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  front: number,
  th = 19,
): void {
  k.box('door', 'satin', c.main, x0, front - th, z0, x1, front, z1);
  const m = Math.min(60, (x1 - x0) / 3, (z1 - z0) / 3);
  if (z1 - z0 > 90 && x1 - x0 > 90)
    k.box(
      'door-panel',
      'satin',
      shade(c.main, 1.07),
      x0 + m,
      front,
      z0 + m,
      x1 - m,
      front + 5,
      z1 - m,
    );
}

/**
 * A kitchen, bath or utility cabinet. `kind`: `base` (doors, a drawer at the top with `drawer=1`), `drawers` (`rows` drawers), `sink` (a false
 * front over doors), `wall`, `tall` (doors in two heights), `vanity` (a drawer, doors and a top), `corner`. The doors are shaker style
 * in the product's colour, with bar pulls.
 */
export const cabinet: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'base';
  const x0 = -w / 2;
  const x1 = w / 2;
  const front = d / 2;
  const t = 18;
  const doorT = 19;
  const carcass = shade(c.main, 0.88);
  const hasKick = kind !== 'wall';
  const kick = hasKick ? Math.min(100, h * 0.12) : 0;
  const topped = kind === 'vanity' || a['top'] === '1';
  const topZ = topped ? h - 30 : h;
  // the carcass: sides, bottom, back and, on a base, rails across the top
  k.box('side', 'matte', carcass, x0, -d / 2, kick, x0 + t, front - doorT, topZ);
  k.box('side', 'matte', carcass, x1 - t, -d / 2, kick, x1, front - doorT, topZ);
  k.box('bottom', 'matte', carcass, x0 + t, -d / 2, kick, x1 - t, front - doorT, kick + t);
  k.box('back', 'matte', shade(carcass, 0.9), x0 + t, -d / 2, kick, x1 - t, -d / 2 + 6, topZ);
  if (kind === 'wall' || kind === 'tall')
    k.box('top', 'matte', carcass, x0 + t, -d / 2, topZ - t, x1 - t, front - doorT, topZ);
  else {
    k.box(
      'rail',
      'matte',
      carcass,
      x0 + t,
      front - doorT - 80,
      topZ - t,
      x1 - t,
      front - doorT,
      topZ,
    );
    k.box('rail', 'matte', carcass, x0 + t, -d / 2, topZ - t, x1 - t, -d / 2 + 80, topZ);
  }
  if (hasKick) k.box('kick', 'rubber', '#2a2a2a', x0 + t, -d / 2 + 20, 0, x1 - t, front - 75, kick);
  const gap = 3;
  const fx0 = x0 + 1;
  const fx1 = x1 - 1;
  const z0 = kick + 1;
  const z1 = topZ - 1;
  const pull = Math.min(128, w * 0.4);
  const doors = (
    zA: number,
    zB: number,
    vertical: boolean,
    hang: 'top' | 'bottom' | 'mid',
  ): void => {
    const two = w > 24.5 * IN || a['doors'] === '2';
    const cols = two ? 2 : 1;
    const dw = (fx1 - fx0 - gap * (cols - 1)) / cols;
    for (let i = 0; i < cols; i++) {
      const xa = fx0 + i * (dw + gap);
      doorFront(k, c, xa, xa + dw, zA, zB, front, doorT);
      // pull on the free edge
      const edge =
        cols === 2
          ? i === 0
            ? xa + dw - 28
            : xa + 28
          : a['hinge'] === 'left'
            ? xa + dw - 28
            : xa + 28;
      const mid = hang === 'top' ? zB - 40 - 128 : hang === 'bottom' ? zA + 40 : (zA + zB) / 2 - 64;
      if (vertical) k.pull(edge, front, mid, 128, '#c0c0c0', true);
      else k.pull((xa + xa + dw) / 2, front, zB - 36, pull, '#c0c0c0');
    }
  };
  const drawers = (zA: number, zB: number, n: number): void => {
    const dh = (zB - zA - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const za = zA + i * (dh + gap);
      doorFront(k, c, fx0, fx1, za, za + dh, front, doorT);
      k.pull(0, front, za + dh - Math.min(40, dh * 0.3), pull, '#c0c0c0');
    }
  };
  switch (kind) {
    case 'drawers':
      drawers(z0, z1, Math.max(1, Number(a['rows'] ?? 3)));
      break;
    case 'sink': {
      const fh = 130;
      k.box('false-front', 'satin', c.main, fx0, front - doorT, z1 - fh, fx1, front, z1);
      doors(z0, z1 - fh - gap, true, 'top');
      break;
    }
    case 'tall': {
      const split = z0 + (z1 - z0) * 0.55;
      doors(z0, split - gap / 2, true, 'top');
      doors(split + gap / 2, z1, true, 'bottom');
      break;
    }
    case 'wall':
      doors(z0, z1, true, 'bottom');
      break;
    case 'vanity': {
      const dh = Math.min(150, (z1 - z0) * 0.25);
      if (a['drawers'] === '0') doors(z0, z1, true, 'top');
      else {
        drawers(z1 - dh, z1, 1);
        doors(z0, z1 - dh - gap, true, 'top');
      }
      // the top: a slab a little proud of the cabinet, with the basin let into it
      k.box('top', 'stone', '#e8e6e0', x0 - 6, -d / 2 - 6, topZ, x1 + 6, front + 14, h);
      k.box('backsplash', 'stone', '#e8e6e0', x0 - 6, -d / 2 - 6, h, x1 + 6, -d / 2 + 14, h + 100);
      k.oval(
        'basin',
        'gloss',
        '#f4f4f0',
        0,
        0,
        Math.min(w * 0.3, 260),
        Math.min(d * 0.3, 190),
        h,
        h + 6,
      );
      k.oval(
        'basin-well',
        'gloss',
        '#cfd6dc',
        0,
        0,
        Math.min(w * 0.3, 260) - 25,
        Math.min(d * 0.3, 190) - 25,
        h + 6,
        h + 8,
      );
      k.disc('faucet-base', 'chrome', '#d8d8d8', 0, -d * 0.32, 25, h, h + 10);
      k.box(
        'faucet',
        'chrome',
        '#d8d8d8',
        -12,
        -d * 0.32 - 12,
        h + 10,
        12,
        -d * 0.32 + 12,
        h + 110,
      );
      k.box('spout', 'chrome', '#d8d8d8', -10, -d * 0.32, h + 90, 10, -d * 0.32 + 130, h + 110);
      break;
    }
    case 'corner': {
      // a corner base: two doors, as a bifold, set to the front
      doors(z0, z1, true, 'top');
      break;
    }
    default: {
      // base: a drawer at the top on request (`drawer=1`), doors below
      if (a['drawer'] === '1' || w >= 30 * IN) {
        const dh = 150;
        drawers(z1 - dh, z1, 1);
        doors(z0, z1 - dh - gap, true, 'top');
      } else doors(z0, z1, true, 'top');
    }
  }
  if (a['top'] === '1' && kind !== 'vanity')
    k.box('top', 'stone', '#cfcac0', x0 - 8, -d / 2 - 8, topZ, x1 + 8, front + 30, h);
  if (kind === 'wall') {
    // an underside light strip
    k.box('under', 'matte', shade(carcass, 0.9), x0 + t, -d / 2, 0, x1 - t, front - doorT, 4);
  }
};

/** A countertop slab with a front edge: 38 mm thick, stone or laminate. */
export const countertop: Model = (k, { w, d, h }, c) => {
  const th = Math.max(h, 30);
  k.box('slab', c.metal ? 'metal' : 'stone', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, th);
  k.box(
    'edge',
    c.metal ? 'metal' : 'stone',
    shade(c.main, 0.9),
    -w / 2,
    d / 2 - 4,
    0,
    w / 2,
    d / 2,
    th,
  );
};
