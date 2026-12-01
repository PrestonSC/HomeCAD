import type { Model } from './appliances';
import { shade } from './kit';

export const toilet: Model = (k, { w, d, h }) => {
  const white = '#f4f4f2';
  const tank = 190;
  // the tank at the back, a lid, a flush button
  k.box('tank', 'gloss', white, -w / 2, -d / 2, h * 0.45, w / 2, -d / 2 + tank, h * 0.88);
  k.box(
    'tank-lid',
    'gloss',
    shade(white, 0.98),
    -w / 2 - 8,
    -d / 2 - 6,
    h * 0.88,
    w / 2 + 8,
    -d / 2 + tank + 10,
    h * 0.88 + 26,
  );
  k.disc('flush', 'chrome', '#d8d8d8', 0, -d / 2 + tank / 2, 18, h * 0.88 + 26, h * 0.88 + 36, 12);
  // the bowl: a base, the bowl itself, the seat and lid
  k.oval(
    'base',
    'gloss',
    white,
    0,
    -d / 2 + tank + (d - tank) * 0.45,
    w * 0.28,
    (d - tank) * 0.34,
    0,
    h * 0.28,
  );
  k.oval(
    'bowl',
    'gloss',
    white,
    0,
    -d / 2 + tank + (d - tank) * 0.5,
    w * 0.46,
    (d - tank) * 0.5,
    h * 0.28,
    h * 0.46,
  );
  k.oval(
    'seat',
    'gloss',
    '#fbfbf9',
    0,
    -d / 2 + tank + (d - tank) * 0.5,
    w * 0.46,
    (d - tank) * 0.5,
    h * 0.46,
    h * 0.46 + 22,
  );
  k.oval(
    'seat-well',
    'gloss',
    '#d9dee2',
    0,
    -d / 2 + tank + (d - tank) * 0.52,
    w * 0.3,
    (d - tank) * 0.36,
    h * 0.46 + 22,
    h * 0.46 + 24,
  );
};

export const tub: Model = (k, { w, d, h }) => {
  const white = '#f4f4f2';
  const wall = 70;
  k.box('apron', 'gloss', white, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.9);
  // the well: the rim is the walls; the floor is lower and a bluish white
  k.box('rim', 'gloss', white, -w / 2, -d / 2, h * 0.9, w / 2, -d / 2 + wall, h);
  k.box('rim', 'gloss', white, -w / 2, d / 2 - wall, h * 0.9, w / 2, d / 2, h);
  k.box('rim', 'gloss', white, -w / 2, -d / 2, h * 0.9, -w / 2 + wall, d / 2, h);
  k.box('rim', 'gloss', white, w / 2 - wall, -d / 2, h * 0.9, w / 2, d / 2, h);
  k.box(
    'floor',
    'gloss',
    '#dfe6eb',
    -w / 2 + wall,
    -d / 2 + wall,
    h * 0.9,
    w / 2 - wall,
    d / 2 - wall,
    h * 0.9 + 4,
  );
  k.disc('drain', 'chrome', '#d0d0d0', -w / 2 + 200, 0, 28, h * 0.9 + 4, h * 0.9 + 8, 12);
  k.box(
    'spout',
    'chrome',
    '#d8d8d8',
    w / 2 - 250,
    -d / 2 - 10,
    h * 0.9,
    w / 2 - 190,
    -d / 2 + 140,
    h * 0.9 + 40,
  );
  k.box(
    'valve',
    'chrome',
    '#d8d8d8',
    w / 2 - 280,
    -d / 2 - 8,
    h + 150,
    w / 2 - 180,
    -d / 2,
    h + 250,
  );
};

