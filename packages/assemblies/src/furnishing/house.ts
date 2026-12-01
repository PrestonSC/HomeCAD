import type { Model } from './appliances';
import { shade } from './kit';

const num = (a: Readonly<Record<string, string>>, key: string, dflt: number): number =>
  a[key] === undefined ? dflt : Number(a[key]);
const BRASS = '#c8a951';
const NICKEL = '#b8b8b4';
const BLACK = '#1e1e20';
const BRONZE = '#4a3a2c';
const finish = (a: Readonly<Record<string, string>>, dflt: string): string =>
  ({ brass: BRASS, nickel: NICKEL, black: BLACK, bronze: BRONZE, chrome: '#d4d6d8' })[
    a['finish'] ?? ''
  ] ?? dflt;

/**
 * Door hardware seen from the room (back plate at -y, handle toward +y). `style`: knob, lever, deadbolt, handleset (a pull and a
 * thumb latch over a deadbolt), smart (keypad deadbolt), passage and privacy share the lever. The latch edge and strike plate are drawn.
 */
export const lockset: Model = (k, { w, d, h }, c, a) => {
  const style = a['style'] ?? 'lever';
  const f = finish(a, c.main);
  const y0 = -d / 2;
  const cx = 0;
  if (style === 'handleset') {
    k.box('plate', 'chrome', f, -w * 0.32, y0, h * 0.08, w * 0.32, y0 + 14, h * 0.92);
    k.box('grip', 'chrome', f, -w * 0.12, y0 + 14, h * 0.42, w * 0.12, y0 + d * 0.55, h * 0.88);
    k.box('thumb', 'chrome', f, -w * 0.1, y0 + 14, h * 0.32, w * 0.1, y0 + d * 0.34, h * 0.4);
    k.discY('deadbolt-rose', 'chrome', f, cx, h * 0.14, w * 0.2, y0 + 14, y0 + 30, 20);
    k.discY('thumbturn', 'chrome', f, cx, h * 0.14, w * 0.07, y0 + 30, y0 + 52, 12);
    return;
  }
  if (style === 'deadbolt' || style === 'smart') {
    const r = Math.min(w, h) * 0.4;
    k.discY('rose', 'chrome', f, cx, h / 2, r, y0, y0 + 14, 28);
    if (style === 'smart') {
      k.box(
        'housing',
        'satin',
        shade(f, 0.5),
        -w * 0.3,
        y0 + 14,
        h * 0.25,
        w * 0.3,
        y0 + d * 0.5,
        h * 0.95,
      );
      for (let i = 0; i < 12; i++)
        k.box(
          'key',
          'matte',
          '#ececec',
          -w * 0.2 + (i % 3) * w * 0.15,
          y0 + d * 0.5,
          h * 0.4 + Math.floor(i / 3) * h * 0.1,
          -w * 0.2 + (i % 3) * w * 0.15 + w * 0.1,
          y0 + d * 0.5 + 3,
          h * 0.4 + Math.floor(i / 3) * h * 0.1 + h * 0.07,
        );
      k.discY('cylinder', 'chrome', f, cx, h * 0.14, w * 0.09, y0 + 14, y0 + 24, 14);
    } else {
      k.discY('thumbturn-base', 'chrome', f, cx, h / 2, r * 0.55, y0 + 14, y0 + 24, 20);
      k.box(
        'thumbturn',
        'chrome',
        f,
        -r * 0.55,
        y0 + 24,
        h / 2 - r * 0.18,
        r * 0.55,
        y0 + 40,
        h / 2 + r * 0.18,
      );
    }
    return;
  }
  const r = Math.min(w, h) * 0.42;
  k.discY('rose', 'chrome', f, cx, h / 2, r, y0, y0 + 12, 28);
  k.discY('neck', 'chrome', f, cx, h / 2, r * 0.35, y0 + 12, y0 + 30, 14);
  if (style === 'knob') {
    k.discY('knob', 'chrome', f, cx, h / 2, r * 0.8, y0 + 30, y0 + 30 + r * 1.4, 28);
  } else {
    k.box(
      'lever',
      'chrome',
      f,
      -w * 0.05,
      y0 + 30,
      h / 2 - r * 0.2,
      w * 0.5,
      y0 + 30 + 14,
      h / 2 + r * 0.2,
    );
    k.box(
      'lever-rise',
      'chrome',
      f,
      -r * 0.2,
      y0 + 12,
      h / 2 - r * 0.2,
      r * 0.2,
      y0 + 44,
      h / 2 + r * 0.2,
    );
  }
};

/** A butt hinge from the face of the door: two leaves with their screws and the knuckle with its pin. `size` leaf width in args. */
export const hinge: Model = (k, { w, d, h }, c, a) => {
  const f = finish(a, c.main);
  const leaf = w / 2 - 4;
  k.box('leaf', 'chrome', f, -w / 2, -d / 2, 0, -w / 2 + leaf, -d / 2 + 3, h);
  k.box('leaf', 'chrome', f, w / 2 - leaf, -d / 2, 0, w / 2, -d / 2 + 3, h);
  const seg = h / 5;
  for (let i = 0; i < 5; i++)
    k.disc(
      'knuckle',
      'chrome',
      i % 2 ? shade(f, 0.9) : f,
      0,
      -d / 2 + d * 0.3,
      d * 0.3,
      i * seg,
      (i + 1) * seg - 1,
      16,
    );
  k.disc('pin-head', 'chrome', shade(f, 0.7), 0, -d / 2 + d * 0.3, d * 0.18, h, h + 2, 10);
  for (const sx of [-1, 1])
    for (const z of [h * 0.2, h * 0.5, h * 0.8])
      k.discY(
        'screw',
        'metal',
        '#777777',
        sx * (w / 2 - leaf / 2),
        z,
        4,
        -d / 2 + 3,
        -d / 2 + 5,
        8,
      );
};

/** A surface-mounted door closer: body, adjusting valves, the arm and its forearm, and the mounting bracket. */
export const doorCloser: Model = (k, { w, d, h }, c) => {
  k.box('body', 'metal', c.main, -w / 2, -d / 2, h * 0.2, w * 0.1, d / 2, h);
  k.box(
    'cover',
    'satin',
    shade(c.main, 1.1),
    -w / 2 + 6,
    -d / 2 + 6,
    h * 0.24,
    w * 0.1 - 6,
    d / 2 - 6,
    h - 4,
  );
  k.disc('valve', 'chrome', '#bbbbbb', -w * 0.3, -d / 2 + d * 0.5, 5, h * 0.2 - 8, h * 0.2, 8);
  k.bar(
    'arm',
    'metal',
    c.main,
    { x: w * 0.1, y: 0, z: h * 0.45 },
    { x: w * 0.38, y: 0, z: h * 0.45 },
    20,
    12,
    { x: 0, y: 1, z: 0 },
  );
  k.bar(
    'forearm',
    'metal',
    c.main,
    { x: w * 0.38, y: 0, z: h * 0.45 },
    { x: w * 0.5, y: 0, z: h * 0.1 },
    20,
    12,
    { x: 0, y: 1, z: 0 },
  );
  k.box('bracket', 'metal', c.main, w * 0.42, -d / 2, 0, w * 0.5, d / 2, h * 0.14);
};

/** A kick plate: a flat panel of metal with screws at the corners. */
export const kickPlate: Model = (k, { w, d, h }, c, a) => {
  const f = finish(a, c.main);
  k.box('plate', 'chrome', f, -w / 2, -d / 2, 0, w / 2, d / 2, h);
  for (const sx of [-1, 1])
    for (const z of [h * 0.2, h * 0.8])
      k.discY('screw', 'metal', shade(f, 0.7), sx * (w / 2 - 22), z, 4, d / 2 - 1, d / 2 + 1, 8);
};

