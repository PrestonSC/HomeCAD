import type { Model } from './appliances';
import { shade } from './kit';

const num = (a: Readonly<Record<string, string>>, key: string, dflt: number): number =>
  a[key] === undefined ? dflt : Number(a[key]);

/** A rolling tool chest: a top chest on a cabinet base, drawers with pulls, casters and a lid; `drawers` and a rolling `wheels` base. */
export const toolChest: Model = (k, { w, d, h }, c, a) => {
  const drawers = Math.max(3, num(a, 'drawers', 7));
  k.box('lid', 'gloss', shade(c.main, 0.85), -w / 2, -d / 2, h * 0.94, w / 2, d / 2, h);
  k.box('body', 'gloss', c.main, -w / 2, -d / 2, h * 0.12, w / 2, d / 2, h * 0.94);
  const dh = (h * 0.78) / drawers;
  for (let i = 0; i < drawers; i++) {
    const z = h * 0.14 + i * dh;
    k.box(
      'drawer',
      'gloss',
      shade(c.main, 1 + (i % 2) * 0.06),
      -w / 2 + 12,
      d / 2,
      z,
      w / 2 - 12,
      d / 2 + 3,
      z + dh - 6,
    );
    k.pull(0, d / 2 + 3, z + dh * 0.5, w * 0.5, '#d4d6d8');
  }
  k.box('handle', 'metal', '#2b2b2d', -w / 2 - 14, -d * 0.2, h * 0.6, -w / 2, d * 0.2, h * 0.64);
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      k.disc(
        'caster',
        'rubber',
        '#222222',
        sx * (w / 2 - 50),
        sy * (d / 2 - 50),
        40,
        0,
        h * 0.12,
        12,
      );
};

/** A ladder: step (A-frame with treads, `rungs`), extension (two rails, rungs, a second fly section) or a wall-hung attic ladder (`kind=attic`). */
export const ladder: Model = (k, { w, d, h }, c, a) => {
  const rungs = num(a, 'rungs', Math.round(h / 300));
  if (a['kind'] === 'extension') {
    for (const sx of [-1, 1])
      k.box(
        'rail',
        'metal',
        c.main,
        sx * (w / 2 - 20) - 20,
        -d / 2,
        0,
        sx * (w / 2 - 20) + 20,
        d / 2,
        h,
      );
    for (let i = 0; i < rungs; i++)
      k.box(
        'rung',
        'metal',
        '#b8b8b4',
        -w / 2 + 20,
        -10,
        150 + i * ((h - 300) / Math.max(1, rungs - 1)),
        w / 2 - 20,
        10,
        150 + i * ((h - 300) / Math.max(1, rungs - 1)) + 24,
      );
    return;
  }
  for (const sx of [-1, 1]) {
    k.bar(
      'front-rail',
      'metal',
      c.main,
      { x: sx * (w / 2 - 15), y: d / 2, z: 0 },
      { x: sx * (w / 2 - 15), y: -d * 0.05, z: h },
      40,
      18,
      { x: 1, y: 0, z: 0 },
    );
    k.bar(
      'back-rail',
      'metal',
      shade(c.main, 0.85),
      { x: sx * (w / 2 - 15), y: -d / 2, z: 0 },
      { x: sx * (w / 2 - 15), y: -d * 0.05, z: h },
      30,
      14,
      { x: 1, y: 0, z: 0 },
    );
  }
  for (let i = 1; i <= rungs; i++) {
    const t = i / (rungs + 1);
    k.box(
      'step',
      'metal',
      '#d8d8d4',
      -w / 2 + 25,
      d / 2 - (d / 2 + d * 0.05) * t - 70,
      h * t - 8,
      w / 2 - 25,
      d / 2 - (d / 2 + d * 0.05) * t + 10,
      h * t,
    );
  }
  k.box('top-cap', 'rubber', '#e0a020', -w / 2, -d * 0.12, h - 40, w / 2, d * 0.05, h);
};