export const shower: Model = (k, { w, d, h }) => {
  k.box('pan', 'gloss', '#f0f0ee', -w / 2, -d / 2, 0, w / 2, d / 2, 80);
  k.box('pan-floor', 'gloss', '#dfe3e6', -w / 2 + 50, -d / 2 + 50, 80, w / 2 - 50, d / 2 - 50, 84);
  k.disc('drain', 'chrome', '#d0d0d0', 0, 0, 40, 84, 88, 12);
  // glass: two panels in thin frames on the open sides, and the wall tile on the back
  k.box('wall', 'satin', '#e8ece8', -w / 2, -d / 2, 80, w / 2, -d / 2 + 18, h);
  k.box('wall', 'satin', '#e8ece8', -w / 2, -d / 2, 80, -w / 2 + 18, d / 2, h);
  k.box('glass-front', 'glass', '#b9d3dc', -w / 2 + 18, d / 2 - 8, 80, w / 2, d / 2, h - 80);
  k.box('glass-side', 'glass', '#b9d3dc', w / 2 - 8, -d / 2 + 18, 80, w / 2, d / 2, h - 80);
  k.box('frame', 'chrome', '#c0c0c0', w / 2 - 20, d / 2 - 20, 80, w / 2, d / 2, h - 60);
  k.box(
    'head-arm',
    'chrome',
    '#d8d8d8',
    -20,
    -d / 2 + 18,
    h * 0.62,
    20,
    -d / 2 + 260,
    h * 0.62 + 30,
  );
  k.disc('head', 'chrome', '#d8d8d8', 0, -d / 2 + 260, 80, h * 0.62 - 10, h * 0.62 + 10, 14);
  k.disc('valve', 'chrome', '#d8d8d8', -w * 0.25, -d / 2 + 18, 45, h * 0.4, h * 0.4 + 10, 12);
};

export const kitchenSink: Model = (k, { w, d, h }) => {
  const steel = '#c9ccd0';
  const rim = 30;
  k.box('rim', 'metal', steel, -w / 2, -d / 2, h - 14, w / 2, d / 2, h);
  k.box(
    'bowl-l',
    'metal',
    shade(steel, 0.8),
    -w / 2 + rim,
    -d / 2 + rim,
    20,
    -6,
    d / 2 - rim,
    h - 14,
  );
  k.box(
    'bowl-r',
    'metal',
    shade(steel, 0.8),
    6,
    -d / 2 + rim,
    20,
    w / 2 - rim,
    d / 2 - rim,
    h - 14,
  );
  k.box(
    'bowl-floor-l',
    'metal',
    shade(steel, 0.65),
    -w / 2 + rim + 30,
    -d / 2 + rim + 30,
    20,
    -36,
    d / 2 - rim - 30,
    24,
  );
  k.box(
    'bowl-floor-r',
    'metal',
    shade(steel, 0.65),
    36,
    -d / 2 + rim + 30,
    20,
    w / 2 - rim - 30,
    d / 2 - rim - 30,
    24,
  );
  k.box('divider', 'metal', steel, -6, -d / 2 + rim, 20, 6, d / 2 - rim, h - 6);
  k.disc('faucet-base', 'chrome', '#d8d8d8', 0, -d / 2 + 50, 26, h, h + 14);
  k.disc('faucet-neck', 'chrome', '#d8d8d8', 0, -d / 2 + 50, 14, h + 14, h + 300);
  k.box('spout', 'chrome', '#d8d8d8', -9, -d / 2 + 40, h + 280, 9, -d / 2 + 260, h + 300);
  k.box('lever', 'chrome', '#d8d8d8', 20, -d / 2 + 44, h + 30, 110, -d / 2 + 58, h + 44);
};

export const waterHeater: Model = (k, { w, h }) => {
  const r = w / 2;
  k.disc('tank', 'gloss', '#ececec', 0, 0, r, 40, h - 80, 28);
  k.disc('base', 'rubber', '#555555', 0, 0, r * 0.95, 0, 40, 20);
  k.disc('dome', 'gloss', '#dcdcdc', 0, 0, r * 0.8, h - 80, h - 40, 24);
  k.disc('dome-2', 'gloss', '#dcdcdc', 0, 0, r * 0.5, h - 40, h - 20, 20);
  k.disc('pipe-cold', 'metal', '#3a6ea8', -100, 0, 18, h - 20, h + 120, 10);
  k.disc('pipe-hot', 'metal', '#b84a3a', 100, 0, 18, h - 20, h + 120, 10);
  k.box('valve', 'chrome', '#c8a951', r * 0.8, -20, h * 0.7, r + 60, 20, h * 0.7 + 35);
  k.box('control', 'matte', '#3a3a3a', -80, r - 10, 220, 80, r + 40, 420);
  k.disc('dial', 'rubber', '#d8d8d8', 0, r + 40, 22, 300, 330, 12);
};