/** A door stop: `style` is spring (a coil with a rubber tip, on the baseboard), wall (a dome on a base), hinge (a pin that stops the door at the hinge) or floor (a rubber wedge). */
export const doorStop: Model = (k, { w, d, h }, c, a) => {
  const style = a['style'] ?? 'spring';
  if (style === 'wall') {
    k.disc('base', 'chrome', c.main, 0, 0, Math.min(w, d) * 0.45, 0, 6, 18);
    k.disc('dome', 'rubber', '#222222', 0, 0, Math.min(w, d) * 0.25, 6, h * 0.8, 14);
    k.disc('tip', 'rubber', '#3a3a3a', 0, 0, Math.min(w, d) * 0.2, h * 0.8, h, 12);
  } else if (style === 'viewer') {
    k.disc('barrel', 'chrome', c.main, 0, 0, Math.min(w, h) * 0.3, 0, h, 14);
    k.disc('flange', 'chrome', shade(c.main, 1.1), 0, 0, Math.min(w, h) * 0.5, h * 0.8, h, 16);
    k.disc('lens', 'glass', '#c8d0d6', 0, 0, Math.min(w, h) * 0.2, h, h + 1, 12);
    k.disc('eyepiece', 'chrome', c.main, 0, 0, Math.min(w, h) * 0.38, 0, h * 0.2, 14);
  } else if (style === 'floor') {
    k.box('wedge', 'rubber', '#3a3a3a', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.4);
    k.box('wedge2', 'rubber', '#3a3a3a', -w / 2, -d / 2, 0, w / 2, -d / 2 + d * 0.15, h);
    for (let i = 0; i < 5; i++)
      k.box(
        'ridge',
        'rubber',
        '#2a2a2a',
        -w / 2,
        -d / 2 + d * (0.25 + i * 0.13),
        h * 0.36 - i * 3,
        w / 2,
        -d / 2 + d * (0.3 + i * 0.13),
        h * 0.4 - i * 3 + 2,
      );
  } else {
    k.disc('base', 'chrome', c.main, 0, -d / 2 + 12, 10, 0, 4, 12);
    for (let i = 0; i < 6; i++)
      k.disc(
        'coil',
        'metal',
        '#888888',
        0,
        -d / 2 + 12 + (i * (d - 24)) / 6,
        4,
        h * 0.45,
        h * 0.55,
        8,
      );
    k.disc('tip', 'rubber', '#222222', 0, d / 2 - 8, 8, h * 0.4, h * 0.6, 10);
  }
};

/**
 * Window blinds seen from the room. `kind`: mini (aluminium 1 in slats), wood (2 in slats), cellular (honeycomb), roman (soft folds),
 * roller (fabric roll on a tube with a bottom bar), shade (same as roller). Slats are drawn individually.
 */
export const blinds: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'mini';
  const top = h * 0.97;
  k.box('headrail', 'metal', '#f1f1ee', -w / 2, -d / 2, top - 38, w / 2, d / 2, h);
  if (kind === 'roller' || kind === 'shade') {
    k.box(
      'fabric',
      'fabric',
      c.main,
      -w / 2 + 6,
      -d / 2 + 4,
      h * 0.12,
      w / 2 - 6,
      -d / 2 + 8,
      top - 40,
    );
    k.box(
      'bar',
      'metal',
      '#dddddd',
      -w / 2 + 6,
      -d / 2 + 2,
      h * 0.1,
      w / 2 - 6,
      -d / 2 + 14,
      h * 0.12,
    );
    return;
  }
  const pitch = kind === 'wood' ? 45 : kind === 'cellular' ? 20 : 25;
  const n = Math.floor((top - 40 - h * 0.05) / pitch);
  const thick = kind === 'cellular' ? pitch - 3 : 3;
  for (let i = 0; i < n; i++) {
    const z = top - 42 - i * pitch;
    if (kind === 'roman')
      k.box(
        'fold',
        'fabric',
        i % 2 ? shade(c.main, 0.92) : c.main,
        -w / 2 + 4,
        -d / 2 + (i % 2) * 14,
        z - pitch * 1.6,
        w / 2 - 4,
        -d / 2 + 8 + (i % 2) * 14,
        z,
      );
    else
      k.box(
        'slat',
        kind === 'wood' ? 'wood' : 'satin',
        c.main,
        -w / 2 + 4,
        -d / 2 + 3,
        z - thick,
        w / 2 - 4,
        -d / 2 + 3 + (kind === 'wood' ? 50 : 25),
        z - thick + (kind === 'cellular' ? thick : 4),
      );
  }
  k.box(
    'bottom',
    'metal',
    shade(c.main, 0.9),
    -w / 2 + 4,
    -d / 2 + 2,
    h * 0.02,
    w / 2 - 4,
    -d / 2 + 16,
    h * 0.05,
  );
  k.box(
    'wand',
    'rubber',
    '#e8e8e4',
    w / 2 - 30,
    -d / 2 + 4,
    h * 0.25,
    w / 2 - 22,
    -d / 2 + 12,
    top - 40,
  );
};

/** A curtain rod with finials and rings, and panels hung in pleats down to the floor or sill. `panels=1|2`. */
export const curtain: Model = (k, { w, d, h }, c, a) => {
  const panels = num(a, 'panels', 2);
  const rodZ = h - 40;
  k.box(
    'rod',
    'metal',
    '#2b2b2d',
    -w / 2,
    -d / 2 + d * 0.15,
    rodZ - 10,
    w / 2,
    -d / 2 + d * 0.15 + 20,
    rodZ + 10,
  );
  for (const sx of [-1, 1]) {
    k.disc(
      'finial',
      'metal',
      '#2b2b2d',
      sx * (w / 2 - 15),
      -d / 2 + d * 0.15 + 10,
      25,
      rodZ - 25,
      rodZ + 25,
      12,
    );
    k.box(
      'bracket',
      'metal',
      '#2b2b2d',
      sx * (w * 0.46) - 8,
      -d / 2,
      rodZ - 12,
      sx * (w * 0.46) + 8,
      -d / 2 + d * 0.15,
      rodZ + 12,
    );
  }
  const pw = panels === 1 ? w - 60 : (w - 80) / 2;
  const x0s = panels === 1 ? [-w / 2 + 30] : [-w / 2 + 30, w / 2 - 30 - pw];
  for (const x0 of x0s) {
    const folds = Math.max(4, Math.round(pw / 90));
    for (let i = 0; i < folds; i++) {
      const fx = x0 + (pw * i) / folds;
      const back = i % 2 ? 0 : d * 0.25;
      k.box(
        'pleat',
        'fabric',
        i % 2 ? shade(c.main, 0.93) : c.main,
        fx,
        -d / 2 + d * 0.3 + back,
        40,
        fx + pw / folds,
        -d / 2 + d * 0.3 + back + 12,
        rodZ - 25,
      );
    }
    for (let i = 0; i <= folds; i++)
      k.disc(
        'ring',
        'metal',
        '#2b2b2d',
        x0 + (pw * i) / folds,
        -d / 2 + d * 0.15 + 10,
        18,
        rodZ + 10,
        rodZ + 28,
        10,
      );
  }
};

