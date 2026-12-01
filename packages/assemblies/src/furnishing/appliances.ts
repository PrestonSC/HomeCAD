import { IN, shade, type Kit, type Palette } from './kit';

export interface Size {
  readonly w: number;
  readonly d: number;
  readonly h: number;
}
export type Args = Readonly<Record<string, string>>;
export type Model = (k: Kit, s: Size, c: Palette, a: Args) => void;

const body = (c: Palette) => (c.metal ? 'metal' : 'gloss');

/** The refrigerator: a cabinet, door(s) with handles, a kick plate. `french` (two doors over a drawer), `top` (freezer on top), `single`. */
export const fridge: Model = (k, { w, d, h }, c, a) => {
  const x0 = -w / 2;
  const x1 = w / 2;
  const front = d / 2;
  const door = 44;
  const kick = 90;
  const kind = a['style'] ?? 'french';
  // the cabinet, a little set back, with the doors in front
  k.box('carcass', body(c), c.main, x0, -d / 2, kick, x1, front - door, h);
  k.box('kick', 'rubber', c.dark, x0 + 20, -d / 2 + 30, 0, x1 - 20, front - 30, kick);
  const gap = 5;
  if (kind === 'top') {
    const split = h - h * 0.3;
    k.box('door-lower', body(c), c.main, x0, front - door, kick, x1, front, split - gap / 2);
    k.box('door-upper', body(c), c.main, x0, front - door, split + gap / 2, x1, front, h);
    k.pull(x1 - 55, front, split - 330, 220, c.light, true);
    k.pull(x1 - 55, front, split + 40, 180, c.light, true);
  } else if (kind === 'single') {
    k.box('door', body(c), c.main, x0, front - door, kick, x1, front, h);
    k.pull(x1 - 55, front, h * 0.45, 600, c.light, true);
  } else {
    const drawerTop = kick + (h - kick) * 0.3;
    const mid = 0;
    k.box('drawer', body(c), c.main, x0, front - door, kick, x1, front, drawerTop - gap / 2);
    k.pull(0, front, drawerTop - 70, Math.min(w * 0.7, 500), c.light);
    k.box(
      'door-l',
      body(c),
      c.main,
      x0,
      front - door,
      drawerTop + gap / 2,
      mid - gap / 2,
      front,
      h,
    );
    k.box(
      'door-r',
      body(c),
      c.main,
      mid + gap / 2,
      front - door,
      drawerTop + gap / 2,
      x1,
      front,
      h,
    );
    k.pull(-40, front, drawerTop + 220, 520, c.light, true);
    k.pull(40, front, drawerTop + 220, 520, c.light, true);
    // the ice and water dispenser on the left door
    k.box(
      'dispenser',
      'screen',
      '#15191d',
      x0 + w * 0.12,
      front,
      h * 0.58,
      x0 + w * 0.38,
      front + 6,
      h * 0.78,
    );
  }
  // hinges and the top trim
  k.box('trim', 'rubber', c.dark, x0, front - door, h - 4, x1, front, h);
};

/** A chest freezer: a deep tub with a lid and a handle. */
export const chestFreezer: Model = (k, { w, d, h }, c) => {
  k.box('tub', 'gloss', c.main, -w / 2, -d / 2, 40, w / 2, d / 2, h - 60);
  k.box('base', 'rubber', c.dark, -w / 2 + 25, -d / 2 + 25, 0, w / 2 - 25, d / 2 - 25, 40);
  k.box(
    'lid',
    'gloss',
    shade(c.main, 1.04),
    -w / 2 - 6,
    -d / 2 - 6,
    h - 60,
    w / 2 + 6,
    d / 2 + 6,
    h,
  );
  k.box('handle', 'rubber', c.dark, -w * 0.3, d / 2 - 10, h - 40, w * 0.3, d / 2 + 18, h - 15);
  k.box('lock', 'chrome', '#b0b0b0', w * 0.38, d / 2, h - 80, w * 0.38 + 30, d / 2 + 8, h - 50);
};