export const furnace: Model = (k, { w, d, h }) => {
  const front = d / 2;
  k.box('cabinet', 'satin', '#d8d6d0', -w / 2, -d / 2, 0, w / 2, front - 20, h * 0.78);
  k.box(
    'upper-panel',
    'satin',
    '#c9c7c0',
    -w / 2 + 10,
    front - 20,
    h * 0.42,
    w / 2 - 10,
    front,
    h * 0.76,
  );
  k.box('lower-panel', 'satin', '#c9c7c0', -w / 2 + 10, front - 20, 20, w / 2 - 10, front, h * 0.4);
  k.box('window', 'screen', '#0d1114', -w * 0.18, front, h * 0.6, w * 0.18, front + 3, h * 0.7);
  k.box('plenum', 'metal', '#9a9a9a', -w * 0.45, -d * 0.45, h * 0.78, w * 0.45, d * 0.45, h);
  k.disc('flue', 'metal', '#8a8a8a', w * 0.3, -d * 0.3, 60, h, h + 150, 14);
  k.box('filter-slot', 'rubber', '#333333', -w * 0.4, front, 6, w * 0.4, front + 4, 16);
};

export const condenser: Model = (k, { w, d, h }) => {
  k.box('case', 'satin', '#c8c6c0', -w / 2, -d / 2, 40, w / 2, d / 2, h - 30);
  k.box('base', 'rubber', '#333333', -w / 2 + 20, -d / 2 + 20, 0, w / 2 - 20, d / 2 - 20, 40);
  for (let i = 0; i < 12; i++) {
    const z = 90 + i * ((h - 180) / 12);
    k.box('louver', 'metal', '#8a8a88', -w / 2 - 3, -d / 2 + 30, z, -w / 2 + 2, d / 2 - 30, z + 14);
    k.box('louver', 'metal', '#8a8a88', w / 2 - 2, -d / 2 + 30, z, w / 2 + 3, d / 2 - 30, z + 14);
    k.box('louver', 'metal', '#8a8a88', -w / 2 + 30, d / 2 - 2, z, w / 2 - 30, d / 2 + 3, z + 14);
  }
  k.disc('top', 'satin', '#b8b6b0', 0, 0, w / 2 + 6, h - 30, h - 18, 24);
  k.disc('fan-guard', 'metal', '#222222', 0, 0, w * 0.4, h - 18, h - 8, 24);
  k.disc('fan-hub', 'rubber', '#111111', 0, 0, w * 0.1, h - 8, h, 12);
  k.box('blade', 'rubber', '#111111', -w * 0.34, -25, h - 10, w * 0.34, 25, h - 6);
};

export const panel: Model = (k, { w, d, h }) => {
  k.box('box', 'metal', '#9aa3ab', -w / 2, -d / 2, 0, w / 2, d / 2, h);
  k.box('door', 'metal', '#b0b8bf', -w / 2 + 8, d / 2, 8, w / 2 - 8, d / 2 + 6, h - 8);
  k.box(
    'main-breaker',
    'rubber',
    '#222222',
    -w * 0.15,
    d / 2 + 6,
    h - 120,
    w * 0.15,
    d / 2 + 14,
    h - 70,
  );
  for (let i = 0; i < 8; i++) {
    k.box(
      'breaker',
      'rubber',
      '#2a2a2a',
      -w * 0.34,
      d / 2 + 6,
      60 + i * ((h - 260) / 8),
      -w * 0.08,
      d / 2 + 12,
      60 + i * ((h - 260) / 8) + 22,
    );
    k.box(
      'breaker',
      'rubber',
      '#2a2a2a',
      w * 0.08,
      d / 2 + 6,
      60 + i * ((h - 260) / 8),
      w * 0.34,
      d / 2 + 12,
      60 + i * ((h - 260) / 8) + 22,
    );
  }
  k.box('label', 'matte', '#f0f0f0', -w * 0.4, d / 2 + 6, h - 60, w * 0.4, d / 2 + 8, h - 40);
};

export const register: Model = (k, { w, d, h }, c, a) => {
  void c;
  k.box('frame', 'metal', '#e8e8e8', -w / 2, -d / 2, 0, w / 2, d / 2, h);
  const slats = a['style'] === 'return' ? 12 : 7;
  if (a['face'] === 'wall') {
    // on a wall the face looks along +y
    for (let i = 0; i < slats; i++)
      k.box(
        'slat',
        'metal',
        '#d0d0d0',
        -w / 2 + 12,
        d / 2,
        12 + (i * (h - 24)) / slats,
        w / 2 - 12,
        d / 2 + 4,
        12 + (i * (h - 24)) / slats + 7,
      );
    return;
  }
  // flat on a floor or ceiling: slats lie across the opening
  for (let i = 0; i < slats; i++)
    k.box(
      'slat',
      'metal',
      '#c8c8c8',
      -w / 2 + 8,
      -d / 2 + 8 + (i * (d - 16)) / slats,
      h,
      w / 2 - 8,
      -d / 2 + 8 + (i * (d - 16)) / slats + 7,
      h + 3,
    );
};