/** Shutters: `kind` louver (a frame with tilting louvers), panel (raised panels), board (board and batten, for the outside). `pair=1` for two leaves. */
export const shutter: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'louver';
  const leaves = a['pair'] === '1' ? 2 : 1;
  const lw = w / leaves - (leaves > 1 ? 4 : 0);
  for (let l = 0; l < leaves; l++) {
    const x0 = -w / 2 + l * (lw + 4);
    const rail = Math.min(lw * 0.18, 70);
    k.box('stile', 'wood', c.main, x0, -d / 2, 0, x0 + rail, d / 2, h);
    k.box('stile', 'wood', c.main, x0 + lw - rail, -d / 2, 0, x0 + lw, d / 2, h);
    k.box('top-rail', 'wood', c.main, x0, -d / 2, h - rail * 1.2, x0 + lw, d / 2, h);
    k.box('bottom-rail', 'wood', c.main, x0, -d / 2, 0, x0 + lw, d / 2, rail * 1.4);
    if (kind === 'louver') {
      const n = Math.floor((h - rail * 2.6) / 36);
      for (let i = 0; i < n; i++) {
        const z = rail * 1.4 + 6 + i * 36;
        k.bar(
          'louver',
          'wood',
          shade(c.main, 1.05),
          { x: x0 + rail, y: 0, z: z },
          { x: x0 + lw - rail, y: 0, z: z + 16 },
          8,
          34,
          { x: 0, y: 1, z: 0 },
        );
      }
      k.box(
        'tilt-rod',
        'wood',
        shade(c.main, 0.9),
        x0 + lw / 2 - 4,
        d / 2 - 6,
        rail * 1.4,
        x0 + lw / 2 + 4,
        d / 2,
        h - rail * 1.2,
      );
    } else if (kind === 'panel') {
      k.box(
        'panel',
        'wood',
        shade(c.main, 0.93),
        x0 + rail,
        -d / 2 + 4,
        rail * 1.4,
        x0 + lw - rail,
        d / 2 - 4,
        h - rail * 1.2,
      );
      k.box(
        'raise',
        'wood',
        c.main,
        x0 + rail + 20,
        d / 2 - 4,
        rail * 1.4 + 20,
        x0 + lw - rail - 20,
        d / 2,
        h - rail * 1.2 - 20,
      );
    } else {
      const bw = (lw - rail * 2) / 3;
      for (let i = 0; i < 3; i++)
        k.box(
          'board',
          'wood',
          i % 2 ? shade(c.main, 0.9) : c.main,
          x0 + rail + i * bw,
          -d / 2 + 2,
          rail * 1.4,
          x0 + rail + (i + 1) * bw - 2,
          d / 2 - 2,
          h - rail * 1.2,
        );
      k.box(
        'batten',
        'wood',
        shade(c.main, 1.1),
        x0 + lw * 0.1,
        d / 2 - 2,
        0,
        x0 + lw * 0.9,
        d / 2,
        h,
      );
    }
    for (const z of [h * 0.12, h * 0.85])
      k.disc('hinge', 'metal', '#222222', x0 + (l === 0 ? 4 : lw - 4), d / 2, 10, z, z + 90, 8);
  }
};

/** A bath bar: `kind` towel (bar on two posts), ring, tp (toilet paper holder with a roll), hook (robe hook), grab (grab bar, 1-1/2 in, with flanges), shelf (glass shelf with brackets), soap (dish). */
export const bathAccessory: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'towel';
  const f = finish(a, c.main);
  const y0 = -d / 2;
  if (kind === 'towel') {
    for (const sx of [-1, 1]) {
      k.box(
        'post',
        'chrome',
        f,
        sx * (w / 2 - 20) - 18,
        y0,
        h * 0.2,
        sx * (w / 2 - 20) + 18,
        y0 + 6,
        h * 0.8,
      );
      k.box(
        'arm',
        'chrome',
        f,
        sx * (w / 2 - 20) - 10,
        y0,
        h * 0.4,
        sx * (w / 2 - 20) + 10,
        y0 + d * 0.9,
        h * 0.6,
      );
    }
    k.box(
      'bar',
      'chrome',
      f,
      -w / 2 + 10,
      y0 + d * 0.9 - 12,
      h * 0.38,
      w / 2 - 10,
      y0 + d * 0.9 + 12,
      h * 0.62,
    );
  } else if (kind === 'ring') {
    k.disc('post', 'chrome', f, 0, y0 + 4, 20, h * 0.65, h, 14);
    k.box('arm', 'chrome', f, -8, y0, h * 0.75, 8, y0 + d * 0.5, h * 0.9);
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * Math.PI * 2;
      k.discY(
        'ring',
        'chrome',
        f,
        Math.cos(t) * w * 0.4,
        h * 0.4 + Math.sin(t) * w * 0.4 * 0.9,
        6,
        y0 + d * 0.4,
        y0 + d * 0.6,
        6,
      );
    }
  } else if (kind === 'tp') {
    k.box('plate', 'chrome', f, -w / 2, y0, h * 0.1, w / 2, y0 + 5, h * 0.9);
    k.box('arm', 'chrome', f, -w * 0.4, y0 + 5, h * 0.3, w * 0.4, y0 + 18, h * 0.7);
    k.disc('roll-core', 'matte', '#c9b99a', 0, y0 + d * 0.5, d * 0.14, h * 0.15, h * 0.85, 14);
    k.disc('roll', 'fabric', '#f7f7f4', 0, y0 + d * 0.5, d * 0.42, h * 0.2, h * 0.8, 20);
  } else if (kind === 'hook') {
    k.box('plate', 'chrome', f, -w / 2, y0, h * 0.2, w / 2, y0 + 8, h * 0.8);
    k.box('stem', 'chrome', f, -6, y0 + 8, h * 0.4, 6, y0 + d * 0.8, h * 0.6);
    k.disc('tip', 'chrome', f, 0, y0 + d * 0.8, 14, h * 0.3, h * 0.7, 12);
  } else if (kind === 'grab') {
    k.box('bar', 'chrome', f, -w / 2, y0 + d * 0.55, h * 0.38, w / 2, y0 + d * 0.55 + 38, h * 0.62);
    for (const sx of [-1, 1]) {
      k.discY(
        'flange',
        'chrome',
        f,
        sx * (w / 2 - 40),
        h / 2,
        Math.min(h * 0.45, 32),
        y0,
        y0 + 6,
        20,
      );
      k.discY(
        'flange-cap',
        'chrome',
        shade(f, 1.1),
        sx * (w / 2 - 40),
        h / 2,
        Math.min(h * 0.3, 22),
        y0 + 6,
        y0 + 9,
        16,
      );
      k.box(
        'arm',
        'chrome',
        f,
        sx * (w / 2 - 40) - 10,
        y0 + 4,
        h * 0.4,
        sx * (w / 2 - 40) + 10,
        y0 + d * 0.55 + 20,
        h * 0.6,
      );
    }
  } else if (kind === 'shelf') {
    k.box('glass', 'glass', '#cfe3e0', -w / 2, y0 + 4, h * 0.4, w / 2, y0 + d, h * 0.55);
    for (const sx of [-1, 1])
      k.box(
        'bracket',
        'chrome',
        f,
        sx * (w / 2 - 30) - 8,
        y0,
        h * 0.05,
        sx * (w / 2 - 30) + 8,
        y0 + d * 0.9,
        h * 0.4,
      );
  } else {
    k.box('back', 'chrome', f, -w / 2, y0, h * 0.45, w / 2, y0 + 5, h * 0.9);
    for (let i = 0; i < 4; i++)
      k.box(
        'drain',
        'matte',
        '#8a8a86',
        -w / 2 + 14 + i * ((w - 28) / 4),
        y0 + d * 0.4,
        h * 0.45,
        -w / 2 + 14 + i * ((w - 28) / 4) + 6,
        y0 + d * 0.8,
        h * 0.45 + 2,
      );
    k.box('dish', 'chrome', f, -w / 2, y0, h * 0.2, w / 2, y0 + d, h * 0.45);
    k.box(
      'well',
      'matte',
      '#efefec',
      -w / 2 + 8,
      y0 + 8,
      h * 0.45 - 2,
      w / 2 - 8,
      y0 + d - 8,
      h * 0.45,
    );
  }
};

