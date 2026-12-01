import type { Model } from './appliances';
import { shade } from './kit';

const CHROME = '#d4d6d8';
const PVC = '#e8e4da';

/** A pool pump: a base, the motor (a drum with cooling fins, a fan cover and a terminal box) lying back along the pad, and in front the wet end: a volute with a clear-lidded strainer pot on top, the suction union and the discharge. */
export const poolPump: Model = (k, { w, d, h }, c) => {
  const blue = c.main;
  k.box('base', 'matte', '#555a60', -w * 0.45, -d / 2, 0, w * 0.45, d / 2, h * 0.06);
  // the motor: a horizontal drum, drawn as stacked slices
  const my = -d * 0.18;
  k.discY('motor', 'gloss', blue, 0, h * 0.42, h * 0.34, -d / 2 + 10, d * 0.05, 28);
  for (let i = 0; i < 7; i++)
    k.discY(
      'fin',
      'gloss',
      shade(blue, 0.85),
      0,
      h * 0.42,
      h * 0.36,
      -d / 2 + 40 + i * 30,
      -d / 2 + 52 + i * 30,
      28,
    );
  k.discY('fan-cover', 'metal', '#2b2b2d', 0, h * 0.42, h * 0.3, -d / 2, -d / 2 + 14, 24);
  k.box(
    'terminal-box',
    'matte',
    '#2b2b2d',
    -w * 0.12,
    my - 30,
    h * 0.42 + h * 0.3,
    w * 0.12,
    my + 50,
    h * 0.42 + h * 0.4,
  );
  // the wet end
  k.discY('volute', 'gloss', shade(blue, 1.05), 0, h * 0.42, h * 0.3, d * 0.05, d * 0.3, 28);
  k.discY('volute-face', 'gloss', blue, 0, h * 0.42, h * 0.22, d * 0.3, d * 0.36, 24);
  k.box('strainer-pot', 'gloss', blue, -w * 0.2, d * 0.02, h * 0.62, w * 0.2, d * 0.34, h * 0.88);
  k.box(
    'strainer-lid',
    'glass',
    '#cfe3ea',
    -w * 0.17,
    d * 0.05,
    h * 0.88,
    w * 0.17,
    d * 0.31,
    h * 0.96,
  );
  k.box('lid-nut', 'matte', blue, -w * 0.06, d * 0.14, h * 0.96, w * 0.06, d * 0.22, h);
  // suction union and discharge
  k.discY('suction', 'matte', PVC, 0, h * 0.42, 38, d * 0.36, d / 2, 18);
  k.disc('discharge', 'matte', PVC, w * 0.3, d * 0.16, 36, h * 0.3, h * 0.62, 18);
  k.disc('union', 'matte', shade(PVC, 0.9), w * 0.3, d * 0.16, 46, h * 0.52, h * 0.58, 18);
};

/** A cartridge filter: a tall tank with a clamp band and a domed lid, a pressure gauge and an air bleeder on top, on a base with a drain, with an inlet and outlet at the bottom. */
export const poolFilter: Model = (k, { w, d, h }, c) => {
  const r = Math.min(w, d) / 2;
  k.disc('base', 'matte', '#555a60', 0, 0, r * 0.95, 0, h * 0.05, 28);
  k.disc('tank', 'gloss', c.main, 0, 0, r * 0.9, h * 0.05, h * 0.78, 32);
  k.disc('band', 'metal', '#2b2b2d', 0, 0, r * 0.95, h * 0.74, h * 0.8, 32);
  k.disc('lid', 'gloss', shade(c.main, 1.08), 0, 0, r * 0.82, h * 0.8, h * 0.92, 28);
  k.disc('dome', 'gloss', shade(c.main, 1.12), 0, 0, r * 0.5, h * 0.92, h * 0.97, 24);
  k.disc('bleeder', 'chrome', CHROME, 0, 0, 14, h * 0.97, h, 10);
  k.discY('gauge', 'matte', '#f2f2ee', r * 0.35, h * 0.9, 24, r * 0.5, r * 0.5 + 10, 16);
  k.disc('gauge-stem', 'chrome', CHROME, r * 0.35, r * 0.3, 8, h * 0.9, h * 0.92, 8);
  k.discY('inlet', 'matte', PVC, -r * 0.4, h * 0.16, 34, r * 0.8, d / 2, 16);
  k.discY('outlet', 'matte', PVC, r * 0.4, h * 0.16, 34, r * 0.8, d / 2, 16);
  k.discY('drain-plug', 'matte', '#2b2b2d', 0, h * 0.09, 16, r * 0.88, d / 2, 12);
};

