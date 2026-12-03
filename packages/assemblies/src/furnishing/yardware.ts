import type { Model } from './appliances';
import { shade } from './kit';

type V = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): V => ({ x, y, z });

/**
 * Spas and hot-tub kinds the plain `hottub` does not draw. `kind`: `round` (a round tub on a plinth), `swim` (a swim spa: a long
 * pool with a current jet at one end and steps), `barrel` (a wood-fired or electric cedar barrel), `inflatable` (a soft-sided tub with a
 * pump box), `corner` (a corner-fit triangle-ish tub), `plunge` (a small cold plunge tub on legs). `open=1` leaves the cover off.
 */
export const spaWare: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'round';
  const open = a['open'] === '1';
  const water = (rx: number, ry: number, z: number): void => {
    k.box('water', 'glass', '#6fb8d8', -rx, -ry, z, rx, ry, z + 8);
  };
  if (kind === 'round' || kind === 'barrel' || kind === 'plunge') {
    const r = Math.min(w, d) / 2;
    const wood = kind === 'barrel';
    if (wood) {
      for (let i = 0; i < 16; i++) {
        const t = (i / 16) * Math.PI * 2;
        k.tube(
          `stave/${i}`,
          'wood',
          i % 2 ? '#a9835a' : '#b78f64',
          v(Math.cos(t) * r * 0.97, Math.sin(t) * r * 0.97, 0),
          v(Math.cos(t) * r * 0.97, Math.sin(t) * r * 0.97, h * 0.92),
          70,
          5,
        );
      }
      for (const z of [h * 0.1, h * 0.5, h * 0.88])
        k.disc(`hoop/${z.toFixed(0)}`, 'metal', '#555555', 0, 0, r * 1.01, z, z + 20, 24);
    } else {
      k.disc('plinth', 'wood', '#5a3e2a', 0, 0, r * 0.94, 0, h * 0.12, 28);
      k.disc('skirt', 'wood', '#5a3e2a', 0, 0, r * 0.97, h * 0.12, h * 0.84, 28);
      k.disc('shell', 'gloss', c.main, 0, 0, r, h * 0.84, h, 28);
    }
    if (!open) k.disc('cover', 'rubber', '#3a3a3a', 0, 0, r * 1.02, h, h + 90, 28);
    else {
      k.disc('water', 'glass', '#6fb8d8', 0, 0, r * 0.85, h * 0.88, h * 0.94, 28);
      k.disc('seat', 'gloss', shade(c.main, 0.92), 0, 0, r * 0.6, h * 0.5, h * 0.6, 20);
    }
    k.box('panel', 'screen', '#0d1114', -60, -40 + r * 0.9, h * 0.55, 60, r * 0.9, h * 0.75);
    return;
  }
  if (kind === 'swim') {
    k.box(
      'plinth',
      'wood',
      '#5a3e2a',
      -w / 2 + 40,
      -d / 2 + 40,
      0,
      w / 2 - 40,
      d / 2 - 40,
      h * 0.1,
    );
    k.box(
      'skirt',
      'wood',
      '#5a3e2a',
      -w / 2 + 20,
      -d / 2 + 20,
      h * 0.1,
      w / 2 - 20,
      d / 2 - 20,
      h * 0.86,
    );
    k.box('shell', 'gloss', c.main, -w / 2, -d / 2, h * 0.86, w / 2, d / 2, h);
    if (open) {
      water(w / 2 - 140, d / 2 - 140, h * 0.9);
      for (let i = 0; i < 3; i++)
        k.box(
          `jet/${i}`,
          'metal',
          '#9aa4aa',
          -w / 2 + 160,
          -d * 0.3 + i * d * 0.3,
          h * 0.88,
          -w / 2 + 220,
          -d * 0.3 + i * d * 0.3 + 40,
          h * 0.92,
        );
    } else
      k.box(
        'cover',
        'rubber',
        '#3a3a3a',
        -w / 2 - 20,
        -d / 2 - 20,
        h,
        w / 2 + 20,
        d / 2 + 20,
        h + 100,
      );
    for (let i = 0; i < 3; i++)
      k.box(
        `step/${i}`,
        'wood',
        '#a9835a',
        w / 2 - 20 + i * 70,
        -d * 0.2,
        0,
        w / 2 + 60 + i * 70,
        d * 0.2,
        400 - i * 120,
      );
    k.box('panel', 'screen', '#0d1114', -w * 0.1, d / 2, h * 0.5, w * 0.1, d / 2 + 20, h * 0.7);
    return;
  }
  if (kind === 'inflatable') {
    const r = Math.min(w, d) / 2;
    k.disc('floor', 'rubber', '#555a60', 0, 0, r, 0, 20, 24);
    k.disc('wall', 'rubber', c.main, 0, 0, r, 20, h * 0.85, 24);
    k.disc('ring', 'rubber', shade(c.main, 1.15), 0, 0, r * 1.02, h * 0.85, h, 24);
    if (!open) k.disc('cover', 'rubber', '#3a3a3a', 0, 0, r * 0.95, h, h + 60, 24);
    k.box('pump', 'satin', '#2a2a2c', r * 0.5, r * 0.7, 0, r * 0.5 + 360, r * 0.7 + 300, 300);
    return;
  }
  if (kind === 'corner') {
    k.box(
      'cabinet',
      'wood',
      '#5a3e2a',
      -w / 2 + 20,
      -d / 2 + 20,
      0,
      w / 2 - 20,
      d / 2 - 20,
      h * 0.86,
    );
    k.box('shell', 'gloss', c.main, -w / 2, -d / 2, h * 0.86, w / 2, d / 2, h);
    k.box('cut', 'gloss', shade(c.main, 0.8), -w / 2, -d / 2, h * 0.9, -w * 0.1, -d * 0.1, h * 1.0);
    if (!open)
      k.box(
        'cover',
        'rubber',
        '#3a3a3a',
        -w / 2 - 20,
        -d / 2 - 20,
        h,
        w / 2 + 20,
        d / 2 + 20,
        h + 100,
      );
    else water(w / 2 - 120, d / 2 - 120, h * 0.9);
    return;
  }
  // plunge: a small tub on legs
  k.box('tub', 'gloss', c.main, -w / 2, -d / 2, h * 0.2, w / 2, d / 2, h);
  water(w / 2 - 60, d / 2 - 60, h * 0.88);
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      k.box(
        `leg/${sx}${sy}`,
        'metal',
        '#555555',
        sx * (w / 2 - 50) - 25,
        sy * (d / 2 - 50) - 25,
        0,
        sx * (w / 2 - 50) + 25,
        sy * (d / 2 - 50) + 25,
        h * 0.2,
      );
};