/** A framed picture, mirror or clock on the wall. `kind`: art (mat and a print), mirror (bevelled glass, `round=1`), clock (face, hands, hour marks), chalk (a board). */
export const wallArt: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'art';
  const y0 = -d / 2;
  const fr = Math.min(w, h) * 0.06;
  if (kind === 'clock' || a['round'] === '1') {
    const r = Math.min(w, h) / 2;
    k.discY('rim', 'wood', c.main, 0, h / 2, r, y0, y0 + d, 36);
    if (kind !== 'clock') k.discY('backing', 'matte', '#6b5a48', 0, h / 2, r * 0.9, y0 - 2, y0, 24);
    if (kind === 'clock') {
      k.discY('face', 'matte', '#f4f2ec', 0, h / 2, r * 0.88, y0 + d, y0 + d + 2, 36);
      for (let i = 0; i < 12; i++) {
        const t = (i / 12) * Math.PI * 2;
        k.discY(
          'mark',
          'matte',
          '#222222',
          Math.sin(t) * r * 0.76,
          h / 2 + Math.cos(t) * r * 0.76,
          i % 3 === 0 ? 14 : 8,
          y0 + d + 2,
          y0 + d + 4,
          6,
        );
      }
      k.bar(
        'hour',
        'metal',
        '#111111',
        { x: 0, y: y0 + d + 5, z: h / 2 },
        { x: r * 0.3, y: y0 + d + 5, z: h / 2 + r * 0.3 },
        14,
        4,
        { x: 0, y: 1, z: 0 },
      );
      k.bar(
        'minute',
        'metal',
        '#111111',
        { x: 0, y: y0 + d + 7, z: h / 2 },
        { x: -r * 0.1, y: y0 + d + 7, z: h / 2 + r * 0.6 },
        10,
        3,
        { x: 0, y: 1, z: 0 },
      );
    } else {
      k.discY('glass', 'glass', '#c8d0d6', 0, h / 2, r * 0.88, y0 + d, y0 + d + 2, 36);
      k.discY('bevel', 'glass', '#dfe6ea', 0, h / 2, r * 0.93, y0 + d, y0 + d + 1, 36);
    }
    return;
  }
  k.box('frame-bottom', 'wood', c.main, -w / 2, y0, 0, w / 2, y0 + d, fr);
  k.box('frame-top', 'wood', c.main, -w / 2, y0, h - fr, w / 2, y0 + d, h);
  k.box('frame-left', 'wood', c.main, -w / 2, y0, fr, -w / 2 + fr, y0 + d, h - fr);
  k.box('frame-right', 'wood', c.main, w / 2 - fr, y0, fr, w / 2, y0 + d, h - fr);
  k.box('backing', 'matte', '#6b5a48', -w / 2 + fr, y0, fr, w / 2 - fr, y0 + 4, h - fr);
  if (kind === 'mirror') {
    k.box('glass', 'glass', '#c8d0d6', -w / 2 + fr, y0 + 4, fr, w / 2 - fr, y0 + d - 2, h - fr);
    k.box('bevel', 'glass', '#dfe6ea', -w / 2 + fr, y0 + d - 2, fr, w / 2 - fr, y0 + d, fr + 14);
    k.box('hanger', 'metal', '#888888', -w * 0.1, y0, h - fr - 20, w * 0.1, y0 + 6, h - fr);
    return;
  }
  if (kind === 'chalk') {
    k.box('board', 'matte', '#2b3a33', -w / 2 + fr, y0 + d, fr, w / 2 - fr, y0 + d + 2, h - fr);
    k.box('ledge', 'wood', c.main, -w / 2 + fr, y0 + d, 0, w / 2 - fr, y0 + d + 10, fr * 0.6);
    k.box(
      'chalk',
      'matte',
      '#eeeeee',
      w * 0.1,
      y0 + d,
      fr * 0.6,
      w * 0.2,
      y0 + d + 8,
      fr * 0.6 + 6,
    );
    return;
  }
  k.box('mat', 'matte', '#f2efe8', -w / 2 + fr, y0 + d, fr, w / 2 - fr, y0 + d + 1, h - fr);
  k.box(
    'print',
    'matte',
    '#6f8fa8',
    -w / 2 + fr * 2.4,
    y0 + d + 1,
    fr * 2.4,
    w / 2 - fr * 2.4,
    y0 + d + 2,
    h - fr * 2.4,
  );
  k.box(
    'sky',
    'matte',
    '#d8c9a8',
    -w / 2 + fr * 2.4,
    y0 + d + 2,
    h * 0.5,
    w / 2 - fr * 2.4,
    y0 + d + 3,
    h - fr * 2.4,
  );
};

/** A floating shelf with hidden brackets, or a wall rack (`kind=rack`): a board with pegs. */
export const wallShelf: Model = (k, { w, d, h }, c, a) => {
  if (a['kind'] === 'rack') {
    k.box('board', 'wood', c.main, -w / 2, -d / 2, 0, w / 2, -d / 2 + 18, h);
    const n = Math.max(3, Math.round(w / 150));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w * (i + 0.5)) / n;
      k.disc('peg', 'metal', '#2b2b2d', x, -d / 2 + 18 + (d - 18) / 2, 9, h * 0.4, h * 0.55, 8);
      k.box('peg', 'metal', '#2b2b2d', x - 9, -d / 2 + 18, h * 0.4, x + 9, d / 2, h * 0.55);
    }
    return;
  }
  k.box('top', 'wood', c.main, -w / 2, -d / 2, h * 0.7, w / 2, d / 2, h);
  k.box('front', 'wood', shade(c.main, 0.95), -w / 2, d / 2 - 14, 0, w / 2, d / 2, h * 0.7);
  k.box(
    'rear-cleat',
    'wood',
    shade(c.main, 0.85),
    -w / 2 + 20,
    -d / 2,
    0,
    w / 2 - 20,
    -d / 2 + 12,
    h * 0.7,
  );
  for (const x of [-w * 0.35, 0, w * 0.35])
    k.box(
      'bracket-tine',
      'metal',
      '#555555',
      x - 6,
      -d / 2 + 12,
      h * 0.2,
      x + 6,
      d / 2 - 14,
      h * 0.5,
    );
};

/** A TV wall mount: the wall plate, an arm (`kind=full`: two arms and a swivel) and the VESA plate. */
export const tvMount: Model = (k, { w, d, h }, c, a) => {
  const full = a['kind'] === 'full';
  k.box('wall', 'metal', c.main, -w * 0.3, -d / 2, h * 0.2, w * 0.3, -d / 2 + 8, h * 0.8);
  if (full) {
    k.bar(
      'arm1',
      'metal',
      c.main,
      { x: -w * 0.2, y: -d / 2 + 8, z: h / 2 },
      { x: -w * 0.2, y: -d / 2 + d * 0.5, z: h / 2 },
      30,
      14,
    );
    k.bar(
      'arm2',
      'metal',
      c.main,
      { x: -w * 0.2, y: -d / 2 + d * 0.5, z: h / 2 },
      { x: w * 0.2, y: d / 2 - 14, z: h / 2 },
      30,
      14,
    );
    k.disc(
      'pivot',
      'metal',
      shade(c.main, 1.2),
      -w * 0.2,
      -d / 2 + d * 0.5,
      14,
      h / 2 - 20,
      h / 2 + 20,
      12,
    );
  } else
    k.box('arm', 'metal', c.main, -w * 0.2, -d / 2 + 8, h * 0.4, w * 0.2, -d / 2 + 40, h * 0.6);
  k.box('vesa', 'metal', c.main, -w / 2, d / 2 - 14, 0, w / 2, d / 2, h);
  for (const sx of [-1, 1])
    for (const z of [h * 0.2, h * 0.8])
      k.discY('bolt', 'metal', '#999999', sx * w * 0.35, z, 6, d / 2, d / 2 + 4, 8);
};

