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

/**
 * An alcove bathtub, 60 x 30 in: a finished apron along the front, a flat rim all round, walls that slope in toward a flat floor, a sloped
 * backrest at the foot end, and at the head end (the left) the drain, the overflow plate and, on the back wall, the spout and the two
 * handles on their escutcheons. Front along +y, the back wall at -y.
 */
export const tub: Model = (k, { w, d, h }) => {
  const white = '#f4f4f2';
  const well = '#e9eef1';
  const chrome = '#d8d8d8';
  const x0 = -w / 2;
  const x1 = w / 2;
  const y0 = -d / 2;
  const y1 = d / 2;
  const rim = 60; // the flat ledge round the top
  const top = h;
  const floorZ = h * 0.2;
  // the apron: the finished front, over a small recessed toe
  k.box('toe', 'matte', shade(white, 0.86), x0 + 24, y1 - 40, 0, x1 - 24, y1 - 6, 70);
  k.box('apron', 'gloss', white, x0, y0, 70, x1, y1, top - 12);
  // the rim: a ledge all round, a little proud of the apron, with a soft edge
  const ledge = (role: string, a: number, b: number, c: number, e: number): void => {
    k.box(role, 'gloss', white, a, b, top - 12, c, e, top);
  };
  ledge('rim-back', x0, y0, x1, y0 + rim);
  ledge('rim-front', x0, y1 - rim, x1, y1);
  ledge('rim-left', x0, y0, x0 + rim, y1);
  ledge('rim-right', x1 - rim, y0, x1, y1);
  k.box('rim-lip', 'gloss', shade(white, 0.96), x0 + 6, y1 - 4, top - 16, x1 - 6, y1 + 6, top - 4);
  // the well: walls that slope in, in steps, down to the floor (the foot end slopes more, for a back rest)
  const steps = 5;
  const drop = top - 12 - floorZ;
  for (let n = 0; n < steps; n++) {
    const zTop = top - 12 - (n * drop) / steps;
    const zBot = top - 12 - ((n + 1) * drop) / steps;
    const slope = rim + 18 * (n + 1);
    const foot = rim + 18 * (n + 1) + 36 * (n + 1);
    k.box('well-back', 'gloss', well, x0 + rim, y0 + rim - 2, zBot, x1 - rim, y0 + slope, zTop);
    k.box('well-front', 'gloss', well, x0 + rim, y1 - slope, zBot, x1 - rim, y1 - rim + 2, zTop);
    k.box('well-head', 'gloss', well, x0 + rim - 2, y0 + rim, zBot, x0 + slope, y1 - rim, zTop);
    k.box('well-foot', 'gloss', well, x1 - foot, y0 + rim, zBot, x1 - rim + 2, y1 - rim, zTop);
  }
  k.box(
    'floor',
    'gloss',
    shade(well, 0.97),
    x0 + rim + 90,
    y0 + rim + 90,
    floorZ - 6,
    x1 - rim - 190,
    y1 - rim - 90,
    floorZ,
  );
  // the drain at the head end, and the overflow plate above it on the head wall
  k.disc('drain-ring', 'chrome', chrome, x0 + rim + 170, 0, 34, floorZ, floorZ + 4, 20);
  k.disc('drain-grid', 'chrome', '#9a9a9a', x0 + rim + 170, 0, 20, floorZ + 4, floorZ + 6, 16);
  k.tube(
    'overflow',
    'chrome',
    chrome,
    { x: x0 + rim + 78, y: 0, z: top * 0.66 },
    { x: x0 + rim + 86, y: 0, z: top * 0.66 },
    34,
    20,
  );
  k.tube(
    'overflow-screw',
    'chrome',
    '#b8b8b8',
    { x: x0 + rim + 86, y: 0, z: top * 0.66 },
    { x: x0 + rim + 89, y: 0, z: top * 0.66 },
    7,
    10,
  );
  // on the back wall above the head end: the spout, and the two handles on round escutcheons
  const sx = x0 + rim + 150;
  const spoutZ = top + 90;
  k.tube(
    'spout-arm',
    'chrome',
    chrome,
    { x: sx, y: y0, z: spoutZ },
    { x: sx, y: y0 + 150, z: spoutZ },
    14,
    14,
  );
  k.tube(
    'spout-tip',
    'chrome',
    chrome,
    { x: sx, y: y0 + 150, z: spoutZ },
    { x: sx, y: y0 + 150, z: spoutZ - 28 },
    12,
    14,
  );
  k.tube(
    'spout-collar',
    'chrome',
    chrome,
    { x: sx, y: y0, z: spoutZ },
    { x: sx, y: y0 + 8, z: spoutZ },
    30,
    18,
  );
  for (const dx of [-110, 110]) {
    const hx = sx + dx;
    const hz = top + 240;
    k.tube(
      'escutcheon',
      'chrome',
      chrome,
      { x: hx, y: y0, z: hz },
      { x: hx, y: y0 + 8, z: hz },
      48,
      20,
    );
    k.tube(
      'stem',
      'chrome',
      chrome,
      { x: hx, y: y0 + 8, z: hz },
      { x: hx, y: y0 + 40, z: hz },
      11,
      12,
    );
    k.bar(
      'lever',
      'chrome',
      chrome,
      { x: hx - 34, y: y0 + 40, z: hz },
      { x: hx + 34, y: y0 + 40, z: hz },
      14,
      12,
      { x: 0, y: 1, z: 0 },
    );
  }
  // a diverter knob between them, and the shower riser above
  k.tube(
    'diverter',
    'chrome',
    chrome,
    { x: sx, y: y0 + 8, z: top + 250 },
    { x: sx, y: y0 + 34, z: top + 250 },
    13,
    12,
  );
  k.tube(
    'riser',
    'chrome',
    chrome,
    { x: sx, y: y0 + 8, z: top + 330 },
    { x: sx, y: y0 + 8, z: top + 380 },
    12,
    12,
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

/**
 * A ceiling fan: canopy, downrod (none with `hugger=1`), motor housing, blade irons and `blades` blades (3 to 6, each tilted), and a light
 * kit (`light=0` for none; `light=2` for a pair of uplight shades). The palette's main colour is the blade colour.
 */
export const ceilingFan: Model = (k, { w, h }, c, a) => {
  const style = a['style'] ?? 'standard';
  const blades = Math.max(3, Math.min(6, Number(a['blades'] ?? 5)));
  const hugger = a['hugger'] === '1';
  const light = Number(a['light'] ?? 1);
  // `rod`: the downrod's length in mm (a 9 ft ceiling takes 6 to 12 in; a tall one 24 to 48 in)
  const rodLen = a['rod'] !== undefined ? Number(a['rod']) : 140;
  const body = '#d8d4cc';
  k.disc('canopy', 'metal', '#c8c4bc', 0, 0, 70, h - (hugger ? 40 : 60), h, 20);
  const drop = hugger ? 0 : rodLen;
  if (!hugger) {
    k.disc('rod', 'metal', '#c8c4bc', 0, 0, 12, h - 60 - drop, h - 60, 10);
    k.disc('ball', 'metal', '#c8c4bc', 0, 0, 30, h - 90, h - 60, 12);
  }
  const mz1 = h - (hugger ? 40 : 60) - drop;
  k.disc('motor-top', 'satin', body, 0, 0, 105, mz1 - 40, mz1, 24);
  k.disc('motor', 'satin', body, 0, 0, 125, mz1 - 120, mz1 - 40, 28);
  k.disc('motor-bottom', 'satin', shade(body, 0.9), 0, 0, 90, mz1 - 140, mz1 - 120, 20);
  const bz = mz1 - 100;
  const bl = w * 0.42;
  for (let i = 0; i < blades; i++) {
    const t = (i / blades) * Math.PI * 2;
    const ux = Math.cos(t);
    const uy = Math.sin(t);
    const r0 = 125;
    k.bar(
      'iron',
      'metal',
      '#555555',
      { x: ux * r0, y: uy * r0, z: bz + 8 },
      { x: ux * (r0 + 120), y: uy * (r0 + 120), z: bz + 8 },
      34,
      4,
      { x: 0, y: 0, z: 1 },
    );
    k.bar(
      'blade',
      'wood',
      i % 2 ? shade(c.main, 0.96) : c.main,
      { x: ux * (r0 + 100), y: uy * (r0 + 100), z: bz + 20 },
      { x: ux * (r0 + bl), y: uy * (r0 + bl), z: bz + 4 },
      style === 'paddle' ? Math.max(180, w * 0.14) : Math.max(110, w * 0.1),
      style === 'paddle' ? 8 : 12,
      { x: 0, y: 0, z: 1 },
    );
  }
  if (style === 'dual') {
    // two swivelling motor heads on a bar, each with its own pair of blades
    k.bar(
      'arm',
      'metal',
      '#555555',
      { x: -w * 0.2, y: 0, z: mz1 - 70 },
      { x: w * 0.2, y: 0, z: mz1 - 70 },
      40,
      24,
      { x: 0, y: 0, z: 1 },
    );
    for (const sx of [-1, 1]) {
      k.disc(`head/${sx}`, 'satin', body, sx * w * 0.2, 0, 70, mz1 - 130, mz1 - 70, 18);
      for (const sy of [-1, 1])
        k.bar(
          `wing/${sx}/${sy}`,
          'wood',
          c.main,
          { x: sx * w * 0.2, y: sy * 80, z: mz1 - 105 },
          { x: sx * w * 0.2 + sx * w * 0.18, y: sy * (w * 0.28), z: mz1 - 118 },
          120,
          12,
          { x: 0, y: 0, z: 1 },
        );
    }
  }
  if (style === 'cage' && light > 0) {
    // an open wire cage round the bulbs
    for (let i = 0; i < 8; i++) {
      const t = (i / 8) * Math.PI * 2;
      k.bar(
        `cage/${i}`,
        'metal',
        '#555555',
        { x: Math.cos(t) * 70, y: Math.sin(t) * 70, z: mz1 - 140 },
        { x: Math.cos(t) * 95, y: Math.sin(t) * 95, z: mz1 - 245 },
        6,
        6,
        { x: 0, y: 0, z: 1 },
      );
    }
    k.disc('cage-top', 'metal', '#555555', 0, 0, 70, mz1 - 142, mz1 - 138, 16);
    k.disc('cage-bottom', 'metal', '#555555', 0, 0, 95, mz1 - 248, mz1 - 244, 16);
    return;
  }
  if (light > 0) {
    k.disc('light-ring', 'metal', '#c8c4bc', 0, 0, 100, mz1 - 160, mz1 - 140, 24);
    k.disc('light', 'gloss', '#f2efe6', 0, 0, 90, mz1 - 240, mz1 - 160, 20);
    k.disc('light-cap', 'metal', '#c8c4bc', 0, 0, 30, mz1 - 255, mz1 - 240, 10);
    if (light > 1)
      for (const sx of [-1, 1])
        k.disc('uplight', 'gloss', '#f2efe6', sx * 150, 0, 45, mz1 - 10, mz1 + 60, 14);
  }
};

export const ceilingLight: Model = (k, { w, h }) => {
  k.disc('base', 'metal', '#d8d8d8', 0, 0, w / 2, h - 30, h, 24);
  k.disc('shade', 'gloss', '#f6f4ee', 0, 0, w / 2 - 20, 0, h - 30, 24);
  k.disc('rim', 'metal', '#d8d8d8', 0, 0, w / 2, 0, 12, 24);
};

/** A semi-flush light: a canopy on the ceiling, a short stem and a drum shade hung just below. */
export const semiFlushLight: Model = (k, { w, h }) => {
  k.disc('canopy', 'metal', '#d8d8d8', 0, 0, w * 0.14, h - 22, h, 20);
  k.disc('stem', 'metal', '#d8d8d8', 0, 0, 12, h * 0.62, h - 22, 10);
  k.disc('shade-top', 'metal', '#d8d8d8', 0, 0, w / 2 - 6, h * 0.62 - 4, h * 0.62, 28);
  k.disc('shade', 'gloss', '#f6f4ee', 0, 0, w / 2 - 12, h * 0.1, h * 0.62 - 4, 28);
  k.disc('shade-bottom', 'metal', '#d8d8d8', 0, 0, w / 2 - 8, 0, h * 0.1, 28);
};

/** A bath exhaust fan: a square grille flush with the ceiling, with louvre slots and a rim. */
export const exhaustFan: Model = (k, { w, d, h }) => {
  k.box('rim', 'matte', '#f0f0ec', -w / 2, -d / 2, 0, w / 2, d / 2, 4);
  k.box(
    'grille',
    'matte',
    '#f6f6f2',
    -w / 2 + 14,
    -d / 2 + 14,
    0,
    w / 2 - 14,
    d / 2 - 14,
    Math.min(h, 10),
  );
  const n = 9;
  for (let i = 0; i < n; i++) {
    const y = -d / 2 + 36 + (i * (d - 72)) / (n - 1);
    k.box('slot', 'rubber', '#2a2b2e', -w / 2 + 34, y - 4, 0, w / 2 - 34, y + 4, 1);
  }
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

// ── service and more lights ──

/** A wood utility pole with a crossarm, three insulators, a transformer can and the drop wires' standoffs; `style=service` is a plain post with a meter board. */
export const pole: Model = (k, { w, d, h }, c, a) => {
  const r = Math.min(w, d) / 2;
  if (a['style'] === 'service') {
    k.box('post', 'wood', c.main, -r, -r, 0, r, r, h);
    k.box('board', 'wood', shade(c.main, 1.1), -r - 130, r, 1300, r + 130, r + 24, 2300);
    k.box('weatherhead', 'metal', '#8a8f94', -40, -40, h, 40, 40, h + 160);
    return;
  }
  k.disc('pole', 'wood', c.main, 0, 0, r, 0, h, 14);
  k.disc('butt', 'wood', shade(c.main, 0.8), 0, 0, r * 1.15, 0, 1800, 14);
  k.box('crossarm', 'wood', shade(c.main, 0.85), -1200, -50, h - 700, 1200, 50, h - 580);
  for (const x of [-1000, 0, 1000]) {
    k.disc('insulator', 'gloss', '#8a8a86', x, 0, 38, h - 580, h - 420, 8);
    k.disc('insulator-top', 'gloss', '#8a8a86', x, 0, 22, h - 420, h - 330, 8);
  }
  k.disc('transformer', 'metal', '#6b7268', r + 280, 0, 260, h - 2700, h - 1700, 16);
  k.disc('transformer-cap', 'metal', '#5a6158', r + 280, 0, 150, h - 1700, h - 1560, 12);
  k.box('bracket', 'metal', '#555555', r, -30, h - 2500, r + 130, 30, h - 2450);
  k.box('ground', 'metal', '#b87333', -12, r, 400, 12, r + 12, h - 1000);
};

export const meter: Model = (k, { w, d, h }) => {
  const front = d / 2;
  k.box('socket', 'metal', '#8a8f94', -w / 2, -d / 2, 0, w / 2, front - 30, h);
  k.discY('collar', 'metal', '#a9adb2', 0, h * 0.5, w * 0.4, front - 30, front, 24);
  k.discY('glass', 'glass', '#c8d4dc', 0, h * 0.5, w * 0.32, front, front + 55, 24);
  k.discY('dial', 'matte', '#f0f0ec', 0, h * 0.5, w * 0.22, front + 20, front + 22, 20);
  k.box('lug', 'chrome', '#c0c0c0', -w * 0.3, -d / 2, h - 30, -w * 0.15, front - 30, h);
  k.box('lug', 'chrome', '#c0c0c0', w * 0.15, -d / 2, h - 30, w * 0.3, front - 30, h);
};

export const padMount: Model = (k, { w, d, h }) => {
  k.box('cabinet', 'metal', '#4a5a48', -w / 2, -d / 2, 80, w / 2, d / 2, h);
  k.box('pad', 'matte', '#9b9b9b', -w / 2 - 100, -d / 2 - 100, 0, w / 2 + 100, d / 2 + 100, 80);
  k.box('door', 'metal', '#56684f', -w / 2 + 60, d / 2, 120, w / 2 - 60, d / 2 + 8, h - 60);
  k.box('warning', 'matte', '#e8c02a', -80, d / 2 + 8, h - 240, 80, d / 2 + 10, h - 160);
};

export const recessed: Model = (k, { w, h }) => {
  k.disc('trim', 'satin', '#f4f4f0', 0, 0, w / 2, 0, 14, 20);
  k.disc('lens', 'gloss', '#fffbe8', 0, 0, w * 0.36, 0, 5, 20);
  k.disc('can', 'metal', '#8a8a88', 0, 0, w * 0.4, 14, h, 16);
};

export const pendant: Model = (k, { w, h }) => {
  k.disc('canopy', 'satin', '#d8d8d4', 0, 0, 45, h - 25, h, 14);
  k.disc('cord', 'rubber', '#222222', 0, 0, 5, h * 0.4, h - 25, 6);
  k.disc('shade-top', 'matte', '#e8e4da', 0, 0, w * 0.18, h * 0.4 - 10, h * 0.4 + 30, 16);
  k.disc('shade', 'matte', '#e8e4da', 0, 0, w / 2, 0, h * 0.4 - 10, 24);
  k.disc('bulb', 'gloss', '#fff4cc', 0, 0, w * 0.18, 0, 40, 12);
};

export const chandelier: Model = (k, { w, h }) => {
  k.disc('canopy', 'metal', '#b89a50', 0, 0, 55, h - 30, h, 14);
  k.disc('chain', 'metal', '#b89a50', 0, 0, 8, h * 0.55, h - 30, 6);
  k.disc('hub', 'metal', '#b89a50', 0, 0, 55, h * 0.45, h * 0.55, 14);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const ex = Math.cos(a) * w * 0.4;
    const ey = Math.sin(a) * w * 0.4;
    k.box(
      'arm',
      'metal',
      '#b89a50',
      Math.min(0, ex) - 8,
      Math.min(0, ey) - 8,
      h * 0.45,
      Math.max(0, ex) + 8,
      Math.max(0, ey) + 8,
      h * 0.45 + 16,
    );
    k.disc('cup', 'metal', '#b89a50', ex, ey, 24, h * 0.45 + 16, h * 0.45 + 70, 8);
    k.disc('candle', 'gloss', '#f4efe0', ex, ey, 14, h * 0.45 + 70, h * 0.45 + 180, 8);
    k.disc('flame', 'matte', '#ffe9a8', ex, ey, 10, h * 0.45 + 180, h * 0.45 + 230, 6);
  }
};

export const sconce: Model = (k, { w, d, h }) => {
  k.box('plate', 'metal', '#c8c4bc', -w * 0.25, -d / 2, 0, w * 0.25, -d / 2 + 14, h);
  k.box('arm', 'metal', '#c8c4bc', -12, -d / 2, h * 0.35, 12, d / 2 - 40, h * 0.35 + 24);
  k.disc('shade', 'gloss', '#f2efe6', 0, d / 2 - 50, w * 0.32, h * 0.3, h, 16);
};

export const flood: Model = (k, { w, d, h }) => {
  k.box('bar', 'rubber', '#2a2a2a', -w / 2, -d / 2, 0, w / 2, -d / 2 + 30, 40);
  for (const x of [-w * 0.3, w * 0.3]) {
    k.box('head', 'rubber', '#2a2a2a', x - 60, -d / 2 + 30, 20, x + 60, d / 2 - 10, h);
    k.box('lens', 'gloss', '#e8f0f4', x - 50, d / 2 - 10, 40, x + 50, d / 2 - 4, h - 20);
  }
};

export const track: Model = (k, { w, d, h }) => {
  k.box('track', 'satin', '#e8e8e8', -w / 2, -d / 2, h - 28, w / 2, d / 2, h);
  for (const x of [-w * 0.3, 0, w * 0.3]) {
    k.box('stem', 'metal', '#c8c8c8', x - 8, -8, h - 80, x + 8, 8, h - 28);
    k.disc('can', 'satin', '#e8e8e8', x, 0, 38, 0, h - 80, 12);
  }
};

export const strip: Model = (k, { w, d, h }) => {
  k.box('bar', 'satin', '#e8e8e8', -w / 2, -d / 2, 0, w / 2, d / 2, h);
  k.box('diffuser', 'gloss', '#fff9e0', -w / 2 + 12, -d / 2 + 6, -1, w / 2 - 12, d / 2 - 6, 1);
};

export const washerBox: Model = (k, { w, d, h }) => {
  k.box('box', 'satin', '#e8e8e4', -w / 2, -d / 2, 0, w / 2, d / 2, h);
  k.box('recess', 'matte', '#c8c8c4', -w / 2 + 20, d / 2, 20, w / 2 - 20, d / 2 + 2, h - 20);
  k.box('standpipe', 'matte', '#e8e4da', w * 0.1, d / 2, 40, w * 0.1 + 60, d / 2 + 60, h * 0.6);
  for (const [x, c] of [
    [-w * 0.3, '#3a6ea8'],
    [-w * 0.05, '#b84a3a'],
  ] as const) {
    k.box(
      'valve-body',
      'chrome',
      '#c8a951',
      x - 18,
      d / 2,
      h * 0.55,
      x + 18,
      d / 2 + 50,
      h * 0.55 + 36,
    );
    k.box(
      'valve-handle',
      'rubber',
      c,
      x - 10,
      d / 2 + 50,
      h * 0.55 + 6,
      x + 10,
      d / 2 + 70,
      h * 0.55 + 30,
    );
  }
};

export const gasMeter: Model = (k, { w, d, h }) => {
  k.box('regulator', 'metal', '#c8a951', -w * 0.3, -d * 0.3, h * 0.25, w * 0.05, d * 0.3, h * 0.75);
  k.disc(
    'diaphragm',
    'metal',
    '#8a8a88',
    -w * 0.12,
    0,
    Math.min(w, d) * 0.3,
    h * 0.75,
    h * 0.9,
    16,
  );
  k.disc('pipe-in', 'metal', '#2a2a2a', w * 0.25, 0, 18, 0, h * 0.55, 10);
  k.disc('pipe-out', 'metal', '#2a2a2a', -w * 0.3, 0, 18, h * 0.75, h, 10);
  k.box('shutoff', 'metal', '#c8a951', w * 0.2, -25, h * 0.5, w * 0.45, 25, h * 0.58);
  k.box(
    'shutoff-handle',
    'rubber',
    '#d4af37',
    w * 0.2,
    -60,
    h * 0.5 + 10,
    w * 0.5,
    60,
    h * 0.5 + 24,
  );
};

export const bathFan: Model = (k, { w, d, h }) => {
  k.box(
    'housing',
    'metal',
    '#c8c8c4',
    -w / 2 + 15,
    -d / 2 + 15,
    h * 0.2,
    w / 2 - 15,
    d / 2 - 15,
    h,
  );
  k.box('grille', 'gloss', '#f2f2ee', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.2);
  for (let i = 0; i < 6; i++)
    k.box(
      'slot',
      'rubber',
      '#cfcfca',
      -w / 2 + 40,
      -d / 2 + 40 + i * ((d - 80) / 6),
      -1,
      w / 2 - 40,
      -d / 2 + 40 + i * ((d - 80) / 6) + 10,
      2,
    );
  k.disc('duct', 'metal', '#9a9a98', w * 0.3, 0, 50, h, h + 60, 12);
};

export const disconnect: Model = (k, { w, d, h }) => {
  k.box('box', 'metal', '#9aa0a6', -w / 2, -d / 2, 0, w / 2, d / 2, h);
  k.box('lid', 'metal', '#b0b6bc', -w / 2 + 6, d / 2, 6, w / 2 - 6, d / 2 + 6, h - 6);
  k.box(
    'handle',
    'rubber',
    '#222222',
    -w * 0.15,
    d / 2 + 6,
    h * 0.4,
    w * 0.15,
    d / 2 + 40,
    h * 0.7,
  );
  k.box('conduit', 'metal', '#7a7f85', -14, -14, h, 14, 14, h + 120);
};

export const fireplace: Model = (k, { w, d, h }) => {
  k.box('surround', 'matte', '#3a3a3a', -w / 2, -d / 2, 0, w / 2, d / 2, h);
  k.box('face', 'metal', '#222222', -w / 2 + 40, d / 2, 40, w / 2 - 40, d / 2 + 8, h - 40);
  k.box('glass', 'glass', '#1a1410', -w / 2 + 110, d / 2 + 8, 90, w / 2 - 110, d / 2 + 12, h - 110);
  for (const x of [-w * 0.2, 0, w * 0.2])
    k.box('log', 'wood', '#4a3626', x - 120, -d * 0.15, 120, x + 120, d * 0.1, 200);
  for (const x of [-w * 0.18, 0.02 * w, w * 0.2])
    k.disc('flame', 'matte', '#f08a2a', x, 0, 38, 200, 330, 8);
  k.box('controls', 'rubber', '#161616', w * 0.3, d / 2 + 8, 10, w * 0.45, d / 2 + 14, 38);
};

// ── water service ──

export const waterMeter: Model = (k, { w, d, h }) => {
  const brass = '#c8a951';
  k.box('body', 'chrome', brass, -w * 0.3, -d * 0.3, h * 0.25, w * 0.3, d * 0.3, h * 0.55);
  k.discY('register', 'metal', '#9a9a98', 0, h * 0.62, Math.min(w, h) * 0.3, -d * 0.1, d * 0.4, 20);
  k.discY(
    'glass',
    'glass',
    '#c8d4dc',
    0,
    h * 0.62,
    Math.min(w, h) * 0.24,
    d * 0.4,
    d * 0.4 + 12,
    20,
  );
  k.discY(
    'dial',
    'matte',
    '#f0f0ec',
    0,
    h * 0.62,
    Math.min(w, h) * 0.18,
    d * 0.4 + 6,
    d * 0.4 + 8,
    16,
  );
  for (const sx of [-1, 1]) {
    k.box(
      'union',
      'chrome',
      brass,
      sx * w * 0.3 - (sx > 0 ? 0 : 60),
      -d * 0.2,
      h * 0.3,
      sx * w * 0.3 + (sx > 0 ? 60 : 0),
      d * 0.2,
      h * 0.5,
    );
    k.box(
      'pipe',
      'chrome',
      '#b87333',
      sx * w * 0.5 - 20,
      -20,
      h * 0.35,
      sx * w * 0.5 + 20,
      20,
      h * 0.45,
    );
    k.box(
      'shutoff',
      'chrome',
      brass,
      sx * w * 0.42 - 25,
      -25,
      h * 0.35,
      sx * w * 0.42 + 25,
      25,
      h * 0.5,
    );
    k.box(
      'handle',
      'rubber',
      '#2f6fd6',
      sx * w * 0.42 - 45,
      -8,
      h * 0.5,
      sx * w * 0.42 + 45,
      8,
      h * 0.54,
    );
  }
};

export const pressureReducer: Model = (k, { w, d, h }) => {
  const brass = '#c8a951';
  k.box('body', 'chrome', brass, -w * 0.5, -d * 0.2, h * 0.15, w * 0.5, d * 0.2, h * 0.4);
  k.disc('bell', 'chrome', brass, 0, 0, Math.min(w, d) * 0.4, h * 0.4, h * 0.85, 16);
  k.disc('cap', 'metal', '#8a8a88', 0, 0, Math.min(w, d) * 0.18, h * 0.85, h, 10);
  k.disc('gauge', 'matte', '#f0f0ec', w * 0.35, 0, 22, h * 0.4, h * 0.55, 10);
};

/** A whole-house filter: a housing with a clear or blue sump, a cap with a pressure-relief button, and the wrench. `stages=2` for sediment and carbon. */
export const waterFilter: Model = (k, { w, d, h }, c, a) => {
  const n = Number(a['stages'] ?? 1);
  const cw = w / n;
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + cw * (i + 0.5);
    const r = Math.min(cw, d) * 0.42;
    k.disc('sump', 'gloss', i === 0 ? '#3a78c8' : '#2a2a2e', cx, 0, r, 0, h * 0.68, 18);
    k.disc('cap', 'gloss', '#e8e8e8', cx, 0, r * 1.05, h * 0.68, h * 0.8, 18);
    k.disc('head', 'chrome', '#c8a951', cx, 0, r * 0.7, h * 0.8, h * 0.92, 12);
    k.disc('relief', 'matte', '#c23a2a', cx, 0, 14, h * 0.92, h, 8);
    k.box('bracket', 'metal', '#8a8a88', cx - r * 0.3, -d / 2, h * 0.5, cx + r * 0.3, -r, h * 0.56);
  }
  k.box('pipes', 'chrome', '#b87333', -w / 2 - 40, -20, h * 0.86, w / 2 + 40, 20, h * 0.9);
  void c;
};

/** A PEX manifold: a header with a port and a shut-off valve for each fixture, blue for cold and red for hot, on a board. */
export const manifold: Model = (k, { w, d, h }, c, a) => {
  const ports = Number(a['ports'] ?? 8);
  const hot = a['hot'] === '1';
  const col = hot ? '#c23a2a' : '#2f6fd6';
  k.box('board', 'wood', '#a9835a', -w / 2, -d / 2, 0, w / 2, -d / 2 + 18, h);
  k.box(
    'header',
    'chrome',
    '#c8a951',
    -w / 2 + 40,
    -d / 2 + 18,
    h * 0.62,
    w / 2 - 40,
    -d / 2 + 18 + 40,
    h * 0.62 + 40,
  );
  k.box(
    'in',
    'chrome',
    '#b87333',
    -w / 2,
    -d / 2 + 18,
    h * 0.62 + 6,
    -w / 2 + 40,
    -d / 2 + 18 + 34,
    h * 0.62 + 34,
  );
  const span = w - 160;
  for (let i = 0; i < ports; i++) {
    const x = -span / 2 + (span * i) / Math.max(1, ports - 1);
    k.box(
      'stub',
      'chrome',
      '#c8a951',
      x - 14,
      -d / 2 + 18,
      h * 0.3,
      x + 14,
      -d / 2 + 18 + 30,
      h * 0.62,
    );
    k.box(
      'valve',
      'chrome',
      '#c8a951',
      x - 20,
      -d / 2 + 18,
      h * 0.3,
      x + 20,
      -d / 2 + 18 + 40,
      h * 0.42,
    );
    k.box(
      'handle',
      'rubber',
      col,
      x - 12,
      -d / 2 + 18 + 40,
      h * 0.34,
      x + 12,
      -d / 2 + 18 + 58,
      h * 0.4,
    );
  }
  k.box(
    'label',
    'matte',
    col,
    w / 2 - 100,
    -d / 2 + 18,
    h * 0.82,
    w / 2 - 10,
    -d / 2 + 22,
    h * 0.92,
  );
  void c;
};
