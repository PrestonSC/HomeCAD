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
  white: '#f2f0ea',
  iron: '#3a3632',
  wood: '#a9835a',
};
const fin = (a: Readonly<Record<string, string>>, dflt: string): string =>
  FINISH[a['finish'] ?? ''] ?? dflt;
const GLOW = '#fff2c8';
const GLASS = '#e9eef0';

/**
 * Ceiling lights that hang or sit on the ceiling (the ceiling is the top, z = h; the canopy touches it).
 * `kind`: `chandelier` with `style` tiered, candle, drum, linear, orb (sputnik), crystal, wagon or globes; `pendant` with `style` dome,
 * globe, cone, glass, mini, linear (three on a bar), lantern or basket; `flush` with `style` disc, bowl, square, cage, ring or
 * mushroom; `semiflush` with `style` bowl, drum or cage. `finish` is chrome, nickel, black, brass, bronze, white, iron or wood.
 */
export const lightWare: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'chandelier';
  const style = a['style'] ?? 'tiered';
  const f = fin(a, c.main);
  const r = Math.min(w, d) / 2;
  const canopy = (z: number, rr = 55): void => {
    k.disc('canopy', 'metal', f, 0, 0, rr, z - 24, z, 20);
  };
  const bulbRing = (n: number, ringR: number, z: number, bulb: number, tall = 70): void => {
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const x = Math.cos(t) * ringR;
      const y = Math.sin(t) * ringR;
      k.disc(`socket/${z.toFixed(0)}.${i}`, 'metal', f, x, y, 14, z, z + 40, 10);
      k.disc(`bulb/${z.toFixed(0)}.${i}`, 'gloss', GLOW, x, y, bulb, z + 40, z + 40 + tall, 10);
    }
  };
  if (kind === 'flush') {
    const t = Math.min(h, 120);
    if (style === 'square') {
      k.box('base', 'metal', f, -r, -r, t - 14, r, r, t);
      k.box('diffuser', 'gloss', GLASS, -r + 10, -r + 10, 0, r - 10, r - 10, t - 14);
      k.box('rim', 'metal', f, -r, -r, 0, r, r, 10);
    } else if (style === 'cage') {
      k.disc('base', 'metal', f, 0, 0, r, t - 14, t, 20);
      k.disc('lamp', 'gloss', GLOW, 0, 0, r * 0.45, t * 0.3, t - 14, 14);
      for (let i = 0; i < 8; i++) {
        const q = (i / 8) * Math.PI * 2;
        k.tube(
          `cage/${i}`,
          'metal',
          f,
          v(Math.cos(q) * r * 0.9, Math.sin(q) * r * 0.9, t - 14),
          v(Math.cos(q) * r * 0.9, Math.sin(q) * r * 0.9, 0),
          3,
          6,
        );
      }
      k.disc('cage-ring', 'metal', f, 0, 0, r, 0, 8, 20);
    } else if (style === 'ring') {
      k.disc('base', 'metal', f, 0, 0, r, t - 10, t, 24);
      k.disc('ring', 'gloss', GLOW, 0, 0, r * 0.92, 0, t - 10, 24);
      k.disc('centre', 'metal', f, 0, 0, r * 0.4, 0, t - 8, 16);
    } else if (style === 'mushroom') {
      k.disc('base', 'metal', f, 0, 0, r * 0.4, t - 20, t, 16);
      k.disc('dome', 'gloss', GLASS, 0, 0, r, t * 0.35, t - 20, 24);
      k.disc('dome-top', 'gloss', GLASS, 0, 0, r * 0.65, t * 0.15, t * 0.35, 24);
    } else if (style === 'bowl') {
      k.disc('base', 'metal', f, 0, 0, r, t - 12, t, 24);
      k.disc('bowl', 'gloss', GLASS, 0, 0, r - 8, t * 0.4, t - 12, 24);
      k.disc('bowl-low', 'gloss', GLASS, 0, 0, r * 0.7, 0, t * 0.4, 24);
    } else {
      k.disc('base', 'metal', f, 0, 0, r, t - 14, t, 28);
      k.disc('diffuser', 'gloss', GLASS, 0, 0, r - 12, 0, t - 14, 28);
      k.disc('rim', 'metal', f, 0, 0, r, 0, 10, 28);
    }
    return;
  }
  if (kind === 'semiflush') {
    canopy(h, 60);
    k.disc('stem', 'metal', f, 0, 0, 12, h * 0.6, h - 24, 10);
    if (style === 'cage') {
      k.disc('top', 'metal', f, 0, 0, r, h * 0.55, h * 0.6, 24);
      k.disc('lamp', 'gloss', GLOW, 0, 0, r * 0.4, h * 0.15, h * 0.55, 14);
      k.disc('bottom', 'metal', f, 0, 0, r, 0, h * 0.1, 24);
    } else if (style === 'drum') {
      k.disc('top', 'metal', f, 0, 0, r, h * 0.55, h * 0.6, 28);
      k.disc('shade', 'fabric', '#efe9dc', 0, 0, r - 4, h * 0.1, h * 0.55, 28);
      k.disc('bottom', 'metal', f, 0, 0, r, 0, h * 0.1, 28);
    } else {
      k.disc('top', 'metal', f, 0, 0, r * 0.5, h * 0.5, h * 0.6, 20);
      k.disc('bowl', 'gloss', GLASS, 0, 0, r, h * 0.2, h * 0.5, 28);
      k.disc('bowl-low', 'gloss', GLASS, 0, 0, r * 0.6, 0, h * 0.2, 28);
    }
    return;
  }
  if (kind === 'pendant') {
    const drop = h * 0.55;
    const hang = (x: number, rr: number, shadeH: number): void => {
      k.tube(`cord/${x.toFixed(0)}`, 'metal', '#222222', v(x, 0, h - 24), v(x, 0, shadeH), 4, 6);
      if (style === 'globe') {
        k.disc(`globe/${x.toFixed(0)}`, 'gloss', GLASS, x, 0, rr, shadeH - rr * 2, shadeH, 20);
        k.disc(
          `lamp/${x.toFixed(0)}`,
          'gloss',
          GLOW,
          x,
          0,
          rr * 0.35,
          shadeH - rr * 1.4,
          shadeH - rr * 0.6,
          12,
        );
      } else if (style === 'cone') {
        k.disc(
          `cone-top/${x.toFixed(0)}`,
          'metal',
          f,
          x,
          0,
          rr * 0.3,
          shadeH - rr * 0.6,
          shadeH,
          14,
        );
        k.disc(
          `cone/${x.toFixed(0)}`,
          'metal',
          f,
          x,
          0,
          rr,
          shadeH - rr * 1.3,
          shadeH - rr * 0.6,
          20,
        );
        k.disc(
          `lamp/${x.toFixed(0)}`,
          'gloss',
          GLOW,
          x,
          0,
          rr * 0.4,
          shadeH - rr * 1.3,
          shadeH - rr * 0.9,
          12,
        );
      } else if (style === 'glass' || style === 'mini') {
        k.disc(`cap/${x.toFixed(0)}`, 'metal', f, x, 0, rr * 0.3, shadeH - 30, shadeH, 12);
        k.disc(
          `glass/${x.toFixed(0)}`,
          'glass',
          '#cfe3e8',
          x,
          0,
          rr,
          shadeH - rr * 2,
          shadeH - 30,
          16,
        );
        k.disc(
          `lamp/${x.toFixed(0)}`,
          'gloss',
          GLOW,
          x,
          0,
          rr * 0.3,
          shadeH - rr * 1.6,
          shadeH - rr * 0.6,
          10,
        );
      } else if (style === 'lantern') {
        k.disc(`top/${x.toFixed(0)}`, 'metal', f, x, 0, rr, shadeH - 30, shadeH, 6);
        k.disc(
          `glass/${x.toFixed(0)}`,
          'glass',
          '#cfe3e8',
          x,
          0,
          rr * 0.9,
          shadeH - rr * 2.4,
          shadeH - 30,
          6,
        );
        k.disc(
          `foot/${x.toFixed(0)}`,
          'metal',
          f,
          x,
          0,
          rr * 0.9,
          shadeH - rr * 2.4 - 20,
          shadeH - rr * 2.4,
          6,
        );
      } else if (style === 'basket') {
        k.disc(`cap/${x.toFixed(0)}`, 'metal', f, x, 0, rr * 0.3, shadeH - 30, shadeH, 12);
        for (let i = 0; i < 6; i++) {
          const q = (i / 6) * Math.PI * 2;
          k.tube(
            `rib/${x.toFixed(0)}.${i}`,
            'wood',
            f,
            v(x + Math.cos(q) * rr * 0.2, Math.sin(q) * rr * 0.2, shadeH - 30),
            v(x + Math.cos(q) * rr, Math.sin(q) * rr, shadeH - rr * 1.5),
            5,
            6,
          );
        }
        k.disc(
          `ring/${x.toFixed(0)}`,
          'wood',
          f,
          x,
          0,
          rr,
          shadeH - rr * 1.5 - 8,
          shadeH - rr * 1.5,
          18,
        );
      } else {
        k.disc(`dome/${x.toFixed(0)}`, 'metal', f, x, 0, rr, shadeH - rr * 0.9, shadeH - 30, 24);
        k.disc(`dome-top/${x.toFixed(0)}`, 'metal', f, x, 0, rr * 0.4, shadeH - 30, shadeH, 12);
        k.disc(
          `lamp/${x.toFixed(0)}`,
          'gloss',
          GLOW,
          x,
          0,
          rr * 0.3,
          shadeH - rr * 1.0,
          shadeH - rr * 0.8,
          10,
        );
      }
    };
    canopy(h, style === 'linear' ? 40 : 55);
    if (style === 'linear') {
      const bar = w * 0.9;
      k.box('bar', 'metal', f, -bar / 2, -20, drop + 40, bar / 2, 20, drop + 70);
      for (const x of [-bar * 0.38, 0, bar * 0.38]) hang(x, Math.min(w * 0.12, 90), drop + 40);
      k.tube('stem-l', 'metal', f, v(-bar * 0.3, 0, h - 24), v(-bar * 0.3, 0, drop + 70), 4, 6);
      k.tube('stem-r', 'metal', f, v(bar * 0.3, 0, h - 24), v(bar * 0.3, 0, drop + 70), 4, 6);
    } else hang(0, r, drop + r);
    return;
  }
  // chandeliers
  canopy(h, 70);
  const top = h - 24;
  if (style === 'orb') {
    const body = h * 0.45;
    k.tube('rod', 'metal', f, v(0, 0, top), v(0, 0, body + 80), 8, 8);
    k.disc('hub', 'metal', f, 0, 0, 70, body - 70, body + 70, 16);
    for (let i = 0; i < 10; i++) {
      const th = (i / 10) * Math.PI * 2;
      const el = i % 2 ? 0.55 : -0.45;
      const x = Math.cos(th) * r * 0.95;
      const y = Math.sin(th) * r * 0.95;
      const zz = body + Math.sin(el) * r * 0.55;
      k.tube(`arm/${i}`, 'metal', f, v(0, 0, body), v(x, y, zz), 4, 6);
      k.disc(`bulb/${i}`, 'gloss', GLOW, x, y, 28, zz - 28, zz + 28, 10);
    }
    return;
  }
  if (style === 'linear') {
    const bar = w * 0.92;
    for (const s of [-1, 1])
      k.tube(
        `chain/${s}`,
        'metal',
        f,
        v(s * bar * 0.35, 0, top),
        v(s * bar * 0.35, 0, h * 0.55),
        4,
        6,
      );
    k.box('bar', 'metal', f, -bar / 2, -25, h * 0.5, bar / 2, 25, h * 0.55);
    for (let i = 0; i < 6; i++) {
      const x = -bar / 2 + 60 + (i * (bar - 120)) / 5;
      k.tube(`drop/${i}`, 'metal', f, v(x, 0, h * 0.5), v(x, 0, h * 0.28 + (i % 2) * 80), 3, 6);
      k.disc(
        `bulb/${i}`,
        'gloss',
        GLOW,
        x,
        0,
        34,
        h * 0.14 + (i % 2) * 80,
        h * 0.28 + (i % 2) * 80,
        12,
      );
    }
    return;
  }
  if (style === 'drum') {
    k.tube('chain-a', 'metal', f, v(-60, 0, top), v(-r * 0.4, 0, h * 0.62), 3, 6);
    k.tube('chain-b', 'metal', f, v(60, 0, top), v(r * 0.4, 0, h * 0.62), 3, 6);
    k.disc('shade-top', 'metal', f, 0, 0, r, h * 0.6, h * 0.64, 32);
    k.disc('shade', 'fabric', '#efe9dc', 0, 0, r - 4, h * 0.12, h * 0.6, 32);
    k.disc('shade-bottom', 'metal', f, 0, 0, r, h * 0.08, h * 0.12, 32);
    return;
  }
  if (style === 'crystal') {
    k.tube('rod', 'metal', f, v(0, 0, top), v(0, 0, h * 0.5), 9, 8);
    for (const [rr, z0] of [
      [r * 0.35, h * 0.62],
      [r * 0.7, h * 0.42],
      [r, h * 0.22],
    ] as const) {
      k.disc(`tier/${z0.toFixed(0)}`, 'glass', '#dfeef2', 0, 0, rr, z0, z0 + 24, 24);
      bulbRing(Math.max(4, Math.round(rr / 40)), rr * 0.9, z0 + 24, 14, 50);
      for (let i = 0; i < 14; i++) {
        const q = (i / 14) * Math.PI * 2;
        k.tube(
          `drop/${z0.toFixed(0)}.${i}`,
          'glass',
          '#dfeef2',
          v(Math.cos(q) * rr, Math.sin(q) * rr, z0),
          v(Math.cos(q) * rr, Math.sin(q) * rr, z0 - 70),
          6,
          6,
        );
      }
    }
    k.disc('finial', 'glass', '#dfeef2', 0, 0, 24, h * 0.1, h * 0.22, 10);
    return;
  }
  if (style === 'wagon') {
    k.tube('chain-a', 'metal', f, v(-r * 0.5, 0, top), v(-r * 0.7, 0, h * 0.4), 4, 6);
    k.tube('chain-b', 'metal', f, v(r * 0.5, 0, top), v(r * 0.7, 0, h * 0.4), 4, 6);
    k.disc('ring', 'metal', f, 0, 0, r, h * 0.3, h * 0.38, 32);
    k.disc('ring-in', 'metal', shade(f, 0.9), 0, 0, r - 14, h * 0.29, h * 0.39, 32);
    for (let i = 0; i < 4; i++) {
      const q = (i / 4) * Math.PI;
      k.tube(
        `spoke/${i}`,
        'metal',
        f,
        v(Math.cos(q) * r, Math.sin(q) * r, h * 0.34),
        v(-Math.cos(q) * r, -Math.sin(q) * r, h * 0.34),
        5,
        6,
      );
    }
    bulbRing(8, r - 30, h * 0.38, 12, 90);
    return;
  }
  if (style === 'globes') {
    k.tube('rod', 'metal', f, v(0, 0, top), v(0, 0, h * 0.62), 6, 8);
    k.disc('hub', 'metal', f, 0, 0, 50, h * 0.58, h * 0.66, 12);
    for (let i = 0; i < 5; i++) {
      const q = (i / 5) * Math.PI * 2;
      const x = Math.cos(q) * r * 0.62;
      const y = Math.sin(q) * r * 0.62;
      const z1 = h * (0.3 + (i % 3) * 0.08);
      k.tube(`wire/${i}`, 'metal', f, v(0, 0, h * 0.62), v(x, y, z1 + 110), 3, 6);
      k.disc(`globe/${i}`, 'gloss', GLASS, x, y, 85, z1 - 60, z1 + 110, 16);
    }
    return;
  }
  if (style === 'candle') {
    k.tube('rod', 'metal', f, v(0, 0, top), v(0, 0, h * 0.5), 9, 8);
    k.disc('body', 'metal', f, 0, 0, 40, h * 0.38, h * 0.55, 14);
    for (let i = 0; i < 8; i++) {
      const q = (i / 8) * Math.PI * 2;
      const x = Math.cos(q) * r * 0.9;
      const y = Math.sin(q) * r * 0.9;
      k.tube(`arm/${i}`, 'metal', f, v(0, 0, h * 0.44), v(x, y, h * 0.4), 6, 8);
      k.disc(`cup/${i}`, 'metal', f, x, y, 18, h * 0.4, h * 0.4 + 24, 10);
      k.disc(`candle/${i}`, 'matte', '#f4efe2', x, y, 11, h * 0.4 + 24, h * 0.4 + 100, 10);
      k.disc(`flame/${i}`, 'gloss', GLOW, x, y, 10, h * 0.4 + 100, h * 0.4 + 135, 8);
    }
    k.disc('finial', 'metal', f, 0, 0, 14, h * 0.3, h * 0.38, 10);
    return;
  }
  // tiered: two rings of candle arms on a stem
  k.tube('rod', 'metal', f, v(0, 0, top), v(0, 0, h * 0.2), 8, 8);
  for (const [rr, z0] of [
    [r * 0.5, h * 0.55],
    [r * 0.95, h * 0.32],
  ] as const) {
    k.disc(`ring/${z0.toFixed(0)}`, 'metal', f, 0, 0, rr, z0 - 8, z0, 28);
    k.disc(`ring-in/${z0.toFixed(0)}`, 'metal', f, 0, 0, rr - 14, z0 - 10, z0 + 2, 28);
    bulbRing(Math.max(5, Math.round(rr / 45)), rr - 8, z0, 12, 80);
  }
  k.disc('finial', 'metal', f, 0, 0, 20, 0, h * 0.2, 12);
};