/** A stair newel post: a plain square post (`style=square`), turned (`turned`) with a ball cap, or craftsman (tapered with a pyramid cap). */
export const newelPost: Model = (k, { w, d, h }, c, a) => {
  const style = a['style'] ?? 'square';
  const base = Math.min(w, d);
  if (style === 'turned') {
    k.box('plinth', 'wood', c.main, -base / 2, -base / 2, 0, base / 2, base / 2, h * 0.12);
    k.disc('shaft', 'wood', c.main, 0, 0, base * 0.32, h * 0.12, h * 0.7, 16);
    k.disc('bulge', 'wood', c.main, 0, 0, base * 0.4, h * 0.3, h * 0.4, 16);
    k.box(
      'capblock',
      'wood',
      c.main,
      -base * 0.4,
      -base * 0.4,
      h * 0.7,
      base * 0.4,
      base * 0.4,
      h * 0.82,
    );
    k.disc('ball', 'wood', shade(c.main, 1.05), 0, 0, base * 0.36, h * 0.82, h, 18);
    return;
  }
  const tap = style === 'craftsman' ? 0.9 : 1;
  k.box('post', 'wood', c.main, -base / 2, -base / 2, 0, base / 2, base / 2, h * 0.88);
  k.box(
    'panel',
    'wood',
    shade(c.main, 0.9),
    -base * 0.46 * tap,
    -base * 0.46 * tap,
    h * 0.05,
    base * 0.46 * tap,
    base * 0.46 * tap,
    h * 0.8,
  );
  k.box(
    'cap',
    'wood',
    shade(c.main, 1.1),
    -base * 0.6,
    -base * 0.6,
    h * 0.88,
    base * 0.6,
    base * 0.6,
    h * 0.94,
  );
  if (style === 'craftsman')
    k.box('pyramid', 'wood', c.main, -base * 0.3, -base * 0.3, h * 0.94, base * 0.3, base * 0.3, h);
  else
    k.box('top', 'wood', c.main, -base * 0.45, -base * 0.45, h * 0.94, base * 0.45, base * 0.45, h);
};

/** A baluster: `square` 1-1/4 in, `turned` with a vase profile, `iron` (a 5/8 in bar with a twist and a shoe at the foot). */
export const baluster: Model = (k, { w, d, h }, c, a) => {
  const style = a['style'] ?? 'square';
  const t = Math.min(w, d);
  if (style === 'iron') {
    k.disc('bar', 'metal', c.main, 0, 0, t * 0.22, h * 0.06, h * 0.94, 10);
    k.disc('twist', 'metal', shade(c.main, 1.2), 0, 0, t * 0.35, h * 0.45, h * 0.55, 10);
    k.disc('shoe', 'metal', c.main, 0, 0, t * 0.42, 0, h * 0.06, 12);
    k.disc('collar', 'metal', c.main, 0, 0, t * 0.35, h * 0.94, h, 10);
  } else if (style === 'turned') {
    k.box('bottom-square', 'wood', c.main, -t / 2, -t / 2, 0, t / 2, t / 2, h * 0.14);
    k.disc('vase', 'wood', c.main, 0, 0, t * 0.46, h * 0.2, h * 0.34, 14);
    k.disc('neck', 'wood', c.main, 0, 0, t * 0.26, h * 0.34, h * 0.5, 12);
    k.disc('bead', 'wood', c.main, 0, 0, t * 0.4, h * 0.5, h * 0.56, 14);
    k.disc('stem', 'wood', c.main, 0, 0, t * 0.3, h * 0.56, h * 0.86, 12);
    k.box('top-square', 'wood', c.main, -t / 2, -t / 2, h * 0.86, t / 2, t / 2, h);
  } else {
    k.box('bar', 'wood', c.main, -t * 0.4, -t * 0.4, h * 0.06, t * 0.4, t * 0.4, h * 0.94);
    k.box('bottom', 'wood', shade(c.main, 0.95), -t / 2, -t / 2, 0, t / 2, t / 2, h * 0.06);
    k.box('top', 'wood', shade(c.main, 0.95), -t / 2, -t / 2, h * 0.94, t / 2, t / 2, h);
  }
};

/** A clothes rod with its two end brackets and a centre support if it is long, and `hangers` hangers. */
export const closetRod: Model = (k, { w, d, h }, c, a) => {
  const hangers = num(a, 'hangers', 0);
  k.box('rod', 'chrome', '#d4d6d8', -w / 2, -9, h * 0.45, w / 2, 9, h * 0.45 + 18);
  for (const x of w > 1100 ? [-w / 2, 0, w / 2] : [-w / 2, w / 2])
    k.box('bracket', 'metal', c.main, x - 10, -d / 2, h * 0.3, x + 10, d / 2, h * 0.5);
  for (let i = 0; i < hangers; i++) {
    const x = -w / 2 + 60 + (i * (w - 120)) / Math.max(1, hangers - 1);
    k.box('hanger', 'wood', '#a9835a', x - 3, -d * 0.3, h * 0.05, x + 3, d * 0.3, h * 0.46);
    k.box(
      'shirt',
      'fabric',
      ['#6f8fa8', '#a86f6f', '#7fa86f', '#cfcfcf'][i % 4]!,
      x - 25,
      -d * 0.35,
      h * 0.1,
      x + 25,
      d * 0.35,
      h * 0.44,
    );
  }
};

/** A ventilated wire shelf: a grid of rods and a front lip, on its wall clips. */
export const wireShelf: Model = (k, { w, d, h }, c) => {
  k.box('front', 'metal', c.main, -w / 2, d / 2 - 14, 0, w / 2, d / 2, h);
  k.box('back', 'metal', c.main, -w / 2, -d / 2, 0, w / 2, -d / 2 + 22, h * 0.8);
  const n = Math.floor(w / 25);
  for (let i = 0; i <= n; i++)
    k.box(
      'rod',
      'metal',
      c.main,
      -w / 2 + (w * i) / n - 2,
      -d / 2,
      0,
      -w / 2 + (w * i) / n + 2,
      d / 2,
      h * 0.6,
    );
  for (let i = 1; i < 5; i++)
    k.box(
      'cross',
      'metal',
      c.main,
      -w / 2,
      -d / 2 + (d * i) / 5 - 2,
      0,
      w / 2,
      -d / 2 + (d * i) / 5 + 2,
      h * 0.5,
    );
};

/** A security or doorbell camera: a body with a lens, an IR ring and a bracket (`kind=doorbell` is a wall plate with a button). */
export const camera: Model = (k, { w, d, h }, c, a) => {
  if (a['kind'] === 'doorbell') {
    k.box('plate', 'satin', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.discY('lens', 'glass', '#101820', 0, h * 0.78, w * 0.16, d / 2, d / 2 + 3, 16);
    k.discY('button', 'matte', '#8ec7ff', 0, h * 0.2, w * 0.2, d / 2, d / 2 + 5, 16);
    return;
  }
  k.box('mount', 'metal', c.main, -w * 0.15, -d / 2, h * 0.5, w * 0.15, -d / 2 + 14, h);
  k.disc('body', 'satin', c.main, 0, 0, Math.min(w, d) * 0.4, 0, h * 0.55, 20);
  k.discY('lens-ring', 'metal', '#222222', 0, h * 0.28, Math.min(w, h) * 0.3, d * 0.1, d / 2, 20);
  k.discY('lens', 'glass', '#0c1218', 0, h * 0.28, Math.min(w, h) * 0.2, d / 2, d / 2 + 4, 20);
  k.box('hood', 'satin', shade(c.main, 0.8), -w * 0.4, -d / 2, h * 0.55, w * 0.4, d / 2, h * 0.62);
};

/** A small round or square box on the wall or ceiling: smart hub, Wi-Fi access point (`kind=ap`), keypad, motion sensor, glass-break sensor. */
export const gadget: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'hub';
  const y0 = -d / 2;
  if (kind === 'ap' || kind === 'motion') {
    const r = Math.min(w, d) / 2;
    k.disc('base', 'satin', c.main, 0, 0, r, 0, h * 0.45, 28);
    k.disc('dome', 'satin', shade(c.main, 1.1), 0, 0, r * 0.78, h * 0.45, h * 0.92, 24);
    k.disc('led', 'matte', '#7fd0ff', r * 0.4, 0, 6, h * 0.92, h, 8);
    return;
  }
  k.box('body', 'satin', c.main, -w / 2, y0, 0, w / 2, d / 2, h);
  if (kind === 'keypad') {
    k.box('screen', 'screen', '#0b2433', -w * 0.35, d / 2, h * 0.65, w * 0.35, d / 2 + 1, h * 0.92);
    for (let i = 0; i < 12; i++)
      k.box(
        'key',
        'matte',
        '#dddddd',
        -w * 0.3 + (i % 3) * w * 0.22,
        d / 2,
        h * 0.1 + Math.floor(i / 3) * h * 0.13,
        -w * 0.3 + (i % 3) * w * 0.22 + w * 0.17,
        d / 2 + 1.5,
        h * 0.1 + Math.floor(i / 3) * h * 0.13 + h * 0.09,
      );
  } else {
    k.discY('light', 'matte', '#7fd0ff', 0, h * 0.5, Math.min(w, h) * 0.14, d / 2, d / 2 + 2, 12);
    k.box(
      'vent',
      'matte',
      shade(c.main, 0.8),
      -w * 0.3,
      y0 + d * 0.3,
      h * 0.08,
      w * 0.3,
      d / 2 - 2,
      h * 0.14,
    );
  }
};

