import type { Model } from './appliances';
import { shade } from './kit';

type V = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): V => ({ x, y, z });
const FINISH: Readonly<Record<string, string>> = {
  chrome: '#d4d6d8',
  nickel: '#c9c7c0',
  black: '#232427',
  brass: '#c9a24a',
  bronze: '#5b4636',
};
const fin = (a: Readonly<Record<string, string>>, dflt: string): string =>
  FINISH[a['finish'] ?? ''] ?? dflt;

/**
 * Showers, sprayers and the odd faucets. (x wide, y deep, z tall; the wall side at -y, the floor or deck at z = 0.)
 * `kind`: `head` (a fixed head on a wall arm), `rain` (a big round head on a long arm), `handheld` (a wand on a slide bar with its
 * hose), `system` (rain head, wand on a bar and a valve trim with handle), `bodyspray` (a plate with four jets), `sprayer` (a kitchen
 * side sprayer on a deck base with a hose), `vessel` (a tall bath faucet), `bridge` (a kitchen faucet with two handles on a bridge),
 * `touchless` (a high arc with a sensor), `tubfiller` (a floor-mounted pipe with a spout and wand), `roman` (a three-hole deck tub
 * faucet). `finish` is chrome, nickel, black, brass or bronze.
 */
export const showerWare: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'head';
  const f = fin(a, c.main);
  const y0 = -d / 2;
  const hose = (x: number, z0: number, z1: number): void => {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const t0 = i / n;
      const t1 = (i + 1) / n;
      k.tube(
        `hose/${i}`,
        'rubber',
        '#3a3d41',
        v(
          x + Math.sin(t0 * Math.PI) * 40,
          y0 + 30 + Math.sin(t0 * Math.PI) * 20,
          z0 + (z1 - z0) * t0,
        ),
        v(
          x + Math.sin(t1 * Math.PI) * 40,
          y0 + 30 + Math.sin(t1 * Math.PI) * 20,
          z0 + (z1 - z0) * t1,
        ),
        6,
        8,
      );
    }
  };
  const wand = (x: number, z: number): void => {
    k.tube('wand-grip', 'chrome', f, v(x, y0 + 40, z), v(x, y0 + 70, z + h * 0.14), 11, 10);
    k.tube(
      'wand-head',
      'chrome',
      f,
      v(x, y0 + 70, z + h * 0.14),
      v(x, y0 + 82, z + h * 0.18),
      26,
      16,
    );
    k.disc('wand-face', 'matte', '#8a8a86', x, y0 + 86, 21, z + h * 0.18, z + h * 0.185, 14);
  };
  const flange = (x: number, z: number): void => {
    k.discY('flange', 'chrome', f, x, z, 28, y0, y0 + 8, 18);
  };
  if (kind === 'head' || kind === 'rain' || kind === 'system') {
    const big = kind !== 'head';
    const rr = Math.min(w, d) * (big ? 0.48 : 0.3);
    const top = h * 0.97;
    const cx = 0;
    flange(cx, top - 40);
    k.tube('arm', 'chrome', f, v(cx, y0 + 8, top - 40), v(cx, y0 + 90, top - 40), 10, 10);
    k.tube('arm-up', 'chrome', f, v(cx, y0 + 90, top - 40), v(cx, y0 + 90, top - 20), 10, 10);
    k.disc(
      'head',
      'chrome',
      f,
      cx,
      kind === 'head' ? y0 + 90 + rr * 0.7 : d / 2 - rr,
      rr,
      top - 20,
      top - 8,
      28,
    );
    k.disc(
      'face',
      'matte',
      '#8a8a86',
      cx,
      kind === 'head' ? y0 + 90 + rr * 0.7 : d / 2 - rr,
      rr * 0.85,
      top - 21,
      top - 20,
      24,
    );
  }
  if (kind === 'handheld' || kind === 'system') {
    const x = kind === 'system' ? w * 0.34 : 0;
    k.box('bar', 'chrome', f, x - 8, y0, h * 0.12, x + 8, y0 + 18, h * 0.82);
    k.box('holder', 'chrome', f, x - 14, y0 + 18, h * 0.5, x + 14, y0 + 40, h * 0.55);
    wand(x, h * 0.5);
    hose(x + 18, h * 0.12, h * 0.5);
  }
  if (kind === 'system') {
    // the valve trim: a round plate with a lever
    k.discY('trim', 'chrome', f, -w * 0.34, h * 0.42, 62, y0, y0 + 8, 24);
    k.discY('trim-cap', 'chrome', shade(f, 1.1), -w * 0.34, h * 0.42, 22, y0 + 8, y0 + 22, 16);
    k.box(
      'lever',
      'chrome',
      f,
      -w * 0.34 - 6,
      y0 + 22,
      h * 0.42 - 6,
      -w * 0.34 + 70,
      y0 + 34,
      h * 0.42 + 6,
    );
  }
  if (kind === 'bodyspray') {
    k.box('plate', 'chrome', f, -w / 2, y0, h * 0.15, w / 2, y0 + 10, h * 0.85);
    for (const sx of [-0.25, 0.25])
      for (const sz of [0.35, 0.65]) {
        k.discY(
          `jet-ring/${sx}/${sz}`,
          'chrome',
          shade(f, 1.1),
          sx * w,
          h * sz,
          18,
          y0 + 10,
          y0 + 16,
          14,
        );
        k.discY(`jet/${sx}/${sz}`, 'matte', '#6a6a66', sx * w, h * sz, 10, y0 + 16, y0 + 18, 12);
      }
  }
  if (kind === 'sprayer') {
    k.disc('base', 'chrome', f, 0, 0, Math.min(w, d) * 0.28, 0, 12, 16);
    k.tube('stem', 'chrome', f, v(0, 0, 12), v(0, 0, h * 0.18), 9, 10);
    for (let i = 0; i < 8; i++) {
      const t = (i / 8) * Math.PI * 1.6;
      k.tube(
        `coil/${i}`,
        'chrome',
        shade(f, 0.9),
        v(Math.cos(t) * 20 + 36, Math.sin(t) * 20, h * 0.18 + i * 5),
        v(Math.cos(t + 0.8) * 20 + 36, Math.sin(t + 0.8) * 20, h * 0.18 + i * 5 + 5),
        4,
        6,
      );
    }
    k.tube('head', 'chrome', f, v(36, 0, h * 0.3), v(36, 0, h * 0.78), 14, 12);
    k.tube('nozzle', 'chrome', shade(f, 0.85), v(36, 0, h * 0.78), v(36, 0, h), 10, 12);
    k.box('trigger', 'chrome', f, 36 + 6, -6, h * 0.55, 36 + 22, 6, h * 0.62);
  }
  if (kind === 'vessel') {
    const r = Math.min(w, d) * 0.09;
    k.disc('base', 'chrome', f, 0, y0 + d * 0.25, r * 1.5, 0, 8, 18);
    k.tube('stem', 'chrome', f, v(0, y0 + d * 0.25, 8), v(0, y0 + d * 0.25, h * 0.88), r, 16);
    k.tube(
      'spout-a',
      'chrome',
      f,
      v(0, y0 + d * 0.25, h * 0.88),
      v(0, y0 + d * 0.62, h * 0.93),
      r * 0.8,
      14,
    );
    k.tube(
      'spout-b',
      'chrome',
      f,
      v(0, y0 + d * 0.62, h * 0.93),
      v(0, y0 + d * 0.8, h * 0.86),
      r * 0.8,
      14,
    );
    k.box(
      'lever',
      'chrome',
      f,
      r,
      y0 + d * 0.25 - 6,
      h * 0.45,
      w * 0.4,
      y0 + d * 0.25 + 6,
      h * 0.45 + 14,
    );
  }
  if (kind === 'bridge') {
    for (const sx of [-1, 1]) {
      k.disc(`post/${sx}`, 'chrome', f, sx * w * 0.3, y0 + d * 0.3, 14, 0, h * 0.62, 14);
      k.box(
        `handle/${sx}`,
        'chrome',
        f,
        sx * w * 0.3 - 6,
        y0 + d * 0.3 - 70,
        h * 0.58,
        sx * w * 0.3 + 6,
        y0 + d * 0.3,
        h * 0.64,
      );
      k.tube(
        `bridge-up/${sx}`,
        'chrome',
        f,
        v(sx * w * 0.3, y0 + d * 0.3, h * 0.62),
        v(sx * w * 0.12, y0 + d * 0.3, h * 0.78),
        10,
        10,
      );
    }
    k.tube(
      'bridge',
      'chrome',
      f,
      v(-w * 0.12, y0 + d * 0.3, h * 0.78),
      v(w * 0.12, y0 + d * 0.3, h * 0.78),
      10,
      10,
    );
    k.tube('neck', 'chrome', f, v(0, y0 + d * 0.3, h * 0.78), v(0, y0 + d * 0.3, h * 0.96), 12, 12);
    k.tube(
      'spout',
      'chrome',
      f,
      v(0, y0 + d * 0.3, h * 0.96),
      v(0, y0 + d * 0.78, h * 0.9),
      12,
      12,
    );
    k.tube(
      'head',
      'chrome',
      shade(f, 0.9),
      v(0, y0 + d * 0.78, h * 0.9),
      v(0, y0 + d * 0.8, h * 0.74),
      15,
      12,
    );
  }
  if (kind === 'touchless') {
    k.disc('base', 'chrome', f, 0, y0 + d * 0.3, 40, 0, h * 0.06, 18);
    k.tube('body', 'chrome', f, v(0, y0 + d * 0.3, h * 0.06), v(0, y0 + d * 0.3, h * 0.7), 22, 16);
    k.tube('neck', 'chrome', f, v(0, y0 + d * 0.3, h * 0.7), v(0, y0 + d * 0.3, h * 0.94), 18, 14);
    k.tube(
      'spout',
      'chrome',
      f,
      v(0, y0 + d * 0.3, h * 0.94),
      v(0, y0 + d * 0.8, h * 0.88),
      18,
      14,
    );
    k.discY('sensor', 'gloss', '#111111', 0, h * 0.97, 8, y0 + d * 0.3 - 14, y0 + d * 0.3 - 8, 10);
    k.box(
      'sensor-box',
      'matte',
      '#2a2b2e',
      w * 0.3,
      y0 + d * 0.3 - 20,
      h * 0.05,
      w * 0.3 + 70,
      y0 + d * 0.3 + 30,
      h * 0.18,
    );
  }
  if (kind === 'tubfiller') {
    k.disc('base', 'chrome', f, 0, 0, 55, 0, 14, 20);
    k.tube('pipe', 'chrome', f, v(0, 0, 14), v(0, 0, h * 0.82), 16, 16);
    k.tube('spout-a', 'chrome', f, v(0, 0, h * 0.82), v(0, 90, h * 0.9), 14, 14);
    k.tube('spout-b', 'chrome', f, v(0, 90, h * 0.9), v(0, 170, h * 0.8), 14, 14);
    for (const sx of [-1, 1]) {
      k.tube(`cross/${sx}`, 'chrome', f, v(0, 0, h * 0.55), v(sx * 110, 0, h * 0.55), 8, 10);
      k.disc(
        `knob/${sx}`,
        'chrome',
        shade(f, 1.1),
        sx * 120,
        0,
        22,
        h * 0.55 - 8,
        h * 0.55 + 14,
        14,
      );
    }
    k.tube('hose', 'chrome', shade(f, 0.9), v(40, 0, h * 0.35), v(40, 0, h * 0.5), 6, 8);
    k.tube('wand', 'chrome', f, v(40, 0, h * 0.5), v(40, 20, h * 0.58), 10, 10);
  }
  if (kind === 'roman') {
    for (const sx of [-1, 0, 1]) {
      k.disc(
        `post/${sx}`,
        'chrome',
        f,
        sx * w * 0.38,
        0,
        sx === 0 ? 30 : 20,
        0,
        h * (sx === 0 ? 0.5 : 0.42),
        16,
      );
    }
    k.tube('spout', 'chrome', f, v(0, 0, h * 0.5), v(0, d * 0.42, h * 0.55), 22, 14);
    k.tube('spout-down', 'chrome', f, v(0, d * 0.42, h * 0.55), v(0, d * 0.42, h * 0.38), 22, 14);
    for (const sx of [-1, 1])
      k.tube(
        `lever/${sx}`,
        'chrome',
        f,
        v(sx * w * 0.38, 0, h * 0.42),
        v(sx * w * 0.38 + sx * 45, 0, h * 0.5),
        9,
        10,
      );
  }
};

