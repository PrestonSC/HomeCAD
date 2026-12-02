import type { Model } from './appliances';
import { shade } from './kit';

type V = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): V => ({ x, y, z });
const STEEL = '#b9bcc0';
const DARK = '#26272a';

/**
 * A circuit breaker (x one module wide, y deep, z tall): a case, a toggle handle (a tied pair for a double pole), a face with the amp
 * rating strip, the clip that holds it to the bus and the wire lug; `type` std, afci (a TEST button and a coloured band) or gfci (a TEST
 * button and a coiled pigtail).
 */
/** What tells one maker's breaker from another at a glance: the colour of the case and of the stripe by the handle (approximate). */
const BRANDS: Readonly<Record<string, { body: string; stripe: string; handle: string }>> = {
  'sqd-qo': { body: '#33353a', stripe: '#d9d9d6', handle: '#1d1e20' },
  'sqd-hom': { body: '#8d9196', stripe: '#c0392b', handle: '#2a2b2e' },
  siemens: { body: '#232528', stripe: '#2e9d4a', handle: '#e4e4e0' },
  'eaton-br': { body: '#2a2a2a', stripe: '#c9a24a', handle: '#2a2a2a' },
  ge: { body: '#2b2e33', stripe: '#2f6fd6', handle: '#2b2e33' },
};

export const breaker: Model = (k, { w, d, h }, c, a) => {
  const pole = Number(a['pole'] ?? 1);
  const type = a['type'] ?? 'std';
  const brand = BRANDS[a['brand'] ?? ''];
  const body = brand?.body ?? '#2a2b2e';
  k.box('case', 'gloss', body, -w / 2, -d / 2, 0, w / 2, d / 2, h);
  // the clip at the back and the lug at the front
  k.box('clip', 'metal', STEEL, -w * 0.3, -d / 2 - 3, h * 0.2, w * 0.3, -d / 2, h * 0.6);
  k.tube('lug', 'metal', '#c8a24a', v(0, d / 2 - 8, h - 6), v(0, d / 2 - 8, h + 0.1), w * 0.28, 8);
  // the handle
  const hw = pole === 2 ? w * 0.9 : w * 0.55;
  k.box(
    'handle',
    'gloss',
    brand?.handle ?? '#3a3d41',
    -hw / 2,
    d / 2 - 22,
    h * 0.55,
    hw / 2,
    d / 2 - 6,
    h * 0.55 + 14,
  );
  k.box(
    'toggle',
    'gloss',
    '#4a4d52',
    -hw / 2,
    d / 2 - 14,
    h * 0.55 + 14,
    hw / 2,
    d / 2 - 6,
    h * 0.55 + 22,
  );
  k.box(
    'rating',
    'matte',
    '#e8e8e4',
    -w * 0.36,
    d / 2 - 0.2,
    h * 0.2,
    w * 0.36,
    d / 2 + 0.5,
    h * 0.4,
  );
  if (brand)
    k.box(
      'maker',
      'gloss',
      brand.stripe,
      -w / 2,
      d / 2 - 0.2,
      h * 0.08,
      w / 2,
      d / 2 + 0.5,
      h * 0.16,
    );
  if (type === 'afci' || type === 'gfci') {
    k.box(
      'band',
      'gloss',
      type === 'afci' ? '#d9a21a' : '#2f6fd6',
      -w / 2,
      d / 2 - 0.2,
      h * 0.82,
      w / 2,
      d / 2 + 0.6,
      h * 0.92,
    );
    k.tube(
      'test',
      'gloss',
      '#e8e8e4',
      v(0, d / 2 - 0.2, h * 0.72),
      v(0, d / 2 + 2.4, h * 0.72),
      2.4,
      8,
    );
  }
  if (type === 'gfci') {
    // the neutral pigtail: a coil of white wire
    for (let i = 0; i < 4; i++)
      k.tube(
        'pigtail',
        'rubber',
        '#f2f2ee',
        v(w / 2, -d * 0.2 + i * 3, h * 0.3 + i * 2),
        v(w / 2 + 14, -d * 0.2 + i * 3 + 1, h * 0.3 + i * 2),
        1.4,
        6,
      );
  }
  void c;
};