/** A fire extinguisher (cylinder, valve, handle, hose and gauge) on its wall bracket. */
export const extinguisher: Model = (k, { w, d, h }, c) => {
  k.disc('tank', 'gloss', '#c23a2a', 0, 0, Math.min(w, d) * 0.4, 0, h * 0.78, 20);
  k.disc('neck', 'metal', '#222222', 0, 0, Math.min(w, d) * 0.15, h * 0.78, h * 0.86, 12);
  k.box('valve', 'metal', '#222222', -w * 0.3, -d * 0.1, h * 0.84, w * 0.2, d * 0.1, h * 0.92);
  k.box('handle', 'metal', '#222222', -w * 0.3, -d * 0.1, h * 0.92, w * 0.3, d * 0.1, h * 0.96);
  k.discY('gauge', 'matte', '#eeeeee', 0, h * 0.82, 14, d * 0.1, d * 0.1 + 6, 10);
  k.bar(
    'hose',
    'rubber',
    '#222222',
    { x: w * 0.2, y: 0, z: h * 0.84 },
    { x: w * 0.35, y: 0, z: h * 0.45 },
    8,
    8,
  );
  k.box('label', 'matte', '#f2f2ee', -w * 0.3, d * 0.38, h * 0.3, w * 0.3, d * 0.4 + 1, h * 0.55);
  k.box('bracket', 'metal', c.main, -w / 2, -d / 2, h * 0.5, w / 2, -d * 0.35, h * 0.58);
};

/** House numbers: `digits` in a row on a plate or on their own, with `kind=plaque` a backing board. */
export const houseNumbers: Model = (k, { w, d, h }, c, a) => {
  const n = Math.max(1, num(a, 'digits', 4));
  if (a['kind'] === 'plaque')
    k.box('plaque', 'wood', shade(c.main, 0.4), -w / 2, -d / 2, 0, w / 2, -d / 2 + d * 0.4, h);
  const dw = (w - 20) / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 10 + dw * i + dw / 2;
    k.box(
      'bar-v',
      'metal',
      c.main,
      x - dw * 0.35,
      d * -0.1,
      h * 0.12,
      x - dw * 0.35 + 8,
      d * -0.1 + d * 0.5,
      h * 0.88,
    );
    k.box(
      'bar-v',
      'metal',
      c.main,
      x + dw * 0.35 - 8,
      d * -0.1,
      h * 0.12,
      x + dw * 0.35,
      d * -0.1 + d * 0.5,
      h * 0.5,
    );
    k.box(
      'bar-h',
      'metal',
      c.main,
      x - dw * 0.35,
      d * -0.1,
      h * 0.46,
      x + dw * 0.35,
      d * -0.1 + d * 0.5,
      h * 0.54,
    );
    k.box(
      'bar-h',
      'metal',
      c.main,
      x - dw * 0.35,
      d * -0.1,
      h * 0.82,
      x + dw * 0.35,
      d * -0.1 + d * 0.5,
      h * 0.88,
    );
  }
};

/** An outdoor hose bib (frost-free sillcock, lever handle, vacuum breaker) with its escutcheon plate, or a dryer vent hood (`kind=dryer`, 4 in with flapper). */
export const wallPenetration: Model = (k, { w, d, h }, c, a) => {
  if (a['kind'] === 'dryer') {
    k.box('plate', 'matte', '#e6e4dc', -w / 2, -d / 2, 0, w / 2, -d / 2 + 6, h);
    k.disc('hood', 'matte', '#d9d7cf', 0, 0, Math.min(w, h) * 0.4, 0, h, 4);
    k.box('hood', 'metal', c.main, -w * 0.38, -d / 2 + 6, h * 0.08, w * 0.38, d / 2, h * 0.92);
    k.box('flap', 'matte', '#bbbbbb', -w * 0.3, d / 2 - 4, h * 0.1, w * 0.3, d / 2, h * 0.9);
    return;
  }
  k.box('plate', 'chrome', c.main, -w / 2, -d / 2, h * 0.15, w / 2, -d / 2 + 6, h * 0.85);
  k.box('body', 'chrome', c.main, -w * 0.18, -d / 2 + 6, h * 0.4, w * 0.18, d * 0.2, h * 0.6);
  k.box('spout', 'chrome', c.main, -w * 0.12, d * 0.2, h * 0.25, w * 0.12, d * 0.5, h * 0.55);
  k.disc('breaker', 'chrome', shade(c.main, 0.8), 0, d * 0.5, w * 0.14, h * 0.22, h * 0.58, 12);
  k.box(
    'handle',
    'metal',
    '#2f6fd6',
    -w * 0.4,
    -d / 2 + 6,
    h * 0.62,
    w * 0.4,
    -d / 2 + 6 + 24,
    h * 0.7,
  );
};

/** A garage door opener: a motor head on a rail with a chain, a trolley and arm, with a light lens. */
export const garageOpener: Model = (k, { w, d, h }, c) => {
  k.box('head', 'satin', c.main, -w * 0.12, -d / 2, h * 0.2, w * 0.12, -d / 2 + d * 0.22, h);
  k.box(
    'lens',
    'matte',
    '#eeeeee',
    -w * 0.1,
    -d / 2 + d * 0.02,
    h * 0.12,
    w * 0.1,
    -d / 2 + d * 0.2,
    h * 0.2,
  );
  k.box(
    'rail',
    'metal',
    '#888888',
    -w * 0.04,
    -d / 2 + d * 0.22,
    h * 0.45,
    w * 0.04,
    d / 2,
    h * 0.7,
  );
  k.box('trolley', 'metal', '#555555', -w * 0.06, d * 0.1, h * 0.38, w * 0.06, d * 0.22, h * 0.78);
  k.bar(
    'arm',
    'metal',
    '#666666',
    { x: 0, y: d * 0.16, z: h * 0.38 },
    { x: 0, y: d * 0.4, z: 0 },
    22,
    10,
    { x: 1, y: 0, z: 0 },
  );
  k.box('hanger', 'metal', '#666666', -w * 0.06, d * 0.1, h * 0.7, w * 0.06, d * 0.12, h);
};

/** A plinth or corner block for trim: a square block with a bevelled top (`kind=plinth`), a rosette (`kind=rosette`, a block with a carved disc) or a ceiling medallion (`kind=medallion`). */
export const trimBlock: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'plinth';
  if (kind === 'medallion') {
    for (let i = 0; i < 5; i++)
      k.disc(
        'ring',
        'matte',
        shade(c.main, 1 - i * 0.04),
        0,
        0,
        (Math.min(w, d) / 2) * (1 - i * 0.18),
        (h * i) / 5,
        (h * (i + 1)) / 5,
        28,
      );
    return;
  }
  k.box('block', 'wood', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
  if (kind === 'rosette') {
    k.discY(
      'rosette',
      'wood',
      shade(c.main, 1.1),
      0,
      h / 2,
      Math.min(w, h) * 0.38,
      d / 2 - 4,
      d / 2,
      24,
    );
    k.discY('boss', 'wood', c.main, 0, h / 2, Math.min(w, h) * 0.16, d / 2, d / 2 + 2, 16);
  } else {
    k.box('cap', 'wood', shade(c.main, 1.1), -w * 0.5, -d * 0.5, h * 0.9, w * 0.5, d / 2, h);
    k.box(
      'panel',
      'wood',
      shade(c.main, 0.92),
      -w * 0.3,
      d / 2 - 2,
      h * 0.14,
      w * 0.3,
      d / 2,
      h * 0.84,
    );
  }
};