/**
 * Towel racks and warmers on a wall. `kind`: `rack` (a wall shelf over a towel bar), `ladder` (a leaning or wall ladder of rails),
 * `warmer` (a heated rail panel with its plug-in cord), `hookrail` (a board with hooks), `doublebar` (two bars on posts), `stand` (a
 * floor stand with three rails), `overdoor` (a hanger with two bars). `finish` as for shower ware.
 */
export const towelWare: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'rack';
  const f = fin(a, c.main);
  const y0 = -d / 2;
  const rail = (z: number, x0: number, x1: number, y: number, r = 11): void => {
    k.tube('rail', 'chrome', f, v(x0, y, z), v(x1, y, z), r, 12);
  };
  if (kind === 'rack') {
    k.box('shelf', 'wood', c.main, -w / 2, y0, h * 0.62, w / 2, y0 + d, h * 0.62 + 14);
    for (const sx of [-1, 1]) {
      k.box(
        `bracket/${sx}`,
        'chrome',
        f,
        sx * (w / 2 - 30) - 6,
        y0,
        h * 0.3,
        sx * (w / 2 - 30) + 6,
        y0 + 10,
        h * 0.64,
      );
      k.box(
        `brace/${sx}`,
        'chrome',
        f,
        sx * (w / 2 - 30) - 6,
        y0 + 10,
        h * 0.5,
        sx * (w / 2 - 30) + 6,
        y0 + d * 0.8,
        h * 0.56,
      );
    }
    rail(h * 0.35, -w / 2 + 20, w / 2 - 20, y0 + d * 0.8);
  } else if (kind === 'ladder') {
    const rails = Math.max(4, Math.round(h / 180));
    for (const sx of [-1, 1])
      k.box(
        `side/${sx}`,
        'chrome',
        f,
        sx * (w / 2 - 14) - 14,
        y0,
        0,
        sx * (w / 2 - 14) + 14,
        y0 + d,
        h,
      );
    for (let i = 0; i < rails; i++)
      rail(h * 0.1 + (i * h * 0.8) / (rails - 1), -w / 2 + 20, w / 2 - 20, y0 + d * 0.5, 9);
  } else if (kind === 'warmer') {
    for (const sx of [-1, 1])
      k.box(
        `side/${sx}`,
        'metal',
        f,
        sx * (w / 2 - 14) - 14,
        y0,
        0,
        sx * (w / 2 - 14) + 14,
        y0 + d,
        h,
      );
    const rails = Math.max(5, Math.round(h / 90));
    for (let i = 0; i < rails; i++)
      rail(h * 0.06 + (i * h * 0.88) / (rails - 1), -w / 2 + 20, w / 2 - 20, y0 + d * 0.5, 10);
    k.box('box', 'matte', '#2a2b2e', w / 2 - 70, y0, 20, w / 2 - 14, y0 + d * 0.8, 90);
    k.tube(
      'cord',
      'rubber',
      '#e8e8e4',
      v(w / 2 - 40, y0 + 10, 20),
      v(w / 2 - 40, y0 + 10, -3),
      4,
      6,
    );
  } else if (kind === 'hookrail') {
    k.box('board', 'wood', c.main, -w / 2, y0, h * 0.15, w / 2, y0 + 20, h * 0.85);
    const n = Math.max(3, Math.round(w / 150));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / n;
      k.tube(`hook/${i}`, 'chrome', f, v(x, y0 + 20, h * 0.5), v(x, y0 + d * 0.8, h * 0.5), 8, 10);
      k.disc(`tip/${i}`, 'chrome', f, x, y0 + d * 0.8, 14, h * 0.5 - 6, h * 0.5 + 18, 12);
    }
  } else if (kind === 'doublebar') {
    for (const sx of [-1, 1])
      for (const sz of [0.3, 0.7]) {
        k.box(
          `post/${sx}/${sz}`,
          'chrome',
          f,
          sx * (w / 2 - 20) - 14,
          y0,
          h * sz - 12,
          sx * (w / 2 - 20) + 14,
          y0 + 8,
          h * sz + 12,
        );
        k.tube(
          `arm/${sx}/${sz}`,
          'chrome',
          f,
          v(sx * (w / 2 - 20), y0 + 8, h * sz),
          v(sx * (w / 2 - 20), y0 + d * 0.8, h * sz),
          8,
          10,
        );
      }
    for (const sz of [0.3, 0.7]) rail(h * sz, -w / 2 + 14, w / 2 - 14, y0 + d * 0.8);
  } else if (kind === 'stand') {
    for (const sx of [-1, 1]) {
      k.tube(
        `leg/${sx}`,
        'chrome',
        f,
        v(sx * (w / 2 - 25), 0, 0),
        v(sx * (w / 2 - 25), 0, h),
        12,
        12,
      );
      k.tube(
        `foot/${sx}`,
        'chrome',
        f,
        v(sx * (w / 2 - 25), -d * 0.4, 0),
        v(sx * (w / 2 - 25), d * 0.4, 0),
        10,
        10,
      );
    }
    for (const sz of [0.45, 0.7, 0.95]) rail(h * sz, -w / 2 + 25, w / 2 - 25, 0, 9);
  } else {
    // over the door: two hooks and bars
    k.box('hook-front', 'chrome', f, -w / 2, -d / 2, h * 0.7, w / 2, -d / 2 + 14, h);
    k.box('hook-top', 'chrome', f, -w / 2, -d / 2, h - 14, w / 2, d / 2, h);
    k.box('hook-back', 'chrome', f, -w / 2, d / 2 - 14, h * 0.3, w / 2, d / 2, h);
    for (const sz of [0.45, 0.62]) rail(h * sz, -w / 2 + 10, w / 2 - 10, d / 2 + 14, 9);
  }
};