/** A wall-mounted bike rack: a rail with hooks and a couple of bikes (wheels, frame, bars) hung from it. `bikes` hooks. */
export const bikeRack: Model = (k, { w, d, h }, c, a) => {
  const bikes = Math.max(1, num(a, 'bikes', 2));
  k.box('rail', 'metal', c.main, -w / 2, -d / 2, h * 0.85, w / 2, -d / 2 + 30, h);
  for (let i = 0; i < bikes; i++) {
    const x = -w / 2 + (w * (i + 0.5)) / bikes;
    k.box('hook', 'rubber', '#c23a2a', x - 12, -d / 2 + 30, h * 0.68, x + 12, d * 0.1, h * 0.85);
    for (const wy of [-0.35, 0.3])
      k.discY('wheel', 'rubber', '#222222', x, h * 0.36, h * 0.34, d * wy - 14, d * wy + 14, 24);
    k.bar(
      'frame',
      'metal',
      ['#2f6fd6', '#c23a2a', '#3a8a4a'][i % 3]!,
      { x, y: -d * 0.35, z: h * 0.4 },
      { x, y: d * 0.1, z: h * 0.66 },
      30,
      30,
    );
    k.bar(
      'bars',
      'metal',
      '#222222',
      { x: x - 150, y: d * 0.28, z: h * 0.6 },
      { x: x + 150, y: d * 0.28, z: h * 0.6 },
      18,
      18,
    );
  }
};

/** A garden shed: floor, walls with siding lines, door, window, gable roof, ramp and trim. `kind=lean` is a single-slope lean-to. */
export const shed: Model = (k, { w, d, h }, c, a) => {
  const lean = a['kind'] === 'lean';
  const wall = Math.min(h * 0.72, 2300);
  k.box('floor', 'wood', '#8a6b45', -w / 2, -d / 2, 100, w / 2, d / 2, 160);
  k.box('skids', 'wood', '#6b4a2a', -w / 2, -d / 2, 0, w / 2, d / 2, 100);
  k.box('walls', 'wood', c.main, -w / 2, -d / 2, 160, w / 2, d / 2, 160 + wall);
  const lines = Math.floor(wall / 160);
  for (let i = 1; i < lines; i++) {
    k.box(
      'lap',
      'wood',
      shade(c.main, 0.88),
      -w / 2 - 6,
      d / 2,
      160 + i * 160 - 5,
      w / 2 + 6,
      d / 2 + 6,
      160 + i * 160 + 5,
    );
    k.box(
      'lap',
      'wood',
      shade(c.main, 0.88),
      -w / 2 - 6,
      -d / 2 - 6,
      160 + i * 160 - 5,
      w / 2 + 6,
      -d / 2,
      160 + i * 160 + 5,
    );
  }
  // corner boards, door, window
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      k.box(
        'corner',
        'wood',
        '#f4f1ea',
        sx * (w / 2) - 45,
        sy * (d / 2) - 45,
        160,
        sx * (w / 2) + 45,
        sy * (d / 2) + 45,
        160 + wall,
      );
  const dw = Math.min(w * 0.5, 1500);
  k.box(
    'door-frame',
    'wood',
    '#f4f1ea',
    -dw / 2 - 30,
    d / 2,
    160,
    dw / 2 + 30,
    d / 2 + 30,
    160 + Math.min(wall - 150, 1850),
  );
  for (const sx of [-1, 1])
    k.box(
      'door',
      'wood',
      shade(c.main, 1.15),
      sx > 0 ? 4 : -dw / 2,
      d / 2 + 30,
      170,
      sx > 0 ? dw / 2 : -4,
      d / 2 + 50,
      160 + Math.min(wall - 190, 1800),
    );
  k.pull(0, d / 2 + 50, 1000, 120, '#2b2b2d', true);
  k.box(
    'window',
    'glass',
    '#c8d0d6',
    -w / 2 - 6,
    -d * 0.15,
    160 + wall * 0.5,
    -w / 2,
    d * 0.15,
    160 + wall * 0.8,
  );
  k.box('ramp', 'wood', '#8a6b45', -dw / 2, d / 2 + 50, 0, dw / 2, d / 2 + 450, 100);
  if (lean) {
    k.bar(
      'roof',
      'metal',
      '#555555',
      { x: -w / 2 - 80, y: d / 2 + 100, z: 160 + wall },
      { x: -w / 2 - 80, y: -d / 2 - 100, z: h },
      30,
      30,
    );
    k.box(
      'slope',
      'metal',
      '#555555',
      -w / 2 - 100,
      -d / 2 - 100,
      160 + wall,
      w / 2 + 100,
      d / 2 + 100,
      160 + wall + 40,
    );
    return;
  }
  const rise = h - (160 + wall);
  for (let i = 0; i < 4; i++) {
    const t0 = i / 4;
    k.box(
      'roof-front',
      'metal',
      '#555555',
      -w / 2 - 80,
      d / 2 + 80 - (d + 160) * (t0 / 2),
      160 + wall + rise * t0 - 0,
      w / 2 + 80,
      d / 2 + 80 - (d + 160) * ((t0 + 0.25) / 2),
      160 + wall + rise * (t0 + 0.25) + 30,
    );
    k.box(
      'roof-back',
      'metal',
      '#555555',
      -w / 2 - 80,
      -d / 2 - 80 + (d + 160) * (t0 / 2),
      160 + wall + rise * t0,
      w / 2 + 80,
      -d / 2 - 80 + (d + 160) * ((t0 + 0.25) / 2),
      160 + wall + rise * (t0 + 0.25) + 30,
    );
  }
  k.box('ridge', 'metal', '#444444', -w / 2 - 80, -40, h - 40, w / 2 + 80, 40, h);
};