export const dishwasher: Model = (k, { w, d, h }, c) => {
  const front = d / 2;
  k.box('tub', body(c), c.main, -w / 2, -d / 2, 90, w / 2, front - 30, h);
  k.box('kick', 'rubber', c.dark, -w / 2 + 15, -d / 2 + 20, 0, w / 2 - 15, front - 25, 90);
  k.box('door', body(c), c.main, -w / 2 + 6, front - 30, 90, w / 2 - 6, front, h - 6);
  // the control strip along the top of the door, and the handle under it
  k.box(
    'controls',
    'screen',
    '#161a1e',
    -w / 2 + 40,
    front,
    h - 110,
    w / 2 - 40,
    front + 5,
    h - 40,
  );
  for (let i = 0; i < 5; i++)
    k.box(
      'button',
      'chrome',
      '#9aa0a6',
      -w * 0.3 + i * w * 0.15,
      front + 5,
      h - 85,
      -w * 0.3 + i * w * 0.15 + 28,
      front + 8,
      h - 65,
    );
  k.pull(0, front, h - 170, w * 0.8, c.light);
};

/** A freestanding range: oven below, four burners on top, knobs across the front, a back guard. */
export const range: Model = (k, { w, d, h }, c, a) => {
  const front = d / 2;
  const gas = a['fuel'] !== 'electric';
  k.box('body', body(c), c.main, -w / 2, -d / 2, 0, w / 2, front - 30, h - 60);
  k.box('kick', 'rubber', c.dark, -w / 2 + 20, front - 60, 0, w / 2 - 20, front - 28, 90);
  // the oven door with its window and handle, and a drawer under it
  k.box('drawer', body(c), c.main, -w / 2 + 8, front - 30, 8, w / 2 - 8, front, 120);
  k.pull(0, front, 70, w * 0.55, c.light);
  k.box('door', body(c), c.main, -w / 2 + 8, front - 40, 130, w / 2 - 8, front, h - 160);
  k.box('window', 'glass', '#0d1114', -w / 2 + 70, front, 220, w / 2 - 70, front + 4, h - 260);
  k.pull(0, front, h - 200, w * 0.78, c.light);
  // the control panel across the top of the front
  k.box('panel', 'satin', c.dark, -w / 2, front - 30, h - 160, w / 2, front, h - 60);
  for (let i = 0; i < 5; i++) k.knob(-w * 0.36 + i * w * 0.18, front, h - 110, 17, '#222222');
  // the cooktop
  k.box('top', 'glass', gas ? '#2b2b2b' : '#101214', -w / 2, -d / 2, h - 60, w / 2, front, h);
  const bx = w * 0.23;
  const by = d * 0.2;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      if (gas) {
        k.box(
          'grate',
          'matte',
          '#1a1a1a',
          sx * bx - 105,
          sy * by - 105,
          h,
          sx * bx + 105,
          sy * by + 105,
          h + 14,
        );
        k.disc('burner', 'matte', '#555555', sx * bx, sy * by, 40, h, h + 22);
      } else {
        k.disc('coil', 'matte', '#3a3a3a', sx * bx, sy * by, 85, h, h + 6);
        k.disc('coil-hole', 'matte', '#101214', sx * bx, sy * by, 40, h + 6, h + 8);
      }
    }
  // the back guard with its clock
  k.box('guard', body(c), c.main, -w / 2, -d / 2, h, w / 2, -d / 2 + 30, h + 110);
  k.box(
    'clock',
    'screen',
    '#0d1114',
    -w * 0.15,
    -d / 2 + 30,
    h + 30,
    w * 0.15,
    -d / 2 + 34,
    h + 80,
  );
};

