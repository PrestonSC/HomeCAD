import type { Model } from './appliances';
import { shade } from './kit';

const WALL = 16; // mm: panel thickness of a wood or PVC enclosure
const GLASS = '#cfe6ea';

/**
 * An animal enclosure, front toward +y, standing on its own base (z = 0):
 * `reptile` (a PVC or wood cabinet with two sliding glass doors, a vented top strip, ventilation slots low on the front and a light bar),
 * `glass` (a glass terrarium or aquarium: glass on all sides with a black frame, and a mesh lid), `screen` (a tall mesh cage on a base for
 * chameleons and birds: a frame with mesh on all sides), `crate` (a wire dog crate with a pan), `stand` (a rack or table with shelves, for
 * enclosures to sit on; `shelves` is how many). `tall=1` on a reptile enclosure puts the doors on the front only and a vent on top.
 */
export const enclosure: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'reptile';
  const x0 = -w / 2;
  const x1 = w / 2;
  const y0 = -d / 2;
  const y1 = d / 2;
  if (kind === 'stand') {
    const shelves = Math.max(1, Number(a['shelves'] ?? 2));
    const post = 40;
    for (const px of [x0, x1 - post])
      for (const py of [y0, y1 - post])
        k.box('post', 'metal', '#2b2d30', px, py, 0, px + post, py + post, h);
    for (let i = 0; i < shelves; i++) {
      const z = (h * (i + 1)) / shelves;
      k.box('shelf', 'matte', c.main, x0, y0, z - 22, x1, y1, z);
      k.box('lip', 'matte', shade(c.main, 0.85), x0, y1 - 18, z, x1, y1, z + 30);
    }
    return;
  }
  if (kind === 'glass') {
    const f = 14;
    k.box('base', 'gloss', '#17181a', x0, y0, 0, x1, y1, f);
    k.box('glass-back', 'glass', GLASS, x0, y0, f, x1, y0 + 6, h - f);
    k.box('glass-front', 'glass', GLASS, x0, y1 - 6, f, x1, y1, h - f);
    k.box('glass-left', 'glass', GLASS, x0, y0, f, x0 + 6, y1, h - f);
    k.box('glass-right', 'glass', GLASS, x1 - 6, y0, f, x1, y1, h - f);
    k.box('rim', 'gloss', '#17181a', x0, y0, h - f, x1, y1, h);
    // the lid: a mesh panel with a light across the back
    k.box('lid-mesh', 'metal', '#2a2b2e', x0 + 20, y0 + 20, h - f, x1 - 20, y1 - 20, h - f + 1.5);
    k.box('light', 'gloss', '#f2f2ee', x0 + 40, y0 + 30, h, x1 - 40, y0 + 80, h + 16);
    return;
  }
  if (kind === 'screen') {
    const bar = 14;
    const base = Math.min(80, h * 0.1);
    k.box('base', 'matte', '#2b2d30', x0, y0, 0, x1, y1, base);
    for (const px of [x0, x1 - bar])
      for (const py of [y0, y1 - bar])
        k.box('corner', 'metal', '#2b2d30', px, py, base, px + bar, py + bar, h);
    for (const z of [base, h - bar]) k.box('rail', 'metal', '#2b2d30', x0, y0, z, x1, y1, z + bar);
    // mesh on every side: a fine, pale panel
    k.box(
      'mesh-back',
      'glass',
      '#9ca3a0',
      x0 + bar,
      y0 + bar / 2 - 1,
      base + bar,
      x1 - bar,
      y0 + bar / 2 + 1,
      h - bar,
    );
    k.box(
      'mesh-left',
      'glass',
      '#9ca3a0',
      x0 + bar / 2 - 1,
      y0 + bar,
      base + bar,
      x0 + bar / 2 + 1,
      y1 - bar,
      h - bar,
    );
    k.box(
      'mesh-right',
      'glass',
      '#9ca3a0',
      x1 - bar / 2 - 1,
      y0 + bar,
      base + bar,
      x1 - bar / 2 + 1,
      y1 - bar,
      h - bar,
    );
    k.box(
      'door',
      'glass',
      '#9ca3a0',
      x0 + bar,
      y1 - bar / 2 - 1,
      base + bar,
      x1 - bar,
      y1 - bar / 2 + 1,
      h - bar,
    );
    k.box(
      'latch',
      'metal',
      '#c8ccd0',
      x1 - bar - 24,
      y1 - 4,
      h / 2,
      x1 - bar - 8,
      y1 + 6,
      h / 2 + 40,
    );
    return;
  }
  if (kind === 'crate') {
    const bar = 6;
    const pan = Math.min(60, h * 0.1);
    k.box('pan', 'gloss', '#2a2b2e', x0, y0, 0, x1, y1, pan);
    for (const px of [x0, x1 - bar])
      for (const py of [y0, y1 - bar])
        k.box('post', 'metal', '#2a2b2e', px, py, pan, px + bar, py + bar, h);
    for (const z of [pan, h - bar]) k.box('frame', 'metal', '#2a2b2e', x0, y0, z, x1, y1, z + bar);
    for (let i = 1; i < 14; i++) {
      const px = x0 + (w * i) / 14;
      k.box('wire-front', 'metal', '#3b3d41', px, y1 - bar, pan, px + 3, y1, h - bar);
      k.box('wire-back', 'metal', '#3b3d41', px, y0, pan, px + 3, y0 + bar, h - bar);
    }
    for (let i = 1; i < 10; i++) {
      const py = y0 + (d * i) / 10;
      k.box('wire-left', 'metal', '#3b3d41', x0, py, pan, x0 + bar, py + 3, h - bar);
      k.box('wire-right', 'metal', '#3b3d41', x1 - bar, py, pan, x1, py + 3, h - bar);
    }
    return;
  }
  // reptile: a cabinet with the front open for sliding glass doors
  const base = Math.min(40, h * 0.06);
  const body = c.main;
  k.box('floor', 'matte', body, x0, y0, base, x1, y1, base + WALL);
  k.box('base', 'matte', shade(body, 0.7), x0 + 20, y0 + 20, 0, x1 - 20, y1 - 20, base);
  k.box('back', 'matte', body, x0, y0, base, x1, y0 + WALL, h);
  k.box('left', 'matte', body, x0, y0 + WALL, base, x0 + WALL, y1, h);
  k.box('right', 'matte', body, x1 - WALL, y0 + WALL, base, x1, y1, h);
  const topFront = Math.min(110, h * 0.18);
  k.box('top-back', 'matte', body, x0 + WALL, y0 + WALL, h - WALL, x1 - WALL, y1, h);
  // the vent strip across the top of the front, with slots, and a lower slot strip
  k.box('top-rail', 'matte', body, x0 + WALL, y1 - WALL, h - topFront, x1 - WALL, y1, h - WALL);
  const slots = Math.max(4, Math.floor((w - 6 * WALL) / 40));
  for (let i = 0; i < slots; i++) {
    const sx = x0 + 3 * WALL + (i * (w - 6 * WALL)) / slots;
    k.box(
      'vent',
      'rubber',
      '#17181a',
      sx,
      y1 - 1,
      h - topFront + 25,
      sx + 16,
      y1 + 0.8,
      h - WALL - 25,
    );
  }
  const lowRail = base + WALL + Math.min(90, h * 0.14);
  k.box('low-rail', 'matte', body, x0 + WALL, y1 - WALL, base + WALL, x1 - WALL, y1, lowRail);
  for (let i = 0; i < slots; i++) {
    const sx = x0 + 3 * WALL + (i * (w - 6 * WALL)) / slots;
    k.box(
      'vent-low',
      'rubber',
      '#17181a',
      sx,
      y1 - 1,
      base + WALL + 22,
      sx + 16,
      y1 + 0.8,
      lowRail - 22,
    );
  }
  // two sliding glass doors in front of each other, a little overlapped
  const gz0 = lowRail;
  const gz1 = h - topFront;
  const mid = (x0 + x1) / 2;
  k.box('door-left', 'glass', GLASS, x0 + WALL, y1 - 14, gz0, mid + 14, y1 - 10, gz1);
  k.box('door-right', 'glass', GLASS, mid - 14, y1 - 8, gz0, x1 - WALL, y1 - 4, gz1);
  k.box(
    'pull-left',
    'metal',
    '#c8ccd0',
    mid + 4,
    y1 - 14,
    gz0 + (gz1 - gz0) * 0.4,
    mid + 10,
    y1 - 4,
    gz0 + (gz1 - gz0) * 0.4 + 60,
  );
  k.box(
    'pull-right',
    'metal',
    '#c8ccd0',
    mid - 10,
    y1 - 4,
    gz0 + (gz1 - gz0) * 0.4,
    mid - 4,
    y1 + 4,
    gz0 + (gz1 - gz0) * 0.4 + 60,
  );
  // a dome heat lamp hung inside the lid at one end, with its guard, and a basking shelf under it
  const lampX = x0 + w * 0.2;
  const lampY = (y0 + y1) / 2 - 20;
  k.disc('lamp-dome', 'metal', '#c9c9c9', lampX, lampY, 55, h - WALL - 90, h - WALL, 18);
  k.disc('lamp-bulb', 'gloss', '#ffdca8', lampX, lampY, 28, h - WALL - 120, h - WALL - 90, 12);
  k.box(
    'basking-shelf',
    'matte',
    shade(body, 1.15),
    lampX - 130,
    y0 + WALL,
    h * 0.45,
    lampX + 130,
    y0 + WALL + 220,
    h * 0.45 + 14,
  );
  // a light bar inside the top (the UVB tube), and a screen vent in the lid
  k.box(
    'light-bar',
    'gloss',
    '#f2f2ee',
    lampX + 90,
    y0 + WALL + 60,
    h - WALL - 16,
    x1 - WALL - 40,
    y0 + WALL + 110,
    h - WALL,
  );
  k.box(
    'lid-screen',
    'metal',
    '#2a2b2e',
    x0 + 3 * WALL,
    y0 + 3 * WALL,
    h,
    x1 - 3 * WALL,
    y1 - 3 * WALL,
    h + 1.2,
  );
  // what goes in: a rock-look background panel on the back wall, a hide (a low cave, entrance toward the front) at the cool end and a
  // water dish by the front. `furnish=0` leaves the inside bare.
  if ((a['furnish'] ?? '1') !== '0') {
    const floor = base + WALL;
    k.box(
      'background',
      'stone',
      '#6b5f52',
      x0 + WALL,
      y0 + WALL,
      floor,
      x1 - WALL,
      y0 + WALL + 20,
      h - WALL - 4,
    );
    const hx1 = x1 - WALL - 30;
    const hx0 = Math.max(x0 + w * 0.55, hx1 - 280);
    const hy0 = y0 + WALL + 50;
    const hh = Math.min(120, (h - floor) * 0.3);
    k.box('hide', 'stone', '#7a6c5c', hx0, hy0, floor, hx1, hy0 + 220, floor + hh);
    k.box(
      'hide-top',
      'stone',
      '#8a7b6a',
      hx0 + 20,
      hy0 + 20,
      floor + hh,
      hx1 - 20,
      hy0 + 200,
      floor + hh + 14,
    );
    // the entrance: a dark opening in the front face
    k.box(
      'hide-door',
      'matte',
      '#1a1713',
      (hx0 + hx1) / 2 - 45,
      hy0 + 218,
      floor,
      (hx0 + hx1) / 2 + 45,
      hy0 + 221,
      floor + hh * 0.7,
    );
    k.disc(
      'water-dish',
      'gloss',
      '#4f7a8c',
      x0 + w * 0.3,
      y1 - WALL - 90,
      55,
      floor,
      floor + 28,
      18,
    );
  }
};