export const ceilingFan: Model = (k, { w, h }) => {
  k.disc('canopy', 'metal', '#c8c4bc', 0, 0, 60, h - 60, h, 16);
  k.disc('rod', 'metal', '#c8c4bc', 0, 0, 12, h - 200, h - 60, 10);
  k.disc('motor', 'satin', '#d8d4cc', 0, 0, 120, h - 330, h - 200, 20);
  k.disc('light', 'gloss', '#f2efe6', 0, 0, 80, h - 380, h - 330, 16);
  const bl = w * 0.42;
  const z = h - 290;
  k.box('blade', 'wood', '#a9835a', 100, -70, z, 100 + bl, 70, z + 12);
  k.box('blade', 'wood', '#a9835a', -100 - bl, -70, z, -100, 70, z + 12);
  k.box('blade', 'wood', '#a9835a', -70, 100, z, 70, 100 + bl, z + 12);
  k.box('blade', 'wood', '#a9835a', -70, -100 - bl, z, 70, -100, z + 12);
};

export const ceilingLight: Model = (k, { w, h }) => {
  k.disc('base', 'metal', '#d8d8d8', 0, 0, w / 2, h - 30, h, 24);
  k.disc('shade', 'gloss', '#f6f4ee', 0, 0, w / 2 - 20, 0, h - 30, 24);
  k.disc('rim', 'metal', '#d8d8d8', 0, 0, w / 2, 0, 12, 24);
};

export const vanityLight: Model = (k, { w, d, h }) => {
  k.box('back', 'chrome', '#d0d0d0', -w / 2, -d / 2, 0, w / 2, -d / 2 + 14, h);
  for (const x of [-w * 0.3, 0, w * 0.3]) {
    k.disc('socket', 'chrome', '#d0d0d0', x, -d / 2 + 50, 22, 10, 30, 10);
    k.disc('globe', 'gloss', '#f6f4ee', x, -d / 2 + 50, 38, 30, h - 10, 14);
  }
};

export const smokeAlarm: Model = (k, { w, h }) => {
  k.disc('base', 'matte', '#f0f0ec', 0, 0, w / 2, 0, h, 24);
  k.disc('grille', 'matte', '#d8d8d4', 0, 0, w * 0.32, 0, h * 0.2, 16);
  k.disc('led', 'matte', '#c23a2a', w * 0.38, 0, 5, h, h + 3, 6);
};

export const thermostat: Model = (k, { w, d, h }) => {
  k.disc('body', 'gloss', '#f2f2ee', 0, 0, w / 2, 0, d, 24);
  k.discY('face', 'screen', '#0d1114', 0, h / 2, w * 0.4, d, d + 3, 24);
};

/** A wall plate with the device in it: a receptacle's two outlets, a switch's toggle, a jack's opening. */
export const plate: Model = (k, { h, d }, c, a) => {
  const w = 70;
  const front = d / 2 + 4;
  void c;
  k.box('plate', 'satin', '#f2f2ee', -w / 2, -d / 2, 0, w / 2, front, h);
  const kind = a['kind'] ?? 'receptacle';
  if (kind === 'switch')
    k.box('toggle', 'matte', '#e8e8e4', -8, front, h * 0.38, 8, front + 14, h * 0.62);
  else if (kind === 'jack')
    k.box('jack', 'matte', '#2a2a2a', -14, front, h * 0.4, 14, front + 3, h * 0.6);
  else
    for (const z of [h * 0.28, h * 0.62]) {
      k.box('outlet', 'matte', '#e8e8e4', -14, front, z - 10, 14, front + 3, z + 18);
      k.box('slot', 'rubber', '#222222', -8, front + 3, z + 4, -5, front + 4, z + 12);
      k.box('slot', 'rubber', '#222222', 5, front + 3, z + 4, 8, front + 4, z + 12);
    }
};