/**
 * Lights for outside. (Floor, deck or ground at z = 0.) `kind`: `post` (a lamp post with a lantern head), `bollard`, `spike` (a ground
 * spot on a stake), `step` (a small step or wall light), `deck` (a recessed puck), `string` (a catenary of bulbs between two points,
 * its length `w`), `flood` (twin heads on a bar, with `motion=1` a sensor), `well` (an in-ground uplight), `hanging` (a lantern on a
 * hook), `tiki` (a torch on a pole), `solar` (a path light with a solar cap), `wash` (a wall-grazing strip).
 */
export const yardLight: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'post';
  const f = fin(a, c.main);
  const r = Math.min(w, d) / 2;
  if (kind === 'post') {
    k.disc('base', 'metal', f, 0, 0, r * 0.7, 0, h * 0.12, 8);
    k.disc('pole', 'metal', f, 0, 0, r * 0.22, h * 0.12, h * 0.8, 10);
    k.disc('collar', 'metal', f, 0, 0, r * 0.4, h * 0.78, h * 0.82, 8);
    k.disc('glass', 'glass', '#dfe9ea', 0, 0, r * 0.72, h * 0.82, h * 0.95, 6);
    k.disc('lamp', 'gloss', GLOW, 0, 0, r * 0.25, h * 0.84, h * 0.93, 8);
    k.disc('cap', 'metal', f, 0, 0, r * 0.85, h * 0.95, h, 6);
    return;
  }
  if (kind === 'bollard') {
    k.disc('base', 'metal', f, 0, 0, r, 0, h * 0.06, 16);
    k.disc('post', 'metal', f, 0, 0, r * 0.85, h * 0.06, h * 0.9, 16);
    k.disc('louvre', 'gloss', GLOW, 0, 0, r * 0.88, h * 0.7, h * 0.76, 16);
    k.disc('cap', 'metal', f, 0, 0, r * 0.9, h * 0.9, h, 16);
    return;
  }
  if (kind === 'spike') {
    k.tube('stake', 'metal', f, v(0, 0, 0), v(0, 0, h * 0.45), 8, 8);
    k.disc('neck', 'metal', f, 0, 0, 14, h * 0.4, h * 0.55, 8);
    k.disc('head', 'metal', f, 0, 0, r, h * 0.55, h * 0.95, 14);
    k.disc('lens', 'gloss', GLOW, 0, 0, r * 0.8, h * 0.95, h, 14);
    return;
  }
  if (kind === 'well') {
    k.disc('ring', 'metal', f, 0, 0, r, 0, h * 0.4, 18);
    k.disc('lens', 'gloss', GLOW, 0, 0, r * 0.75, h * 0.4, h * 0.7, 18);
    k.disc('grate', 'metal', shade(f, 0.8), 0, 0, r * 0.9, h * 0.7, h, 18);
    return;
  }
  if (kind === 'deck') {
    k.disc('can', 'metal', f, 0, 0, r, 0, h * 0.6, 16);
    k.disc('face', 'metal', f, 0, 0, r, h * 0.6, h, 16);
    k.disc('lens', 'gloss', GLOW, 0, 0, r * 0.55, h, h + 4, 14);
    return;
  }
  if (kind === 'step') {
    k.box('back', 'metal', f, -w / 2, -d / 2, 0, w / 2, -d / 2 + 14, h);
    k.box('hood', 'metal', f, -w / 2, -d / 2, h * 0.7, w / 2, d / 2, h);
    k.box('lens', 'gloss', GLOW, -w / 2 + 10, -d / 2 + 14, h * 0.4, w / 2 - 10, d / 2 - 8, h * 0.7);
    return;
  }
  if (kind === 'string') {
    const n = 12;
    const sag = h - 130;
    let last = v(-w / 2, 0, h);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const p = v(-w / 2 + w * t, 0, h - sag * 4 * t * (1 - t));
      k.tube(`wire/${i}`, 'rubber', '#222222', last, p, 2.5, 5);
      if (i < n) {
        k.disc(`socket/${i}`, 'rubber', '#222222', p.x, 0, 8, p.z - 24, p.z, 6);
        k.disc(`bulb/${i}`, 'gloss', GLOW, p.x, 0, 22, p.z - 80, p.z - 24, 10);
      }
      last = p;
    }
    return;
  }
  if (kind === 'flood') {
    k.box('plate', 'metal', f, -w * 0.2, -d / 2, h * 0.35, w * 0.2, -d / 2 + 20, h * 0.65);
    k.tube(
      'bar',
      'metal',
      f,
      v(-w * 0.4, -d / 2 + 30, h * 0.5),
      v(w * 0.4, -d / 2 + 30, h * 0.5),
      9,
      8,
    );
    for (const s of [-1, 1]) {
      k.box(
        `head/${s}`,
        'metal',
        f,
        s * w * 0.4 - 60,
        -d / 2 + 10,
        h * 0.2,
        s * w * 0.4 + 60,
        -d / 2 + 140,
        h * 0.75,
      );
      k.box(
        `lens/${s}`,
        'gloss',
        GLOW,
        s * w * 0.4 - 50,
        -d / 2 + 140,
        h * 0.25,
        s * w * 0.4 + 50,
        -d / 2 + 144,
        h * 0.7,
      );
    }
    if (a['motion'] === '1')
      k.disc('sensor', 'gloss', '#f0f0ea', 0, -d / 2 + 60, 45, h * 0.5, h * 0.85, 14);
    return;
  }
  if (kind === 'hanging') {
    k.tube('hook', 'metal', f, v(0, 0, h), v(0, 0, h * 0.8), 4, 6);
    k.disc('top', 'metal', f, 0, 0, r, h * 0.72, h * 0.8, 6);
    k.disc('glass', 'glass', '#dfe9ea', 0, 0, r * 0.85, h * 0.2, h * 0.72, 6);
    k.disc('lamp', 'gloss', GLOW, 0, 0, r * 0.25, h * 0.3, h * 0.6, 10);
    k.disc('base', 'metal', f, 0, 0, r * 0.9, h * 0.12, h * 0.2, 6);
    return;
  }
  if (kind === 'tiki') {
    k.disc('pole', 'wood', '#8a6a45', 0, 0, 16, 0, h * 0.85, 10);
    k.disc('cup', 'metal', f, 0, 0, r * 0.7, h * 0.82, h * 0.9, 12);
    k.disc('wick', 'matte', '#d8cfb8', 0, 0, 10, h * 0.9, h * 0.94, 8);
    k.disc('flame', 'gloss', '#ffb347', 0, 0, 22, h * 0.94, h, 8);
    return;
  }
  if (kind === 'wash') {
    k.box('bar', 'metal', f, -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.box('lens', 'gloss', GLOW, -w / 2 + 10, d / 2 - 4, h * 0.2, w / 2 - 10, d / 2, h * 0.8);
    k.box('cap', 'metal', f, -w / 2, -d / 2, h, w / 2, d / 2, h + 1);
    return;
  }
  // solar path light
  k.tube('stake', 'metal', f, v(0, 0, 0), v(0, 0, h * 0.45), 6, 8);
  k.disc('stem', 'metal', f, 0, 0, 10, h * 0.4, h * 0.7, 8);
  k.disc('glass', 'glass', '#e0ece8', 0, 0, r * 0.8, h * 0.7, h * 0.92, 10);
  k.disc('solar', 'screen', '#1f2a3a', 0, 0, r * 0.9, h * 0.92, h, 10);
};