/** A gas heater: a cabinet with louvres and a display on the front, a flue collar on top, and the water connections and gas line at the back. */
export const poolHeater: Model = (k, { w, d, h }, c) => {
  k.box('cabinet', 'satin', c.main, -w / 2, -d / 2, h * 0.06, w / 2, d / 2, h * 0.88);
  k.box('base', 'matte', '#555a60', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.06);
  k.box('top', 'satin', shade(c.main, 0.85), -w / 2, -d / 2, h * 0.88, w / 2, d / 2, h * 0.92);
  for (let i = 0; i < 8; i++)
    k.box(
      'louvre',
      'matte',
      '#2b2b2d',
      -w * 0.38,
      d / 2,
      h * 0.14 + i * 28,
      w * 0.38,
      d / 2 + 4,
      h * 0.14 + i * 28 + 12,
    );
  k.box('panel', 'screen', '#0d1114', -w * 0.25, d / 2, h * 0.62, w * 0.25, d / 2 + 3, h * 0.82);
  k.discY('led', 'matte', '#7fe0a0', w * 0.32, h * 0.7, 8, d / 2, d / 2 + 3, 8);
  k.disc('flue', 'metal', '#8a8a88', 0, 0, Math.min(w, d) * 0.22, h * 0.92, h, 20);
  k.disc('water-in', 'matte', PVC, -w * 0.3, -d * 0.35, 30, h * 0.1, h * 0.3, 14);
  k.disc('water-out', 'matte', PVC, w * 0.3, -d * 0.35, 30, h * 0.1, h * 0.3, 14);
  k.disc('gas', 'metal', '#c8a951', 0, -d * 0.4, 14, h * 0.06, h * 0.26, 10);
};

/** An underwater light: a stainless face ring on the wall niche with a domed lens, a bulb glow and the screws that hold it. `kind=halo` draws it lit. */
export const poolLight: Model = (k, { w, h }, c) => {
  // the wall is behind (-y); the lens faces +y into the water
  const r = Math.min(w, h) / 2;
  k.box(
    'niche',
    'matte',
    '#555a60',
    -r * 0.82,
    -r * 1.0,
    h / 2 - r * 0.82,
    r * 0.82,
    -r * 0.25,
    h / 2 + r * 0.82,
  );
  k.discY('face-ring', 'chrome', CHROME, 0, h / 2, r, -r * 0.25, r * 0.1, 32);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    k.discY(
      'screw',
      'metal',
      '#8a8a88',
      Math.cos(a) * r * 0.84,
      h / 2 + Math.sin(a) * r * 0.84,
      6,
      r * 0.1,
      r * 0.17,
      6,
    );
  }
  k.discY('lens', 'glass', '#dff3ff', 0, h / 2, r * 0.72, r * 0.1, r * 0.2, 28);
  k.discY('led', 'matte', c.main, 0, h / 2, r * 0.42, r * 0.2, r * 0.26, 20);
};

/** A skimmer: the box set in the wall (a throat opening at the water level with a hinged weir across it, a basket inside and the equalizer and suction outlets underneath) and the round or square lid that closes it in the deck. */
export const poolSkimmer: Model = (k, { w, d, h }, c) => {
  const body = c.main;
  // the body, wall at -y, throat opening toward +y (the water)
  k.box('body', 'matte', shade(body, 0.92), -w * 0.42, -d / 2, 0, w * 0.42, d * 0.28, h * 0.8);
  k.box('throat', 'matte', body, -w / 2, d * 0.02, h * 0.34, w / 2, d / 2, h * 0.72);
  k.box(
    'throat-hole',
    'matte',
    '#2b2b2d',
    -w * 0.42,
    d * 0.1,
    h * 0.38,
    w * 0.42,
    d / 2 - 6,
    h * 0.66,
  );
  k.box('weir', 'matte', '#cfe3ea', -w * 0.4, d / 2 - 14, h * 0.4, w * 0.4, d / 2 - 8, h * 0.62);
  k.box('basket', 'matte', '#3a3a3a', -w * 0.28, -d * 0.35, h * 0.28, w * 0.28, d * 0.05, h * 0.78);
  // the lid in the deck above the body
  k.disc('collar', 'matte', shade(body, 1.05), 0, -d * 0.2, w * 0.3, h * 0.8, h * 0.9, 24);
  k.disc('lid', 'matte', shade(body, 1.12), 0, -d * 0.2, w * 0.27, h * 0.9, h, 24);
  // the pipes out of the bottom
  k.disc('suction', 'matte', PVC, -w * 0.12, -d * 0.2, 28, 0, h * 0.3, 14);
  k.disc('equalizer', 'matte', PVC, w * 0.2, -d * 0.2, 20, 0, h * 0.3, 14);
};