/** A box: `kind` sq (4 in square, with a cover), oct (4 in octagon), fan (a fan-rated octagon with brace), wp (weatherproof, with a gasketed cover). */
export const jbox: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'sq';
  const steel = kind === 'wp' ? '#8a8f94' : '#b9bcc0';
  const t = 1.6;
  const knock = (x: number, y: number, z: number, along: 'x' | 'y'): void => {
    if (along === 'y')
      k.tube('knockout', 'metal', shade(steel, 0.8), v(x, y - 0.3, z), v(x, y + 0.3, z), 5.6, 10);
    else
      k.tube('knockout', 'metal', shade(steel, 0.8), v(x - 0.3, y, z), v(x + 0.3, y, z), 5.6, 10);
  };
  if (kind === 'oct' || kind === 'fan') {
    const R = w / 2 / Math.cos(Math.PI / 8);
    for (let i = 0; i < 8; i++) {
      const a0 = (i + 0.5) * (Math.PI / 4);
      const a1 = (i + 1.5) * (Math.PI / 4);
      k.bar(
        'wall',
        'metal',
        steel,
        v(Math.cos(a0) * R, Math.sin(a0) * R, h / 2),
        v(Math.cos(a1) * R, Math.sin(a1) * R, h / 2),
        h,
        t,
        v(Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 0),
      );
    }
    k.disc('back', 'metal', steel, 0, 0, R, 0, t, 8);
    for (const s of [-1, 1])
      k.tube('ear-screw', 'metal', '#8e9196', v(s * w * 0.36, 0, 0), v(s * w * 0.36, 0, 5), 2.2, 6);
    k.tube('stud', 'metal', '#8e9196', v(0, 0, t), v(0, 0, 14), 3, 8);
    if (kind === 'fan') {
      // the brace: a bar across the box with a bolt, and thick walls
      k.box(
        'brace',
        'metal',
        shade(steel, 0.9),
        -w * 0.62,
        -3,
        h * 0.55,
        w * 0.62,
        3,
        h * 0.55 + 3,
      );
      k.disc('boss', 'metal', shade(steel, 0.85), 0, 0, 12, t, h * 0.55, 10);
    }
    return;
  }
  // square or weatherproof: four walls, a back, ears, knockouts and a cover plate
  k.box('back', 'metal', steel, -w / 2, -d / 2, 0, w / 2, d / 2, t);
  k.box('wall', 'metal', steel, -w / 2, -d / 2, 0, -w / 2 + t, d / 2, h);
  k.box('wall', 'metal', steel, w / 2 - t, -d / 2, 0, w / 2, d / 2, h);
  k.box('wall', 'metal', steel, -w / 2, -d / 2, 0, w / 2, -d / 2 + t, h);
  k.box('wall', 'metal', steel, -w / 2, d / 2 - t, 0, w / 2, d / 2, h);
  for (const [x, y] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const)
    k.tube(
      'boss',
      'metal',
      shade(steel, 0.85),
      v(x * (w / 2 - 6), y * (d / 2 - 6), t),
      v(x * (w / 2 - 6), y * (d / 2 - 6), h * 0.8),
      3,
      8,
    );
  for (const x of [-w * 0.2, w * 0.2]) knock(x, -d / 2, h * 0.5, 'y');
  knock(-w / 2, 0, h * 0.5, 'x');
  if (kind === 'wp') {
    k.box('gasket', 'rubber', DARK, -w / 2 - 2, -d / 2 - 2, h, w / 2 + 2, d / 2 + 2, h + 2);
    k.box('cover', 'metal', '#a4a8ac', -w / 2 - 2, -d / 2 - 2, h + 2, w / 2 + 2, d / 2 + 2, h + 6);
    k.box('flap', 'gloss', '#d6e4ea', -w * 0.3, -d * 0.3, h + 6, w * 0.3, d * 0.3, h + 22);
    return;
  }
  k.box('cover', 'metal', '#b0b4b8', -w / 2 - 3, -d / 2 - 3, h, w / 2 + 3, d / 2 + 3, h + 3);
  for (const s of [-1, 1])
    k.tube('screw', 'metal', '#8e9196', v(s * w * 0.4, 0, h + 3), v(s * w * 0.4, 0, h + 5), 2.6, 8);
  void c;
};