export const cooktop: Model = (k, { w, d, h }, c) => {
  k.box('top', 'glass', '#101214', -w / 2, -d / 2, 0, w / 2, d / 2, h);
  const bx = w * 0.22;
  const by = d * 0.2;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      k.disc('ring', 'matte', '#555555', sx * bx, sy * by, 75, h, h + 2);
      k.disc('ring-in', 'glass', '#101214', sx * bx, sy * by, 62, h + 2, h + 3);
    }
  for (let i = 0; i < 4; i++)
    k.box(
      'touch',
      'chrome',
      '#9aa0a6',
      -w * 0.3 + i * w * 0.2,
      d / 2 - 45,
      h,
      -w * 0.3 + i * w * 0.2 + 25,
      d / 2 - 35,
      h + 1.5,
    );
  void c;
};

export const wallOven: Model = (k, { w, d, h }, c) => {
  const front = d / 2;
  k.box('body', body(c), c.main, -w / 2, -d / 2, 0, w / 2, front - 30, h);
  k.box('panel', 'satin', c.dark, -w / 2 + 6, front - 30, h - 150, w / 2 - 6, front, h - 6);
  k.box('screen', 'screen', '#0d1114', -w * 0.3, front, h - 120, w * 0.3, front + 3, h - 50);
  k.box('door', body(c), c.main, -w / 2 + 6, front - 30, 6, w / 2 - 6, front, h - 160);
  k.box('window', 'glass', '#0d1114', -w / 2 + 60, front, 70, w / 2 - 60, front + 4, h - 240);
  k.pull(0, front, h - 200, w * 0.75, c.light);
};

export const microwave: Model = (k, { w, d, h }, c, a) => {
  const front = d / 2;
  k.box('body', body(c), c.main, -w / 2, -d / 2, 0, w / 2, front - 20, h);
  const split = w * 0.18;
  k.box('door', body(c), c.main, -w / 2 + 6, front - 20, 6, w / 2 - split, front, h - 6);
  k.box(
    'window',
    'glass',
    '#0d1114',
    -w / 2 + 40,
    front,
    30,
    w / 2 - split - 30,
    front + 3,
    h - 30,
  );
  k.box('panel', 'satin', c.dark, w / 2 - split, front - 20, 6, w / 2 - 6, front, h - 6);
  k.box(
    'display',
    'screen',
    '#161a1e',
    w / 2 - split + 12,
    front,
    h - 80,
    w / 2 - 18,
    front + 3,
    h - 30,
  );
  for (let i = 0; i < 4; i++)
    k.box(
      'key',
      'chrome',
      '#9aa0a6',
      w / 2 - split + 14,
      front,
      25 + i * 28,
      w / 2 - 20,
      front + 3,
      45 + i * 28,
    );
  k.pull(w / 2 - split - 25, front, h * 0.2, h * 0.6, c.light, true);
  if (a['style'] === 'otr')
    // the vent grille underneath and the light
    k.box('vent', 'rubber', c.dark, -w / 2 + 40, -d / 2 + 40, -0.1, w / 2 - 40, front - 60, 4);
};

/** A front-loading washer or dryer: a drum door with a ring, a control panel, knobs. */
export const laundry: Model = (k, { w, d, h }, c, a) => {
  const front = d / 2;
  const unit = (z0: number, hh: number, role: string): void => {
    k.box(`${role}-body`, 'gloss', c.main, -w / 2, -d / 2, z0, w / 2, front, z0 + hh);
    const panelH = hh * 0.16;
    k.box(
      `${role}-panel`,
      'satin',
      shade(c.main, 0.92),
      -w / 2 + 6,
      front,
      z0 + hh - panelH,
      w / 2 - 6,
      front + 6,
      z0 + hh - 6,
    );
    k.knob(-w * 0.28, front + 6, z0 + hh - panelH / 2 - 3, 24, '#d8d8d8');
    k.box(
      `${role}-display`,
      'screen',
      '#161a1e',
      -w * 0.05,
      front + 6,
      z0 + hh - panelH + 8,
      w * 0.3,
      front + 9,
      z0 + hh - 18,
    );
    const cz = z0 + (hh - panelH) / 2 + 6;
    const r = Math.min(w, hh - panelH) * 0.4;
    // the round door: a chrome ring, the glass, and the dark drum behind it
    k.discY(`${role}-door-ring`, 'chrome', '#d0d0d0', 0, cz, r, front, front + 22);
    k.discY(`${role}-door-glass`, 'glass', '#1a2026', 0, cz, r * 0.8, front + 22, front + 30);
    k.discY(`${role}-door-drum`, 'screen', '#0a0d10', 0, cz, r * 0.5, front + 30, front + 32);
    k.box(
      `${role}-foot`,
      'rubber',
      '#222222',
      -w / 2 + 20,
      front - 40,
      z0,
      w / 2 - 20,
      front - 10,
      z0 + 4,
    );
  };
  if (a['stack'] === '1') {
    unit(0, h / 2, 'lower');
    unit(h / 2, h / 2, 'upper');
  } else unit(0, h, 'one');
};