/** A return fitting (eyeball): a round wall plate with a ball and a nozzle that turns. */
export const poolReturn: Model = (k, { w, h }, c) => {
  const r = Math.min(w, h) / 2;
  k.discY('plate', 'matte', shade(c.main, 1.1), 0, h / 2, r, -r * 0.2, r * 0.1, 20);
  k.discY('socket', 'matte', shade(c.main, 0.85), 0, h / 2, r * 0.72, r * 0.1, r * 0.2, 18);
  k.discY('ball', 'matte', c.main, 0, h / 2, r * 0.62, r * 0.2, r * 0.5, 16);
  k.discY('bore', 'matte', '#1f1f1f', 0, h / 2, r * 0.18, r * 0.8, r * 0.82, 10);
  k.discY('nozzle', 'matte', '#2b2b2d', 0, h / 2, r * 0.3, r * 0.5, r * 0.8, 12);
};

/** A main drain: a square anti-entrapment cover with slots over a sump. */
export const poolDrain: Model = (k, { w, d, h }, c) => {
  k.box('sump', 'matte', '#555a60', -w * 0.4, -d * 0.4, 0, w * 0.4, d * 0.4, h * 0.5);
  k.box('frame', 'matte', shade(c.main, 0.9), -w / 2, -d / 2, h * 0.5, w / 2, d / 2, h);
  for (let i = 0; i < 6; i++)
    k.box(
      'slot',
      'matte',
      '#2b2b2d',
      -w * 0.4 + i * ((w * 0.8) / 5) - 6,
      -d * 0.38,
      h,
      -w * 0.4 + i * ((w * 0.8) / 5) + 6,
      d * 0.38,
      h + 0,
    );
  k.box('cover', 'matte', c.main, -w * 0.42, -d * 0.42, h * 0.75, w * 0.42, d * 0.42, h);
  for (let i = 1; i < 6; i++)
    k.box(
      'rib',
      'matte',
      shade(c.main, 0.75),
      -w * 0.42 + i * ((w * 0.84) / 6) - 4,
      -d * 0.4,
      h * 0.72,
      -w * 0.42 + i * ((w * 0.84) / 6) + 4,
      d * 0.4,
      h * 0.78,
    );
};

/** A pool ladder: two bent stainless rails with their deck flanges and steps between them, and the handgrips curving up over the coping. */
export const poolLadder: Model = (k, { w, d, h }, c) => {
  const steps = 3;
  const rx = w / 2 - 20;
  for (const sx of [-1, 1]) {
    k.disc('flange', 'chrome', CHROME, sx * rx, -d * 0.35, 50, 0, 14, 16);
    k.bar(
      'post',
      'chrome',
      c.main,
      { x: sx * rx, y: -d * 0.35, z: 14 },
      { x: sx * rx, y: -d * 0.35, z: h * 0.7 },
      38,
      38,
    );
    k.bar(
      'curve',
      'chrome',
      c.main,
      { x: sx * rx, y: -d * 0.35, z: h * 0.7 },
      { x: sx * rx, y: -d * 0.12, z: h * 0.95 },
      38,
      38,
    );
    k.bar(
      'drop',
      'chrome',
      c.main,
      { x: sx * rx, y: -d * 0.12, z: h * 0.95 },
      { x: sx * rx, y: d * 0.3, z: h * 0.35 },
      38,
      38,
    );
    k.bar(
      'rail',
      'chrome',
      c.main,
      { x: sx * rx, y: d * 0.3, z: h * 0.35 },
      { x: sx * rx, y: d * 0.45, z: 40 },
      38,
      38,
    );
  }
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const y = d * 0.3 + d * 0.15 * t;
    const z = h * 0.35 - (h * 0.35 - 80) * t;
    k.box('step', 'chrome', shade(c.main, 0.9), -rx, y - 40, z - 10, rx, y + 40, z + 10);
    k.box('tread', 'rubber', '#2b2b2d', -rx + 20, y - 36, z + 10, rx - 20, y + 36, z + 14);
  }
};

/** A pool light transformer: a weatherproof box with a hinged cover, a mounting foot, and the cords out of the bottom. */
export const poolTransformer: Model = (k, { w, d, h }, c) => {
  k.box('foot', 'metal', '#555a60', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.08);
  k.box('box', 'gloss', c.main, -w * 0.45, -d * 0.45, h * 0.08, w * 0.45, d * 0.45, h * 0.92);
  k.box(
    'cover',
    'gloss',
    shade(c.main, 1.08),
    -w * 0.47,
    -d * 0.47,
    h * 0.92,
    w * 0.47,
    d * 0.47,
    h,
  );
  k.box('latch', 'metal', '#2b2b2d', -w * 0.08, d * 0.45, h * 0.6, w * 0.08, d * 0.5, h * 0.78);
  for (const x of [-0.25, 0, 0.25]) k.disc('cord', 'rubber', '#222222', x * w, 0, 8, 0, h * 0.1, 8);
};