/** A pergola or gazebo: four to eight posts, beams, rafters, a slatted or solid roof, and benches. `kind=gazebo` has a hip roof and a rail. */
export const pergola: Model = (k, { w, d, h }, c, a) => {
  const gazebo = a['kind'] === 'gazebo';
  const post = 140;
  const wood = c.main;
  const xs = [-w / 2, w / 2];
  const ys = [-d / 2, d / 2];
  for (const x of xs)
    for (const y of ys)
      k.box(
        'post',
        'wood',
        wood,
        x === xs[0] ? x : x - post,
        y === ys[0] ? y : y - post,
        0,
        x === xs[0] ? x + post : x,
        y === ys[0] ? y + post : y,
        h * 0.86,
      );
  if (w > 3600)
    for (const y of ys)
      k.box(
        'post',
        'wood',
        wood,
        -post / 2,
        y === ys[0] ? y : y - post,
        0,
        post / 2,
        y === ys[0] ? y + post : y,
        h * 0.86,
      );
  for (const y of ys)
    k.box(
      'beam',
      'wood',
      shade(wood, 0.92),
      -w / 2 - 150,
      y === ys[0] ? y - 40 : y - 90,
      h * 0.86,
      w / 2 + 150,
      y === ys[0] ? y + 90 : y + 40,
      h * 0.86 + 190,
    );
  if (gazebo) {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      k.box(
        'hip-rafter',
        'wood',
        shade(wood, 1.05),
        -w / 2 + (w * t) / 2,
        -d / 2 + (d * t) / 2,
        h * 0.86 + 190 + (h * 0.14 - 190) * t,
        w / 2 - (w * t) / 2,
        d / 2 - (d * t) / 2,
        h * 0.86 + 190 + (h * 0.14 - 190) * (t + 1 / n) + 20,
      );
    }
    for (const side of [-1, 1]) {
      k.box(
        'rail',
        'wood',
        wood,
        -w / 2,
        side * (d / 2) - (side > 0 ? 40 : -0),
        h * 0.4,
        w / 2,
        side * (d / 2) + (side > 0 ? 0 : 40),
        h * 0.44,
      );
      for (let i = 1; i < 12; i++)
        k.box(
          'baluster',
          'wood',
          wood,
          -w / 2 + (w * i) / 12 - 20,
          side * (d / 2) - (side > 0 ? 40 : 0),
          h * 0.08,
          -w / 2 + (w * i) / 12 + 20,
          side * (d / 2) + (side > 0 ? 0 : 40),
          h * 0.4,
        );
    }
    for (const side of [-1, 1])
      k.box(
        'bench',
        'wood',
        shade(wood, 1.1),
        -w / 2 + 160,
        side * (d / 2 - 160) - 180,
        h * 0.17,
        w / 2 - 160,
        side * (d / 2 - 160) + 180,
        h * 0.2,
      );
    return;
  }
  const n = Math.floor((w + 300) / 400);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 - 150 + (w + 300) * (i / (n - 1));
    k.box(
      'rafter',
      'wood',
      wood,
      x - 25,
      -d / 2 - 250,
      h * 0.86 + 190,
      x + 25,
      d / 2 + 250,
      h * 0.86 + 190 + 140,
    );
  }
  for (let i = 0; i < 12; i++) {
    const y = -d / 2 - 100 + ((d + 200) * i) / 11;
    k.box(
      'purlin',
      'wood',
      shade(wood, 1.08),
      -w / 2 - 150,
      y - 20,
      h * 0.86 + 330,
      w / 2 + 150,
      y + 20,
      h * 0.86 + 330 + 40,
    );
  }
};