/**
 * Mirrors on a wall (the glass at the front, +y). `kind`: `frameless` (bevelled glass with clips), `led` (a frameless mirror with a
 * lit edge), `medicine` (a cabinet with a mirrored door, recessed or on the surface), `arch` (a rounded-top frame), `pivot` (a
 * mirror on a frame that tilts). `finish` as for shower ware.
 */
export const mirrorWare: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'frameless';
  const f = fin(a, c.main);
  const y0 = -d / 2;
  if (kind === 'medicine') {
    k.box('cabinet', 'satin', '#e8e8e4', -w / 2, y0, 0, w / 2, y0 + d - 8, h);
    k.box(
      'shelf-a',
      'satin',
      '#d8d8d4',
      -w / 2 + 12,
      y0 + 12,
      h * 0.33,
      w / 2 - 12,
      y0 + d - 12,
      h * 0.33 + 6,
    );
    k.box(
      'shelf-b',
      'satin',
      '#d8d8d4',
      -w / 2 + 12,
      y0 + 12,
      h * 0.66,
      w / 2 - 12,
      y0 + d - 12,
      h * 0.66 + 6,
    );
    k.box('door-frame', 'satin', '#d8d8d4', -w / 2, y0 + d - 8, 0, w / 2, y0 + d - 4, h);
    k.box(
      'door-glass',
      'glass',
      '#c8d0d6',
      -w / 2 + 10,
      y0 + d - 4,
      10,
      w / 2 - 10,
      y0 + d - 1,
      h - 10,
    );
    k.box(
      'handle',
      'chrome',
      f,
      w / 2 - 40,
      y0 + d - 1,
      h * 0.45,
      w / 2 - 34,
      y0 + d + 8,
      h * 0.55,
    );
    return;
  }
  if (kind === 'arch') {
    const r = w / 2;
    const flat = Math.max(0, h - r);
    k.box('frame', 'metal', f, -w / 2, y0, 0, w / 2, y0 + 20, flat);
    k.discY('arch-frame', 'metal', f, 0, flat, r, y0, y0 + 20, 36);
    k.box('glass', 'glass', '#c8d0d6', -w / 2 + 14, y0 + 20, 14, w / 2 - 14, y0 + 23, flat);
    k.discY('glass-top', 'glass', '#c8d0d6', 0, flat, r - 14, y0 + 20, y0 + 23, 36);
    return;
  }
  k.box('backing', 'matte', '#6b5a48', -w / 2, y0, 0, w / 2, y0 + 6, h);
  k.box('glass', 'glass', '#c8d0d6', -w / 2, y0 + 6, 0, w / 2, y0 + d - 2, h);
  k.box('bevel', 'glass', '#dfe6ea', -w / 2, y0 + d - 2, 0, w / 2, y0 + d, 16);
  k.box('bevel-top', 'glass', '#dfe6ea', -w / 2, y0 + d - 2, h - 16, w / 2, y0 + d, h);
  if (kind === 'led') {
    // a lit band round the inside edge
    const t = 10;
    k.box('glow-b', 'screen', '#fff4c9', -w / 2 + 20, y0 + d, 20, w / 2 - 20, y0 + d + 2, 20 + t);
    k.box(
      'glow-t',
      'screen',
      '#fff4c9',
      -w / 2 + 20,
      y0 + d,
      h - 20 - t,
      w / 2 - 20,
      y0 + d + 2,
      h - 20,
    );
    k.box(
      'glow-l',
      'screen',
      '#fff4c9',
      -w / 2 + 20,
      y0 + d,
      20,
      -w / 2 + 20 + t,
      y0 + d + 2,
      h - 20,
    );
    k.box(
      'glow-r',
      'screen',
      '#fff4c9',
      w / 2 - 20 - t,
      y0 + d,
      20,
      w / 2 - 20,
      y0 + d + 2,
      h - 20,
    );
    k.box('driver', 'matte', '#2a2b2e', -w * 0.12, y0 - 18, h * 0.4, w * 0.12, y0, h * 0.6);
    return;
  }
  if (kind === 'pivot') {
    for (const sz of [0.2, 0.8]) {
      k.box(
        `clip-l/${sz}`,
        'chrome',
        f,
        -w / 2 - 8,
        y0,
        h * sz - 12,
        -w / 2 + 6,
        y0 + d,
        h * sz + 12,
      );
      k.box(
        `clip-r/${sz}`,
        'chrome',
        f,
        w / 2 - 6,
        y0,
        h * sz - 12,
        w / 2 + 8,
        y0 + d,
        h * sz + 12,
      );
    }
    return;
  }
  // frameless: four clips
  for (const sx of [-1, 1])
    for (const sz of [0.12, 0.88])
      k.discY(
        `button/${sx}/${sz}`,
        'chrome',
        f,
        sx * (w / 2 - 30),
        h * sz,
        11,
        y0 + d,
        y0 + d + 6,
        12,
      );
};