/**
 * Garden structures that are not the plain pergola. `kind`: `octagon` (an eight-sided gazebo with a pitched roof), `screened` (posts
 * with mesh panels, a hip roof and a door), `pavilion` (a gabled roof on four posts with a beam), `leanto` (a pergola with a
 * single sloped roof against a wall; the wall side -y), `cabana` (a small roofed hut with curtains), `arbor` (an arch with a
 * trellis and a bench), `carport` (a flat roof on posts), `shade` (a sail on poles).
 */
export const gardenStructure: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'octagon';
  const wood = c.main;
  const post = 120;
  const posts = (pts: ReadonlyArray<readonly [number, number]>, z1: number): void => {
    for (const [x, y] of pts)
      k.box('post', 'wood', wood, x - post / 2, y - post / 2, 0, x + post / 2, y + post / 2, z1);
  };
  const corners: ReadonlyArray<readonly [number, number]> = [
    [-w / 2 + post / 2, -d / 2 + post / 2],
    [w / 2 - post / 2, -d / 2 + post / 2],
    [w / 2 - post / 2, d / 2 - post / 2],
    [-w / 2 + post / 2, d / 2 - post / 2],
  ];
  if (kind === 'octagon') {
    const r = Math.min(w, d) / 2 - post;
    const pts: Array<readonly [number, number]> = [];
    for (let i = 0; i < 8; i++)
      pts.push([
        Math.cos((i / 8) * Math.PI * 2 + Math.PI / 8) * r,
        Math.sin((i / 8) * Math.PI * 2 + Math.PI / 8) * r,
      ]);
    posts(pts, h * 0.7);
    k.disc('floor', 'wood', '#a9835a', 0, 0, r + 80, 0, 80, 8);
    k.disc('ring-beam', 'wood', shade(wood, 0.92), 0, 0, r + 150, h * 0.7, h * 0.7 + 160, 8);
    for (let i = 0; i < 8; i++) {
      const t = (i / 8) * Math.PI * 2 + Math.PI / 8;
      k.tube(
        `rafter/${i}`,
        'wood',
        shade(wood, 1.05),
        v(Math.cos(t) * (r + 150), Math.sin(t) * (r + 150), h * 0.7 + 160),
        v(0, 0, h),
        40,
        6,
      );
    }
    k.disc('roof', 'matte', '#5a4a3a', 0, 0, r + 150, h * 0.7 + 160, h * 0.7 + 190, 8);
    k.disc('finial', 'metal', '#333333', 0, 0, 30, h * 0.97, h, 8);
    return;
  }
  if (kind === 'screened') {
    posts(corners, h * 0.8);
    for (const y of [-d / 2 + post / 2, d / 2 - post / 2])
      k.box(
        'beam',
        'wood',
        shade(wood, 0.92),
        -w / 2,
        y - 70,
        h * 0.8,
        w / 2,
        y + 70,
        h * 0.8 + 140,
      );
    for (const [x0, y0, x1, y1] of [
      [-w / 2 + post, -d / 2 + 30, w / 2 - post, -d / 2 + 34],
      [-w / 2 + post, d / 2 - 34, w / 2 - post, d / 2 - 30],
      [-w / 2 + 30, -d / 2 + post, -w / 2 + 34, d / 2 - post],
      [w / 2 - 34, -d / 2 + post, w / 2 - 30, d / 2 - post],
    ] as const)
      k.box('screen', 'glass', '#9ab0b0', x0, y0, 250, x1, y1, h * 0.8 - 20);
    k.box('kneewall', 'wood', wood, -w / 2, -d / 2 + 20, 0, w / 2, -d / 2 + 60, 250);
    for (let i = 0; i < 6; i++) {
      const t = i / 6;
      k.box(
        `hip/${i}`,
        'wood',
        shade(wood, 1.05),
        -w / 2 + (w * t) / 2,
        -d / 2 + (d * t) / 2,
        h * 0.8 + 140 + (h * 0.2 - 140) * t,
        w / 2 - (w * t) / 2,
        d / 2 - (d * t) / 2,
        h * 0.8 + 140 + (h * 0.2 - 140) * (t + 1 / 6) + 20,
      );
    }
    k.box('door', 'wood', shade(wood, 0.85), -450, d / 2 - 36, 0, 450, d / 2 - 28, h * 0.72);
    return;
  }
  if (kind === 'pavilion') {
    posts(corners, h * 0.75);
    for (const x of [-w / 2 + post / 2, w / 2 - post / 2])
      k.box(
        'beam',
        'wood',
        shade(wood, 0.92),
        x - 70,
        -d / 2,
        h * 0.75,
        x + 70,
        d / 2,
        h * 0.75 + 190,
      );
    k.box('ridge', 'wood', shade(wood, 1.1), -60, -d / 2 - 150, h - 160, 60, d / 2 + 150, h);
    for (let i = 0; i < 9; i++) {
      const y = -d / 2 - 150 + ((d + 300) * i) / 8;
      for (const s of [-1, 1])
        k.box(
          `rafter/${i}${s}`,
          'wood',
          wood,
          s < 0 ? -w / 2 - 250 : 0,
          y - 25,
          h * 0.75 + 190 + (s < 0 ? 0 : h * 0.25 - 190),
          s < 0 ? 0 : w / 2 + 250,
          y + 25,
          h * 0.75 + 190 + (s < 0 ? h * 0.25 - 190 : 0) + 60,
        );
    }
    return;
  }
  if (kind === 'leanto') {
    posts(
      [
        [-w / 2 + post / 2, d / 2 - post / 2],
        [w / 2 - post / 2, d / 2 - post / 2],
        [0, d / 2 - post / 2],
      ],
      h * 0.8,
    );
    k.box('ledger', 'wood', shade(wood, 0.9), -w / 2, -d / 2, h - 190, w / 2, -d / 2 + 60, h);
    k.box(
      'beam',
      'wood',
      shade(wood, 0.92),
      -w / 2,
      d / 2 - 140,
      h * 0.8,
      w / 2,
      d / 2 + 20,
      h * 0.8 + 190,
    );
    const n = Math.max(5, Math.round(w / 500));
    for (let i = 0; i <= n; i++) {
      const x = -w / 2 + 40 + (i * (w - 80)) / n;
      k.box(
        `rafter/${i}`,
        'wood',
        wood,
        x - 25,
        -d / 2 + 60,
        h * 0.8 + 100,
        x + 25,
        d / 2 + 150,
        h - 50,
      );
    }
    return;
  }
  if (kind === 'cabana') {
    posts(corners, h * 0.82);
    for (const y of [-d / 2 + post / 2, d / 2 - post / 2])
      k.box(
        'beam',
        'wood',
        shade(wood, 0.92),
        -w / 2,
        y - 60,
        h * 0.82,
        w / 2,
        y + 60,
        h * 0.82 + 150,
      );
    k.box(
      'roof',
      'matte',
      '#6b5a48',
      -w / 2 - 200,
      -d / 2 - 200,
      h * 0.82 + 150,
      w / 2 + 200,
      d / 2 + 200,
      h * 0.82 + 190,
    );
    for (const [x0, x1] of [
      [-w / 2 + 130, -w * 0.15],
      [w * 0.15, w / 2 - 130],
    ] as const)
      k.box('curtain', 'fabric', '#e9e2d2', x0, d / 2 - 60, h * 0.1, x1, d / 2 - 40, h * 0.82);
    k.box(
      'daybed',
      'fabric',
      '#d8cdb8',
      -w / 2 + 250,
      -d / 2 + 250,
      280,
      w / 2 - 250,
      d / 2 - 700,
      520,
    );
    return;
  }
  if (kind === 'arbor') {
    for (const s of [-1, 1])
      k.box(
        `post/${s}`,
        'wood',
        wood,
        s * (w / 2 - post) - post / 2,
        -d / 2,
        0,
        s * (w / 2 - post) + post / 2,
        -d / 2 + post,
        h * 0.88,
      );
    for (let i = 0; i < 9; i++) {
      const t = (i / 8) * Math.PI;
      const x = Math.cos(t) * (w / 2 - post);
      k.box(
        `arch/${i}`,
        'wood',
        shade(wood, 1.05),
        x - 45,
        -d / 2,
        h * 0.84 + Math.sin(t) * h * 0.16 - 45,
        x + 45,
        -d / 2 + 60,
        h * 0.84 + Math.sin(t) * h * 0.16 + 45,
      );
    }
    for (const s of [-1, 1])
      for (let i = 0; i < 5; i++)
        k.box(
          `trellis/${s}${i}`,
          'wood',
          shade(wood, 1.1),
          s * (w / 2 - post) - 20,
          -d / 2 + 20,
          h * 0.1 + i * h * 0.16,
          s * (w / 2 - post) + 20,
          d / 2 - 20,
          h * 0.1 + i * h * 0.16 + 30,
        );
    k.box('bench', 'wood', shade(wood, 1.12), -w * 0.3, -d * 0.1, 380, w * 0.3, d / 2 - 60, 440);
    return;
  }
  if (kind === 'carport') {
    posts(corners, h * 0.9);
    posts(
      [
        [-w / 2 + post / 2, 0],
        [w / 2 - post / 2, 0],
      ],
      h * 0.9,
    );
    for (const x of [-w / 2 + post / 2, w / 2 - post / 2])
      k.box(
        'beam',
        'wood',
        shade(wood, 0.92),
        x - 90,
        -d / 2,
        h * 0.9,
        x + 90,
        d / 2,
        h * 0.9 + 190,
      );
    k.box(
      'roof',
      'metal',
      '#8a9096',
      -w / 2 - 100,
      -d / 2 - 100,
      h * 0.9 + 190,
      w / 2 + 100,
      d / 2 + 100,
      h * 0.9 + 215,
    );
    return;
  }
  // shade sail on poles
  for (const [x, y] of corners)
    k.tube('pole', 'metal', '#8a8f94', v(x, y, 0), v(x, y, h * 0.9 + 0), 50, 8);
  k.box(
    'sail-a',
    'fabric',
    c.main,
    -w / 2 + 60,
    -d / 2 + 60,
    h * 0.78,
    w / 2 - 60,
    d / 2 - 60,
    h * 0.8,
  );
  k.box(
    'sail-b',
    'fabric',
    shade(c.main, 0.9),
    -w * 0.3,
    -d * 0.3,
    h * 0.84,
    w * 0.3,
    d * 0.3,
    h * 0.86,
  );
  for (const [x, y] of corners)
    k.tube('cable', 'metal', '#9a9ca0', v(x, y, h * 0.88), v(x * 0.9, y * 0.9, h * 0.8), 4, 6);
};