export const tv: Model = (k, { w, d, h }, c, a) => {
  void c;
  const standH = h * 0.1;
  const depth = Math.min(d, 55);
  if (a['mount'] === 'wall') {
    k.box('panel', 'gloss', '#141414', -w / 2, -d / 2, 0, w / 2, -d / 2 + depth, h);
  } else {
    k.box('foot', 'metal', '#2a2a2a', -w * 0.3, -d / 2, 0, w * 0.3, d / 2, 12);
    k.box('neck', 'metal', '#2a2a2a', -w * 0.04, -d * 0.1, 12, w * 0.04, d * 0.1, standH + 10);
    k.box('panel', 'gloss', '#141414', -w / 2, -depth / 2, standH, w / 2, depth / 2, h);
  }
  const front = a['mount'] === 'wall' ? -d / 2 + depth : depth / 2;
  const z0 = a['mount'] === 'wall' ? 0 : standH;
  k.box('screen', 'screen', '#06080b', -w / 2 + 12, front, z0 + 12, w / 2 - 12, front + 2, h - 12);
  k.box(
    'glint',
    'screen',
    '#10151b',
    -w / 2 + 12,
    front + 2,
    z0 + 12,
    -w * 0.05,
    front + 2.5,
    h - 12,
  );
};

export const soundbar: Model = (k, { w, d, h }) => {
  k.box('bar', 'rubber', '#1c1c1c', -w / 2, -d / 2, 0, w / 2, d / 2, h);
  k.box('grille', 'screen', '#0c0c0c', -w / 2 + 8, d / 2, 6, w / 2 - 8, d / 2 + 2, h - 6);
};

export const monitor: Model = (k, { w, d, h }) => {
  k.box('base', 'metal', '#2a2a2a', -w * 0.2, -d / 2, 0, w * 0.2, d / 2, 12);
  k.box('neck', 'metal', '#2a2a2a', -w * 0.03, -d * 0.1, 12, w * 0.03, d * 0.1, h * 0.4);
  k.box('panel', 'gloss', '#141414', -w / 2, -d * 0.1, h * 0.28, w / 2, d * 0.1, h);
  k.box(
    'screen',
    'screen',
    '#06080b',
    -w / 2 + 10,
    d * 0.1,
    h * 0.28 + 10,
    w / 2 - 10,
    d * 0.1 + 2,
    h - 10,
  );
};

export const tower: Model = (k, { w, d, h }, c) => {
  k.box('case', 'satin', shade(c.main, 0.7), -w / 2, -d / 2, 15, w / 2, d / 2, h);
  k.box('front', 'matte', '#111111', -w / 2 + 4, d / 2, 40, w / 2 - 4, d / 2 + 4, h - 20);
  for (let i = 0; i < 3; i++)
    k.box(
      'bay',
      'rubber',
      '#222222',
      -w * 0.3,
      d / 2 + 4,
      h - 80 - i * 40,
      w * 0.3,
      d / 2 + 6,
      h - 60 - i * 40,
    );
  k.disc('power', 'chrome', '#c0c0c0', 0, d / 2 + 4, 12, 40, 41);
  k.box('foot-l', 'rubber', '#111111', -w / 2 + 10, -d / 2 + 10, 0, -w / 2 + 40, d / 2 - 10, 15);
  k.box('foot-r', 'rubber', '#111111', w / 2 - 40, -d / 2 + 10, 0, w / 2 - 10, d / 2 - 10, 15);
};