/**
 * Wall sconces. `style`: `bar` (a vanity bar with `lights` shades on a plate), `candle` (a candle arm with a small shade), `swing`
 * (a swing arm with a drum shade), `industrial` (a caged bulb on a gooseneck), `picture` (a picture light on an arm), `lantern` (an
 * outdoor box lantern), `uplight` (a half-moon wall washer). `finish` as for shower ware.
 */
export const sconceWare: Model = (k, { w, d, h }, c, a) => {
  const style = a['style'] ?? 'bar';
  const f = fin(a, c.main);
  const y0 = -d / 2;
  const SHADE = '#f2efe6';
  if (style === 'bar') {
    const n = Math.max(1, Number(a['lights'] ?? 3));
    k.box('plate', 'metal', f, -w * 0.45, y0, h * 0.35, w * 0.45, y0 + 12, h * 0.55);
    k.box('bar', 'metal', f, -w / 2, y0 + 12, h * 0.4, w / 2, y0 + 32, h * 0.5);
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? 0 : -w / 2 + w * 0.12 + (i * (w * 0.76)) / (n - 1);
      k.disc(`socket/${i}`, 'metal', f, x, y0 + 40, 14, h * 0.45, h * 0.62, 12);
      k.disc(
        `shade/${i}`,
        'gloss',
        SHADE,
        x,
        y0 + 40,
        Math.min(w / (n * 2.4), 50),
        h * 0.55,
        h * 0.95,
        16,
      );
    }
    return;
  }
  if (style === 'candle') {
    k.box('plate', 'metal', f, -w * 0.3, y0, h * 0.2, w * 0.3, y0 + 10, h * 0.6);
    k.tube('arm', 'metal', f, v(0, y0 + 10, h * 0.4), v(0, y0 + d * 0.7, h * 0.4), 8, 10);
    k.disc('cup', 'metal', f, 0, y0 + d * 0.7, 18, h * 0.4, h * 0.46, 12);
    k.disc('candle', 'matte', '#f4efe2', 0, y0 + d * 0.7, 11, h * 0.46, h * 0.68, 12);
    k.disc('shade', 'gloss', SHADE, 0, y0 + d * 0.7, 30, h * 0.66, h * 0.92, 16);
    return;
  }
  if (style === 'swing') {
    k.box('plate', 'metal', f, -w * 0.18, y0, h * 0.4, w * 0.18, y0 + 12, h * 0.7);
    k.tube(
      'arm-a',
      'metal',
      f,
      v(0, y0 + 12, h * 0.55),
      v(w * 0.28, y0 + d * 0.35, h * 0.58),
      8,
      10,
    );
    k.tube(
      'arm-b',
      'metal',
      f,
      v(w * 0.28, y0 + d * 0.35, h * 0.58),
      v(w * 0.05, y0 + d * 0.78, h * 0.6),
      8,
      10,
    );
    k.disc(
      'shade',
      'gloss',
      SHADE,
      w * 0.05,
      y0 + d * 0.78,
      Math.min(w, d) * 0.22,
      h * 0.52,
      h * 0.98,
      18,
    );
    return;
  }
  if (style === 'industrial') {
    k.disc('back', 'metal', f, 0, y0 + 8, 40, h * 0.3, h * 0.36, 16);
    k.box('stem', 'metal', f, -8, y0, h * 0.3, 8, y0 + d * 0.5, h * 0.36);
    k.tube('goose', 'metal', f, v(0, y0 + d * 0.5, h * 0.33), v(0, y0 + d * 0.5, h * 0.62), 8, 10);
    k.disc('socket', 'metal', f, 0, y0 + d * 0.5, 22, h * 0.62, h * 0.7, 14);
    k.disc('bulb', 'glass', '#ffeeb0', 0, y0 + d * 0.5, 30, h * 0.7, h * 0.88, 16);
    for (let i = 0; i < 6; i++) {
      const t = (i / 6) * Math.PI * 2;
      k.tube(
        `cage/${i}`,
        'metal',
        f,
        v(Math.cos(t) * 36, y0 + d * 0.5 + Math.sin(t) * 36, h * 0.7),
        v(Math.cos(t) * 36, y0 + d * 0.5 + Math.sin(t) * 36, h * 0.9),
        2.5,
        6,
      );
    }
    return;
  }
  if (style === 'picture') {
    k.box('plate', 'metal', f, -14, y0, h * 0.2, 14, y0 + 10, h * 0.6);
    k.tube('arm', 'metal', f, v(0, y0 + 10, h * 0.5), v(0, y0 + d * 0.8, h * 0.45), 8, 10);
    k.box(
      'hood',
      'metal',
      f,
      -w / 2,
      y0 + d * 0.8 - 10,
      h * 0.4,
      w / 2,
      y0 + d * 0.8 + 20,
      h * 0.55,
    );
    k.box(
      'lens',
      'gloss',
      '#fff4c9',
      -w / 2 + 6,
      y0 + d * 0.8 - 8,
      h * 0.4 - 1,
      w / 2 - 6,
      y0 + d * 0.8 + 18,
      h * 0.4,
    );
    return;
  }
  if (style === 'lantern') {
    k.box('plate', 'metal', f, -w * 0.3, y0, h * 0.1, w * 0.3, y0 + 12, h * 0.9);
    k.box('top', 'metal', f, -w * 0.4, y0 + 12, h * 0.8, w * 0.4, y0 + d, h * 0.88);
    k.box('base', 'metal', f, -w * 0.4, y0 + 12, h * 0.12, w * 0.4, y0 + d, h * 0.2);
    for (const sx of [-1, 1])
      for (const sy of [0, 1])
        k.box(
          `post/${sx}/${sy}`,
          'metal',
          f,
          sx * w * 0.36 - 3,
          y0 + 12 + sy * (d - 18),
          h * 0.2,
          sx * w * 0.36 + 3,
          y0 + 18 + sy * (d - 18),
          h * 0.8,
        );
    k.box('glass', 'glass', '#f4ecc9', -w * 0.34, y0 + 18, h * 0.2, w * 0.34, y0 + d - 6, h * 0.8);
    k.tube('roof', 'metal', f, v(0, y0 + d / 2, h * 0.88), v(0, y0 + d / 2, h), 12, 10);
    return;
  }
  // uplight: a half-moon wall washer
  k.box('plate', 'metal', f, -w * 0.4, y0, h * 0.25, w * 0.4, y0 + 10, h * 0.75);
  k.box('shell', 'gloss', SHADE, -w / 2, y0 + 10, h * 0.1, w / 2, y0 + d, h * 0.9);
  k.box('rim', 'metal', f, -w / 2, y0 + 10, h * 0.9, w / 2, y0 + d, h * 0.93);
  k.box('rim-b', 'metal', f, -w / 2, y0 + 10, h * 0.07, w / 2, y0 + d, h * 0.1);
};