/** Conduit parts: `connector`, `coupling`, `strap` (a pack of one-hole straps), `body` (an LL conduit body with a cover), `elbow` (PVC 90°). */
export const conduitPart: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'connector';
  const steel = '#b9bcc0';
  if (kind === 'connector') {
    k.tube('body', 'metal', steel, v(0, 0, 0), v(0, 0, h * 0.62), w * 0.34, 12);
    k.tube('nut', 'metal', shade(steel, 0.9), v(0, 0, h * 0.62), v(0, 0, h), w * 0.46, 6);
    k.tube('screw', 'metal', '#8e9196', v(0, w * 0.2, h * 0.3), v(0, w * 0.46, h * 0.3), 2.4, 6);
    return;
  }
  if (kind === 'coupling') {
    k.tube('body', 'metal', steel, v(0, 0, 0), v(0, 0, h), w * 0.42, 14);
    for (const z of [h * 0.18, h * 0.82])
      k.tube('screw', 'metal', '#8e9196', v(0, w * 0.2, z), v(0, w * 0.46, z), 2.4, 6);
    return;
  }
  if (kind === 'strap') {
    // a handful of straps stacked in a bag: draw three loose
    for (let i = 0; i < 3; i++) {
      const x = -w * 0.28 + i * w * 0.28;
      k.tube(
        'strap',
        'metal',
        steel,
        v(x, -d * 0.2, h * 0.1),
        v(x, d * 0.2, h * 0.1),
        h * 0.28,
        14,
      );
      k.tube(
        'hole',
        'matte',
        DARK,
        v(x, -d * 0.2 - 0.1, h * 0.1),
        v(x, d * 0.2 + 0.1, h * 0.1),
        h * 0.2,
        14,
      );
      k.box('ear', 'metal', steel, x - 12, -d * 0.2, h * 0.34, x + 12, d * 0.2, h * 0.4);
    }
    return;
  }
  if (kind === 'body') {
    // LL conduit body: a pipe-shaped body bending left and a gasketed cover on its face
    k.tube('run', 'metal', '#a0a4a8', v(-w / 2, 0, h / 2), v(w * 0.3, 0, h / 2), h * 0.32, 14);
    k.tube('down', 'metal', '#a0a4a8', v(w * 0.3, 0, h / 2), v(w * 0.3, 0, 0), h * 0.32, 14);
    k.box('cover', 'metal', '#8e9196', -w * 0.2, -d / 2 - 2, h * 0.12, w * 0.4, -d / 2, h * 0.88);
    for (const [x, z] of [
      [-w * 0.15, h * 0.2],
      [w * 0.35, h * 0.2],
      [-w * 0.15, h * 0.8],
      [w * 0.35, h * 0.8],
    ] as const)
      k.tube('screw', 'metal', '#6c7076', v(x, -d / 2 - 2, z), v(x, -d / 2 - 4, z), 2, 6);
    return;
  }
  // PVC elbow
  k.tube('leg', 'gloss', c.main, v(-w / 2, 0, h * 0.25), v(0, 0, h * 0.25), w * 0.2, 12);
  k.tube('leg', 'gloss', c.main, v(0, 0, h * 0.25), v(0, 0, h), w * 0.2, 12);
  k.disc('hub', 'gloss', c.main, 0, 0, w * 0.2, h * 0.25 - w * 0.2, h * 0.25 + w * 0.2, 12);
};

/**
 * Packaged goods, drawn as the package: `cartridge` (a caulk tube with a nozzle), `can` (a lidded can with a label band, `label` its colour),
 * `bucket` (a pail with a bail handle), `roll` (a roll of tape on its core), `box` (a carton with a window and a label), `bag` (a pillow bag
 * of small parts), `card` (a printed label sheet), `filter` (a pleated furnace filter in a cardboard frame), `cartridge-filter` (a water filter).
 */