/** A fireplace tool set (stand, poker, tongs, shovel, brush) or a screen (`kind=screen`: a frame with mesh and two doors). */
export const hearthSet: Model = (k, { w, d, h }, c, a) => {
  if (a['kind'] === 'screen') {
    k.box('frame', 'metal', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.box('mesh', 'screen', '#222222', -w / 2 + 30, -d / 2 + 2, 30, w / 2 - 30, d / 2 - 2, h - 30);
    k.box('door-l', 'metal', shade(c.main, 1.3), -w * 0.02, d / 2 - 4, 30, 0, d / 2, h - 30);
    return;
  }
  k.disc('base', 'metal', c.main, 0, 0, Math.min(w, d) * 0.45, 0, 12, 20);
  k.disc('post', 'metal', c.main, 0, 0, 14, 0, h, 8);
  for (let i = 0; i < 4; i++) {
    const t = (i / 4) * Math.PI * 2;
    k.box(
      'tool',
      'metal',
      shade(c.main, 1.1),
      Math.cos(t) * w * 0.25 - 6,
      Math.sin(t) * d * 0.25 - 6,
      h * 0.1,
      Math.cos(t) * w * 0.25 + 6,
      Math.sin(t) * d * 0.25 + 6,
      h * (0.7 + i * 0.07),
    );
  }
};

/** A faucet on a deck or wall: spout, base, handle(s). `kind` kitchen (high arc, pull-down head), bath (low arc, two handles with `two=1`), utility (tall with a hose thread), wall (wall-mount pot filler on two arms). */
export const faucet: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'kitchen';
  const f = c.main;
  const y0 = -d / 2;
  if (kind === 'wall') {
    k.box('plate', 'chrome', f, -w * 0.4, y0, h * 0.35, w * 0.4, y0 + 8, h * 0.65);
    k.box('arm1', 'chrome', f, -w * 0.3, y0 + 8, h * 0.45, -w * 0.3 + 14, y0 + d * 0.5, h * 0.55);
    k.box('arm2', 'chrome', f, w * 0.3 - 14, y0 + d * 0.5, h * 0.45, w * 0.3, y0 + d, h * 0.55);
    k.box(
      'spout',
      'chrome',
      f,
      -w * 0.3,
      y0 + d * 0.5,
      h * 0.45,
      w * 0.3,
      y0 + d * 0.5 + 14,
      h * 0.55,
    );
    k.disc('valve', 'chrome', f, -w * 0.3, y0 + 24, 14, h * 0.7, h * 0.85, 10);
    k.disc('valve', 'chrome', f, w * 0.3, y0 + 24, 14, h * 0.7, h * 0.85, 10);
    return;
  }
  const r = Math.min(w, d) * 0.14;
  k.disc('base', 'chrome', f, 0, y0 + d * 0.3, r * 1.4, 0, h * 0.08, 18);
  k.disc('body', 'chrome', f, 0, y0 + d * 0.3, r, h * 0.08, h * (kind === 'bath' ? 0.5 : 0.62), 16);
  const arc = kind === 'kitchen' ? h * 0.9 : kind === 'utility' ? h * 0.85 : h * 0.6;
  k.disc('neck', 'chrome', f, 0, y0 + d * 0.3, r * 0.7, h * 0.5, arc, 14);
  k.box('spout', 'chrome', f, -r * 0.7, y0 + d * 0.3, arc - r * 1.4, r * 0.7, y0 + d * 0.85, arc);
  k.disc('nozzle', 'chrome', shade(f, 0.85), 0, y0 + d * 0.85, r * 0.9, arc - r * 2.6, arc, 14);
  if (a['two'] === '1') {
    for (const sx of [-1, 1]) {
      k.disc('valve', 'chrome', f, sx * w * 0.38, y0 + d * 0.3, r * 0.9, 0, h * 0.35, 12);
      k.box(
        'handle',
        'chrome',
        f,
        sx * w * 0.38 - r * 0.3,
        y0 + d * 0.3 - r * 2.4,
        h * 0.3,
        sx * w * 0.38 + r * 0.3,
        y0 + d * 0.3,
        h * 0.38,
      );
    }
  } else
    k.box(
      'lever',
      'chrome',
      f,
      r,
      y0 + d * 0.3 - r * 0.4,
      h * 0.45,
      w * 0.46,
      y0 + d * 0.3 + r * 0.4,
      h * 0.45 + r * 0.8,
    );
};

/** A waste bin: round (`kind=round`), square step bin with a lid and pedal, or a pair of pull-out bins on a frame (`kind=double`). */
export const wasteBin: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'step';
  if (kind === 'double') {
    k.box('frame', 'metal', '#8a8a88', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.08);
    for (const sx of [-1, 1]) {
      k.box(
        'bin',
        'satin',
        c.main,
        sx * w * 0.5 - (sx > 0 ? w * 0.46 : 0),
        -d * 0.45,
        h * 0.08,
        sx * w * 0.5 - (sx > 0 ? 0 : -w * 0.46) - sx * w * 0.04,
        d * 0.45,
        h * 0.9,
      );
      k.box(
        'lid',
        'satin',
        shade(c.main, 0.85),
        sx * w * 0.5 - (sx > 0 ? w * 0.46 : 0),
        -d * 0.45,
        h * 0.9,
        sx * w * 0.5 - (sx > 0 ? 0 : -w * 0.46) - sx * w * 0.04,
        d * 0.45,
        h,
      );
    }
    return;
  }
  const r = Math.min(w, d) / 2;
  if (kind === 'round') {
    k.disc('body', 'satin', c.main, 0, 0, r, 0, h * 0.92, 24);
    k.disc('lid', 'satin', shade(c.main, 0.8), 0, 0, r * 1.02, h * 0.92, h, 24);
    k.disc('base', 'rubber', '#222222', 0, 0, r * 0.96, 0, h * 0.03, 24);
    k.disc('rim', 'metal', shade(c.main, 1.2), 0, 0, r * 1.03, h * 0.88, h * 0.92, 24);
    k.disc('knob', 'metal', '#222222', 0, 0, r * 0.18, h * 0.97, h, 8);
    return;
  }
  k.box('body', 'satin', c.main, -w / 2, -d / 2, h * 0.04, w / 2, d / 2, h * 0.9);
  k.box(
    'lid',
    'satin',
    shade(c.main, 0.8),
    -w / 2 - 4,
    -d / 2 - 4,
    h * 0.9,
    w / 2 + 4,
    d / 2 + 4,
    h,
  );
  k.box('base', 'rubber', '#222222', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.04);
  k.box('pedal', 'rubber', '#222222', -w * 0.2, d / 2, 0, w * 0.2, d / 2 + 25, h * 0.05);
};

/** A pot rack: a bar or a grid on chains from the ceiling (`kind=ceiling`) or a wall rail, with S-hooks and pots hung from it. */
export const potRack: Model = (k, { w, d, h }, c, a) => {
  const wall = a['kind'] === 'wall';
  const top = wall ? h * 0.6 : h * 0.45;
  if (!wall)
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        k.disc('chain', 'metal', '#555555', sx * (w / 2 - 20), sy * (d / 2 - 20), 5, top, h, 6);
        k.disc(
          'canopy',
          'metal',
          '#555555',
          sx * (w / 2 - 20),
          sy * (d / 2 - 20),
          20,
          h - 10,
          h,
          10,
        );
      }
  k.box(
    'bar-front',
    'metal',
    c.main,
    -w / 2,
    wall ? -d / 2 : d / 2 - 20,
    top,
    w / 2,
    wall ? -d / 2 + 22 : d / 2,
    top + 20,
  );
  if (!wall) {
    k.box('bar-back', 'metal', c.main, -w / 2, -d / 2, top, w / 2, -d / 2 + 20, top + 20);
    for (const sx of [-1, 1])
      k.box(
        'end',
        'metal',
        c.main,
        sx * (w / 2) - 10,
        -d / 2,
        top,
        sx * (w / 2) + 10,
        d / 2,
        top + 20,
      );
  }
  const n = Math.max(3, Math.round(w / 180));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (w * (i + 0.5)) / n;
    const y = wall ? -d / 2 + 11 : d / 2 - 10;
    k.box('hook', 'metal', '#333333', x - 3, y - 3, top - 70, x + 3, y + 3, top);
    k.disc(
      'pot',
      i % 2 ? 'metal' : 'chrome',
      i % 2 ? '#3a3a3a' : '#b8b8b4',
      x,
      y + (wall ? 60 : 0),
      90 - (i % 3) * 15,
      top - 260 + (i % 3) * 20,
      top - 70,
      18,
    );
  }
};