export const rangeHood: Model = (k, { w, d, h }, c) => {
  k.box('canopy', body(c), c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.35);
  k.box('chimney', body(c), c.main, -w * 0.2, -d / 2, h * 0.35, w * 0.2, -d / 2 + d * 0.6, h);
  k.box('filter', 'rubber', c.dark, -w / 2 + 40, -d / 2 + 40, -0.1, w / 2 - 40, d / 2 - 40, 4);
  k.box('lip', 'metal', c.light, -w / 2, d / 2 - 25, 0, w / 2, d / 2, h * 0.35 * 0.6);
};

export const softener: Model = (k, { w, d, h }) => {
  k.disc('resin', 'gloss', '#2f5d8c', -w * 0.25, 0, Math.min(w, d) * 0.22, 0, h);
  k.disc('resin-cap', 'matte', '#1a3b5c', -w * 0.25, 0, Math.min(w, d) * 0.12, h, h + 20);
  k.box('brine', 'gloss', '#d8d8d8', w * 0.02, -d * 0.35, 0, w * 0.5, d * 0.35, h * 0.62);
  k.box(
    'brine-lid',
    'matte',
    '#999999',
    w * 0.02 + 20,
    -d * 0.35 + 20,
    h * 0.62,
    w * 0.5 - 20,
    d * 0.35 - 20,
    h * 0.62 + 24,
  );
};

export const heater: Model = (k, { w, d, h }, c) => {
  void c;
  k.box('body', 'gloss', '#d8d8d8', -w / 2, -d / 2, 30, w / 2, d / 2, h);
  for (let i = 0; i < 6; i++)
    k.box(
      'slat',
      'rubber',
      '#555555',
      -w / 2 + 25,
      d / 2,
      h * 0.3 + i * (h * 0.09),
      w / 2 - 25,
      d / 2 + 4,
      h * 0.3 + i * (h * 0.09) + 12,
    );
  k.box('foot', 'rubber', '#333333', -w / 2 + 20, -d / 2 + 20, 0, w / 2 - 20, d / 2 - 20, 30);
};

export const purifier: Model = (k, { w, d, h }, c) => {
  void c;
  const r = Math.min(w, d) / 2;
  k.disc('body', 'gloss', '#e8e8e8', 0, 0, r, 0, h * 0.92);
  k.disc('grille', 'rubber', '#999999', 0, 0, r * 0.8, h * 0.92, h);
  k.box('panel', 'screen', '#161a1e', -r * 0.3, r * 0.9, h * 0.6, r * 0.3, r * 1.0, h * 0.72);
};

export const pedestalFan: Model = (k, { w, d, h }) => {
  k.disc('base', 'rubber', '#2a2a2a', 0, 0, Math.min(w, d) * 0.3, 0, 40);
  const cz = h - w / 2 - 10;
  k.disc('pole', 'metal', '#9a9a9a', 0, 0, 18, h * 0.5, cz);
  k.discY('guard-back', 'metal', '#c0c0c0', 0, cz, w / 2, -d * 0.1, -d * 0.1 + 6, 24);
  k.discY('hub', 'rubber', '#e8e8e8', 0, cz, w * 0.1, -d * 0.1 + 6, d * 0.1);
  k.discY('guard', 'metal', '#c0c0c0', 0, cz, w / 2, d * 0.1, d * 0.1 + 6, 24);
};

/** Handy: the metal/gloss class for plain boxes with a single door (an upright freezer is a single-door fridge). */
export { IN };