export const supply: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'box';
  const label = a['label'] ?? '#c0392b';
  if (kind === 'cartridge') {
    const r = Math.min(w, d) / 2;
    k.tube('barrel', 'gloss', c.main, v(0, 0, h * 0.12), v(0, 0, h * 0.82), r, 16);
    k.tube('label', 'matte', label, v(0, 0, h * 0.25), v(0, 0, h * 0.7), r + 0.4, 16);
    k.tube('cone', 'gloss', c.main, v(0, 0, h * 0.82), v(0, 0, h * 0.92), r * 0.5, 12);
    k.tube('nozzle', 'gloss', '#e8e8e4', v(0, 0, h * 0.92), v(0, 0, h), r * 0.16, 8);
    k.tube('plunger', 'gloss', '#3a3d41', v(0, 0, 0), v(0, 0, h * 0.12), r * 0.98, 16);
    return;
  }
  if (kind === 'can') {
    const r = Math.min(w, d) / 2;
    k.tube('can', 'metal', '#b9bcc0', v(0, 0, 0), v(0, 0, h * 0.82), r, 18);
    k.tube('label', 'matte', label, v(0, 0, h * 0.12), v(0, 0, h * 0.62), r + 0.3, 18);
    k.tube('lid', 'metal', '#8e9196', v(0, 0, h * 0.82), v(0, 0, h), r * 0.82, 18);
    k.tube('dauber', 'gloss', '#3a3d41', v(r * 0.3, 0, h), v(r * 0.3, 0, h + 4), r * 0.18, 8);
    return;
  }
  if (kind === 'bucket') {
    const r = Math.min(w, d) / 2;
    k.tube('pail', 'gloss', c.main, v(0, 0, 0), v(0, 0, h * 0.92), r, 20);
    k.tube('lid', 'gloss', shade(c.main, 1.1), v(0, 0, h * 0.92), v(0, 0, h), r * 1.03, 20);
    k.tube('band', 'metal', '#8e9196', v(0, 0, h * 0.62), v(0, 0, h * 0.66), r * 1.02, 20);
    k.box('bail-l', 'metal', '#8e9196', -r - 1, -1.5, h * 0.72, -r + 1, 1.5, h * 1.0);
    k.box('bail-r', 'metal', '#8e9196', r - 1, -1.5, h * 0.72, r + 1, 1.5, h * 1.0);
    return;
  }
  if (kind === 'roll') {
    const r = Math.min(w, d) / 2;
    k.tube('roll', 'matte', c.main, v(0, 0, 0), v(0, 0, h), r, 24);
    k.tube('core', 'matte', '#8a6a45', v(0, 0, -0.2), v(0, 0, h + 0.2), r * 0.45, 16);
    k.tube('hole', 'matte', DARK, v(0, 0, -0.3), v(0, 0, h + 0.3), r * 0.33, 14);
    return;
  }
  if (kind === 'bag') {
    k.box('bag', 'fabric', '#e8e8e4', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.box('seal', 'matte', '#c9c9c4', -w / 2, -d / 2, h * 0.9, w / 2, d / 2, h);
    k.box('label', 'matte', label, -w * 0.3, d / 2 - 0.2, h * 0.3, w * 0.3, d / 2 + 0.4, h * 0.7);
    return;
  }
  if (kind === 'card') {
    k.box('card', 'matte', '#f2f2ee', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    for (let i = 0; i < 6; i++)
      k.box(
        'line',
        'matte',
        '#6c7076',
        -w * 0.4,
        -d * 0.4 + i * (d * 0.15),
        h,
        w * 0.4,
        -d * 0.4 + i * (d * 0.15) + 1,
        h + 0.3,
      );
    return;
  }
  if (kind === 'filter') {
    // a pleated furnace filter: a cardboard frame and pleats of media with a wire support
    const f = 18;
    k.box('frame', 'matte', '#b9a98a', -w / 2, -d / 2, 0, -w / 2 + f, d / 2, h);
    k.box('frame', 'matte', '#b9a98a', w / 2 - f, -d / 2, 0, w / 2, d / 2, h);
    k.box('frame', 'matte', '#b9a98a', -w / 2, -d / 2, 0, w / 2, -d / 2 + f, h);
    k.box('frame', 'matte', '#b9a98a', -w / 2, d / 2 - f, 0, w / 2, d / 2, h);
    const n = Math.floor((w - 2 * f) / 12);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + f + (i + 0.5) * ((w - 2 * f) / n);
      k.box(
        'pleat',
        'fabric',
        i % 2 ? '#e8ecf0' : '#dfe4ea',
        x - 2,
        -d / 2 + f,
        h * 0.15,
        x + 2,
        d / 2 - f,
        h * 0.85,
      );
    }
    return;
  }
  if (kind === 'cartridge-filter') {
    const r = Math.min(w, d) / 2;
    k.tube('media', 'fabric', c.main, v(0, 0, 0), v(0, 0, h), r, 20);
    k.tube('stripe', 'matte', label, v(0, 0, h * 0.4), v(0, 0, h * 0.6), r + 0.3, 20);
    for (const z of [0, h - 6])
      k.tube('cap', 'gloss', '#e8e8e4', v(0, 0, z), v(0, 0, z + 6), r * 1.02, 20);
    k.tube('bore', 'matte', DARK, v(0, 0, -0.2), v(0, 0, 0.2), r * 0.3, 12);
    return;
  }
  // a carton: a box with a printed label band and a window showing the contents
  k.box('carton', 'matte', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
  k.box(
    'band',
    'matte',
    label,
    -w / 2 - 0.2,
    d / 2 - 0.1,
    h * 0.55,
    w / 2 + 0.2,
    d / 2 + 0.5,
    h * 0.85,
  );
  k.box(
    'window',
    'glass',
    '#cfe6ea',
    -w * 0.3,
    d / 2 - 0.1,
    h * 0.12,
    w * 0.3,
    d / 2 + 0.4,
    h * 0.45,
  );
  k.box('flap', 'matte', shade(c.main, 0.9), -w / 2, -d / 2, h - 0.6, w / 2, d / 2, h);
};

/** Service parts: `mast` (a service mast with weatherhead and straps), `rod` (a ground rod with its clamp), `surge` (a panel surge protector), `doorbell` (chime, transformer and button), `receptacle` (a 50 or 30 A range or dryer receptacle). */
export const serviceBit: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'mast';
  if (kind === 'mast') {
    const r = w * 0.45;
    k.tube('pipe', 'metal', '#b9bcc0', v(0, 0, 0), v(0, 0, h - 70), r, 16);
    k.tube('head', 'metal', '#8e9196', v(0, 0, h - 70), v(0, 0, h - 30), r * 1.5, 16);
    k.tube('hood', 'metal', '#8e9196', v(0, 0, h - 30), v(0, r * 2.4, h - 30), r * 1.3, 14);
    for (const z of [h * 0.35, h * 0.7])
      k.tube('strap', 'metal', STEEL, v(0, 0, z), v(0, 0, z + 14), r * 1.25, 16);
    k.tube('base', 'metal', '#8e9196', v(0, 0, 0), v(0, 0, 20), r * 1.6, 16);
    return;
  }
  if (kind === 'rod') {
    k.tube('rod', 'metal', '#b87333', v(0, 0, 0), v(0, 0, h), w * 0.46, 10);
    k.tube('clamp', 'metal', '#c8a24a', v(0, 0, h - 40), v(0, 0, h - 14), w * 1.1, 10);
    k.box('lug', 'metal', '#c8a24a', -w * 0.9, -4, h - 36, w * 0.9, 4, h - 20);
    k.tube('point', 'metal', '#b87333', v(0, 0, 0), v(0, 0, 14), w * 0.36, 8);
    return;
  }
  if (kind === 'surge') {
    k.box('case', 'gloss', '#2b3a4a', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.box(
      'face',
      'matte',
      '#1c2630',
      -w * 0.4,
      d / 2 - 0.2,
      h * 0.5,
      w * 0.4,
      d / 2 + 0.5,
      h * 0.9,
    );
    for (const x of [-w * 0.25, 0, w * 0.25])
      k.tube('led', 'gloss', '#3ad65a', v(x, d / 2, h * 0.7), v(x, d / 2 + 1.5, h * 0.7), 2.4, 8);
    k.tube('nipple', 'metal', '#8e9196', v(0, 0, 0), v(0, 0, 10), w * 0.12, 8);
    for (const s of [-1, 1])
      k.tube(
        'lead',
        'rubber',
        s < 0 ? '#c0392b' : '#3a3d41',
        v(s * w * 0.2, -d * 0.2, 0),
        v(s * w * 0.2, -d * 0.2, -26),
        2,
        6,
      );
    return;
  }
  if (kind === 'doorbell') {
    // a chime box with grille, a small transformer and a push button
    k.box('chime', 'gloss', '#f2f2ee', -w * 0.5, -d / 2, h * 0.35, w * 0.5, d / 2, h);
    for (let i = 0; i < 5; i++)
      k.box(
        'grille',
        'matte',
        '#b9bcc0',
        -w * 0.4 + i * (w * 0.18),
        d / 2 - 0.2,
        h * 0.5,
        -w * 0.4 + i * (w * 0.18) + 6,
        d / 2 + 0.5,
        h * 0.9,
      );
    k.box('transformer', 'gloss', '#3a3d41', -w * 0.45, -d / 2, 0, -w * 0.15, d / 2, h * 0.28);
    k.box('button', 'gloss', '#f2f2ee', w * 0.1, -d / 2, 0, w * 0.4, d / 2, h * 0.28);
    k.tube(
      'push',
      'gloss',
      '#f8e7a8',
      v(w * 0.25, d / 2, h * 0.14),
      v(w * 0.25, d / 2 + 2, h * 0.14),
      w * 0.06,
      10,
    );
    return;
  }
  // receptacle: a round-cornered face with the slots of a 14-50 (three flat blades and a round ground) or 14-30
  const amps50 = (a['amps'] ?? '50') === '50';
  k.disc('yoke', 'metal', STEEL, 0, 0, w / 2, 0, 3, 20);
  k.disc('face', 'matte', '#e8e8e4', 0, 0, w * 0.4, 3, h, 20);
  k.box(
    'slot',
    'rubber',
    DARK,
    -w * 0.25 - 1.5,
    -w * 0.14,
    h - 0.4,
    -w * 0.25 + 1.5,
    w * 0.14,
    h + 0.3,
  );
  k.box(
    'slot',
    'rubber',
    DARK,
    w * 0.25 - 1.5,
    -w * 0.14,
    h - 0.4,
    w * 0.25 + 1.5,
    w * 0.14,
    h + 0.3,
  );
  k.box('slot', 'rubber', DARK, -1.5, -w * 0.3, h - 0.4, 1.5, -w * 0.06, h + 0.3);
  if (amps50) k.disc('ground', 'rubber', DARK, 0, w * 0.2, 3, h - 0.4, h + 0.3, 8);
  void d;
  void c;
};

/** A wall plate on its own (thin in y): `gangs` openings, each a rocker-size opening, and a screw between each pair. */
export const coverPlate: Model = (k, { w, d, h }, c, a) => {
  const gangs = Number(a['gangs'] ?? 1);
  k.box('plate', 'satin', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
  for (let g = 0; g < gangs; g++) {
    const cx = -(g - (gangs - 1) / 2) * 46.5;
    k.box(
      'opening',
      'matte',
      '#26272a',
      cx - 16.9,
      d / 2 - 0.05,
      h / 2 - 34,
      cx + 16.9,
      d / 2 + 0.3,
      h / 2 + 34,
    );
    for (const z of [h / 2 - 41, h / 2 + 41])
      k.discY('screw', 'metal', '#c8ccd0', cx, z, 3, d / 2 - 0.05, d / 2 + 0.5, 8);
  }
};