/**
 * Smoke, carbon monoxide, heat and gas alarms. `kind`: `smoke`, `co`, `combo`, `heat`, `gas`; `mount` is `ceiling` (default) or
 * `plug` (a plug-in alarm that sits on a receptacle: size is its body); `tech` is `photo`, `ion` or `dual` (printed on the face);
 * `smart=1` adds a ring light and a hush button. The front is +y for plug-in alarms; ceiling ones hang from the ceiling at z = h.
 */
export const alarmWare: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'smoke';
  const plug = a['mount'] === 'plug';
  const led =
    kind === 'co'
      ? '#2f8fd6'
      : kind === 'gas'
        ? '#e2a21a'
        : kind === 'heat'
          ? '#e87a1c'
          : '#c23a2a';
  if (plug) {
    k.box('body', 'matte', '#f0f0ec', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.box('face', 'matte', '#e4e4de', -w / 2 + 8, d / 2, h * 0.12, w / 2 - 8, d / 2 + 2, h * 0.88);
    k.box(
      'display',
      'screen',
      '#10161a',
      -w * 0.25,
      d / 2 + 2,
      h * 0.55,
      w * 0.25,
      d / 2 + 3,
      h * 0.78,
    );
    k.disc('led', 'gloss', led, w * 0.32, d / 2 + 2, 4, h * 0.2, h * 0.28, 6);
    return;
  }
  const r = w / 2;
  k.disc('base', 'matte', '#f0f0ec', 0, 0, r, h * 0.55, h, 28);
  k.disc('body', 'matte', '#f4f4f0', 0, 0, r * 0.92, h * 0.1, h * 0.55, 28);
  k.disc('grille', 'matte', '#d8d8d4', 0, 0, r * 0.6, 0, h * 0.12, 20);
  k.disc('led', 'gloss', led, r * 0.72, 0, 5, h * 0.1, h * 0.14, 6);
  if (kind === 'combo' || kind === 'gas')
    k.disc('vent', 'matte', '#c8c8c4', -r * 0.55, 0, 8, h * 0.1, h * 0.14, 8);
  if (a['smart'] === '1') k.disc('ring', 'gloss', '#6fb8e8', 0, 0, r * 0.86, h * 0.1, h * 0.16, 28);
};