/** A swing set / playset: A-frame legs, a top beam, two swings with chains, a slide and a small climbing wall; or a trampoline (`kind=trampoline`: ring frame, mat, springs, net). */
export const playset: Model = (k, { w, d, h }, c, a) => {
  if (a['kind'] === 'trampoline') {
    const r = Math.min(w, d) / 2;
    k.disc('mat', 'matte', '#222222', 0, 0, r * 0.9, h * 0.35, h * 0.38, 28);
    k.disc('pad', 'rubber', '#2f6fd6', 0, 0, r, h * 0.35, h * 0.4, 28);
    for (let i = 0; i < 6; i++) {
      const t = (i / 6) * Math.PI * 2;
      k.bar(
        'leg',
        'metal',
        '#555555',
        { x: Math.cos(t) * r * 0.9, y: Math.sin(t) * r * 0.9, z: 0 },
        { x: Math.cos(t) * r * 0.9, y: Math.sin(t) * r * 0.9, z: h * 0.35 },
        30,
        30,
      );
    }
    for (let i = 0; i < 8; i++) {
      const t = (i / 8) * Math.PI * 2;
      k.bar(
        'net-pole',
        'metal',
        '#555555',
        { x: Math.cos(t) * r * 0.95, y: Math.sin(t) * r * 0.95, z: h * 0.4 },
        { x: Math.cos(t) * r * 0.95, y: Math.sin(t) * r * 0.95, z: h },
        20,
        20,
      );
    }
    k.disc('net', 'fabric', '#444444', 0, 0, r * 0.97, h * 0.4, h, 28);
    return;
  }
  const beamZ = h * 0.92;
  for (const sx of [-1, 1]) {
    k.bar(
      'leg-a',
      'wood',
      c.main,
      { x: sx * (w / 2 - 90), y: -d * 0.3, z: 20 },
      { x: sx * (w / 2 - 90), y: 0, z: beamZ },
      90,
      90,
    );
    k.bar(
      'leg-b',
      'wood',
      c.main,
      { x: sx * (w / 2 - 90), y: d * 0.3, z: 20 },
      { x: sx * (w / 2 - 90), y: 0, z: beamZ },
      90,
      90,
    );
  }
  k.box('beam', 'wood', shade(c.main, 0.9), -w / 2, -45, beamZ - 90, w / 2, 45, beamZ + 90);
  for (const sx of [-0.2, 0.2]) {
    const x = w * sx;
    for (const dx of [-120, 120])
      k.disc('chain', 'metal', '#888888', x + dx, 0, 6, h * 0.25, beamZ - 90, 6);
    k.box('seat', 'rubber', '#c23a2a', x - 160, -90, h * 0.22, x + 160, 90, h * 0.25);
  }
  k.bar(
    'slide',
    'metal',
    '#2f6fd6',
    { x: w / 2 - 190, y: -d * 0.3, z: h * 0.55 },
    { x: w / 2 - 190, y: d * 0.45, z: h * 0.14 },
    300,
    40,
    { x: 1, y: 0, z: 0 },
  );
};

/** A hot tub: an acrylic shell on a cabinet, with a cover (or open, `open=1`), seats, jets, a control panel, steps and a light. */
export const hotTub: Model = (k, { w, d, h }, c, a) => {
  const open = a['open'] === '1';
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
  for (let i = 0; i < 12; i++)
    k.box(
      'slat',
      'wood',
      shade('#5a3e2a', 0.85),
      -w / 2 + 20 + (i * (w - 40)) / 12,
      d / 2 - 20,
      0,
      -w / 2 + 20 + (i * (w - 40)) / 12 + 6,
      d / 2 - 14,
      h * 0.86,
    );
  k.box('shell', 'gloss', c.main, -w / 2, -d / 2, h * 0.86, w / 2, d / 2, h);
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
  else {
    k.box(
      'water',
      'glass',
      '#6fb8d8',
      -w / 2 + 120,
      -d / 2 + 120,
      h * 0.9,
      w / 2 - 120,
      d / 2 - 120,
      h * 0.95,
    );
    for (const sx of [-1, 1])
      k.box(
        'seat',
        'gloss',
        shade(c.main, 0.92),
        sx * w * 0.3 - w * 0.12,
        -d / 2 + 120,
        h * 0.7,
        sx * w * 0.3 + w * 0.12,
        d / 2 - 120,
        h * 0.86,
      );
  }
  k.box(
    'panel',
    'screen',
    '#0d1114',
    w * 0.3,
    -d / 2 - 2,
    h * 0.5,
    w * 0.45,
    -d / 2 + 20,
    h * 0.65,
  );
  for (let i = 0; i < 3; i++)
    k.box(
      'step',
      'wood',
      '#a9835a',
      -w * 0.2 + i * 80,
      d / 2 + 20 + i * 60,
      0,
      w * 0.2 + i * 80,
      d / 2 + 80 + i * 60,
      200 - i * 60,
    );
};