/** A folding clothes-drying rack (A-frame with rods) or a wall-mounted fold-down one (`kind=wall`). */
export const dryingRack: Model = (k, { w, d, h }, c, a) => {
  if (a['kind'] === 'wall') {
    k.box('mount', 'wood', '#a9835a', -w / 2, -d / 2, h * 0.7, w / 2, -d / 2 + 25, h);
    for (let i = 0; i < 5; i++)
      k.box(
        'rod',
        'wood',
        c.main,
        -w / 2 + 20,
        -d / 2 + 25 + i * ((d - 25) / 5),
        h * 0.74 + (i % 2) * 6,
        w / 2 - 20,
        -d / 2 + 25 + i * ((d - 25) / 5) + 14,
        h * 0.78 + (i % 2) * 6,
      );
    return;
  }
  for (const sy of [-1, 1])
    k.bar(
      'leg',
      'metal',
      c.main,
      { x: -w / 2, y: sy * d * 0.45, z: 0 },
      { x: -w / 2, y: sy * d * 0.05, z: h },
      22,
      10,
      { x: 1, y: 0, z: 0 },
    );
  for (const sy of [-1, 1])
    k.bar(
      'leg',
      'metal',
      c.main,
      { x: w / 2, y: sy * d * 0.45, z: 0 },
      { x: w / 2, y: sy * d * 0.05, z: h },
      22,
      10,
      { x: 1, y: 0, z: 0 },
    );
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    k.box(
      'rod',
      'metal',
      c.main,
      -w / 2,
      d * 0.45 * (1 - t) * 0 + -d * 0.45 + (d * 0.45 - d * 0.05) * t - 4,
      h * t - 4,
      w / 2,
      -d * 0.45 + (d * 0.45 - d * 0.05) * t + 4,
      h * t + 4,
    );
    k.box(
      'rod',
      'metal',
      c.main,
      -w / 2,
      d * 0.45 - (d * 0.45 - d * 0.05) * t - 4,
      h * t - 4,
      w / 2,
      d * 0.45 - (d * 0.45 - d * 0.05) * t + 4,
      h * t + 4,
    );
  }
};

/** A folding ironing board: padded top with the pointed nose, a rest, and crossing legs. `kind=wall` is a built-in fold-down cabinet board. */
export const ironingBoard: Model = (k, { w, d, h }, c) => {
  k.box('top', 'fabric', c.main, -w / 2, -d / 2, h * 0.9, w * 0.3, d / 2, h);
  k.box('nose', 'fabric', c.main, w * 0.3, -d * 0.25, h * 0.9, w / 2, d * 0.25, h);
  k.box('rest', 'metal', '#888888', -w / 2, -d * 0.4, h * 0.84, -w * 0.38, d * 0.4, h * 0.9);
  for (const sx of [-0.3, 0.3]) {
    k.bar(
      'leg',
      'metal',
      '#888888',
      { x: w * sx, y: -d * 0.4, z: 0 },
      { x: w * (sx > 0 ? 0.1 : -0.1), y: d * 0.4, z: h * 0.9 },
      18,
      8,
      { x: 0, y: 1, z: 0 },
    );
    k.bar(
      'leg',
      'metal',
      '#888888',
      { x: w * sx, y: d * 0.4, z: 0 },
      { x: w * (sx > 0 ? 0.1 : -0.1), y: -d * 0.4, z: h * 0.9 },
      18,
      8,
      { x: 0, y: 1, z: 0 },
    );
  }
};

/** A laundry hamper: a basket on short legs with a hinged lid (`kind=sorter`: three bags on a frame). */
export const hamper: Model = (k, { w, d, h }, c, a) => {
  if (a['kind'] === 'sorter') {
    k.box('frame', 'metal', '#555555', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.06);
    for (const [i, col] of ['#d9d2c0', '#6f8fa8', '#555a60'].entries())
      k.box(
        'bag',
        'fabric',
        col,
        -w / 2 + (w * i) / 3 + 6,
        -d * 0.45,
        h * 0.06,
        -w / 2 + (w * (i + 1)) / 3 - 6,
        d * 0.45,
        h * 0.95,
      );
    return;
  }
  k.box('basket', 'fabric', c.main, -w / 2, -d / 2, h * 0.08, w / 2, d / 2, h * 0.88);
  for (let i = 1; i < 6; i++)
    k.box(
      'weave',
      'fabric',
      shade(c.main, 0.88),
      -w / 2 - 2,
      -d / 2 - 2,
      h * (0.08 + i * 0.13),
      w / 2 + 2,
      -d / 2,
      h * (0.08 + i * 0.13) + 14,
    );
  k.box('lid', 'wood', '#a9835a', -w / 2 - 4, -d / 2 - 4, h * 0.88, w / 2 + 4, d / 2 + 4, h);
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      k.box(
        'foot',
        'wood',
        '#a9835a',
        sx * (w / 2 - 20) - 15,
        sy * (d / 2 - 20) - 15,
        0,
        sx * (w / 2 - 20) + 15,
        sy * (d / 2 - 20) + 15,
        h * 0.08,
      );
};

/** A dish drying rack: a tray with a plate rack, a cup rack and a utensil holder. */
export const dishRack: Model = (k, { w, d, h }, c) => {
  k.box('tray', 'matte', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.12);
  for (let i = 0; i < 9; i++)
    k.box(
      'plate-wire',
      'metal',
      '#999999',
      -w * 0.45 + i * ((w * 0.55) / 8),
      -d * 0.4,
      h * 0.12,
      -w * 0.45 + i * ((w * 0.55) / 8) + 5,
      d * 0.1,
      h * 0.8,
    );
  k.box(
    'plate-base',
    'metal',
    '#999999',
    -w * 0.45,
    -d * 0.4,
    h * 0.12,
    w * 0.12,
    d * 0.1,
    h * 0.2,
  );
  k.disc('utensils', 'matte', shade(c.main, 0.9), w * 0.33, -d * 0.2, 55, h * 0.12, h * 0.6, 14);
  for (let i = 0; i < 4; i++)
    k.box(
      'cup-peg',
      'metal',
      '#999999',
      w * 0.1 + i * 34,
      d * 0.2,
      h * 0.12,
      w * 0.1 + i * 34 + 6,
      d * 0.2 + 6,
      h * 0.55,
    );
};

/** A floor register (a louvered grille set in a frame, with a damper lever) or a baseboard return. */
export const floorRegister: Model = (k, { w, d, h }, c) => {
  k.box('frame', 'metal', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
  const n = Math.floor((d - 30) / 12);
  for (let i = 0; i < n; i++)
    k.bar(
      'louver',
      'metal',
      shade(c.main, 0.8),
      { x: -w / 2 + 14, y: -d / 2 + 15 + i * 12, z: h * 0.2 },
      { x: w / 2 - 14, y: -d / 2 + 15 + i * 12 + 8, z: h * 0.8 },
      4,
      6,
      { x: 0, y: 1, z: 0 },
    );
  k.box(
    'lever',
    'metal',
    shade(c.main, 1.3),
    w / 2 - 22,
    -d / 2,
    h * 0.2,
    w / 2 - 10,
    -d / 2 + 14,
    h * 0.9,
  );
};
