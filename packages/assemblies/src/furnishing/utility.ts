import type { Model } from './appliances';
import { shade } from './kit';

type V = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): V => ({ x, y, z });
const STEEL = '#b9bcc0';
const BRASS = '#b08d4a';
const DARK = '#26272a';

/**
 * Drains (x wide, y deep, z tall; the middle of the footprint on the floor, the top at z = h).
 * `kind`: `round` (a floor drain: body, strainer plate with slots), `square` (a square strainer), `linear` (a long channel with a
 * grate), `pan` (a shower pan: a tray with a raised curb and a drain in the low corner), `niche` (a recessed shower shelf box).
 */
export const drainBody: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'round';
  if (kind === 'round' || kind === 'square') {
    const r = Math.min(w, d) / 2;
    if (kind === 'round') {
      k.tube('body', 'matte', DARK, v(0, 0, 0), v(0, 0, h * 0.7), r * 0.8, 18);
      k.tube('collar', 'metal', STEEL, v(0, 0, h * 0.7), v(0, 0, h), r, 20);
      k.tube('strainer', 'metal', shade(STEEL, 0.9), v(0, 0, h - 3), v(0, 0, h), r * 0.92, 20);
    } else {
      k.box('body', 'matte', DARK, -r * 0.8, -r * 0.8, 0, r * 0.8, r * 0.8, h * 0.7);
      k.box('collar', 'metal', STEEL, -r, -r, h * 0.7, r, r, h);
    }
    for (let i = -2; i <= 2; i++)
      k.box(
        `slot/${i}`,
        'matte',
        DARK,
        -r * 0.6,
        i * r * 0.25 - 1.5,
        h,
        r * 0.6,
        i * r * 0.25 + 1.5,
        h + 0.5,
      );
    k.tube('outlet', 'matte', c.main, v(0, 0, 0), v(0, 0, h * 0.2), r * 0.35, 12);
    return;
  }
  if (kind === 'linear') {
    k.box('channel', 'metal', STEEL, -w / 2, -d / 2, 0, w / 2, d / 2, h);
    const n = Math.max(6, Math.round(w / 40));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / n;
      k.box(`grate/${i}`, 'matte', DARK, x - 3, -d / 2 + 8, h - 0.5, x + 3, d / 2 - 8, h + 0.5);
    }
    k.box('flange-l', 'metal', shade(STEEL, 0.9), -w / 2, -d / 2 - 12, h - 3, w / 2, -d / 2, h);
    k.box('flange-r', 'metal', shade(STEEL, 0.9), -w / 2, d / 2, h - 3, w / 2, d / 2 + 12, h);
    return;
  }
  if (kind === 'pan') {
    const curb = Math.min(h, 80);
    k.box('floor', 'matte', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, 25);
    k.box('curb-front', 'matte', c.main, -w / 2, d / 2 - 60, 0, w / 2, d / 2, curb);
    k.box('lip-back', 'matte', c.main, -w / 2, -d / 2, 0, w / 2, -d / 2 + 25, 90);
    k.box('lip-left', 'matte', c.main, -w / 2, -d / 2, 0, -w / 2 + 25, d / 2, 90);
    k.box('lip-right', 'matte', c.main, w / 2 - 25, -d / 2, 0, w / 2, d / 2, 90);
    k.tube('drain', 'metal', STEEL, v(0, 0, 25), v(0, 0, 28), 55, 20);
    return;
  }
  // niche: a framed recess with a shelf
  k.box('back', 'matte', c.main, -w / 2, -d / 2, 0, w / 2, -d / 2 + 6, h);
  k.box('side-l', 'matte', c.main, -w / 2, -d / 2, 0, -w / 2 + 6, d / 2, h);
  k.box('side-r', 'matte', c.main, w / 2 - 6, -d / 2, 0, w / 2, d / 2, h);
  k.box('top', 'matte', c.main, -w / 2, -d / 2, h - 6, w / 2, d / 2, h);
  k.box('bottom', 'matte', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, 6);
  k.box('shelf', 'matte', c.main, -w / 2, -d / 2, h * 0.5, w / 2, d / 2, h * 0.5 + 6);
};

/**
 * Building-site and mechanical parts, one model for many looks. `kind`:
 * `windowwell` (a corrugated half-round well), `radonfan` (an in-line fan on a vent pipe), `tank` (a well pressure tank), `wellpump`
 * (a submersible pump), `septic` (a buried tank with two lids), `dbox` (a distribution box), `boiler` (a wall-hung boiler), `zonevalve`,
 * `chimneycap`, `flueliner` (a square clay liner section), `stovepipe` (single-wall pipe with a damper), `gaslog` (a ceramic log set
 * on a burner pan), `radiantroll` (a coil of PEX), `shim` (a bundle of wedges), `plate` (a nail plate or stud guard).
 */
export const utilityPart: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'tank';
  const r = Math.min(w, d) / 2;
  switch (kind) {
    case 'windowwell': {
      for (let i = 0; i < 12; i++) {
        const t0 = (i / 12) * Math.PI;
        const t1 = ((i + 1) / 12) * Math.PI;
        const x0 = (-Math.cos(t0) * w) / 2;
        const x1 = (-Math.cos(t1) * w) / 2;
        const y0 = (-Math.sin(t0) * d) / 2;
        const y1 = (-Math.sin(t1) * d) / 2;
        k.box(
          `rib/${i}`,
          'matte',
          c.main,
          Math.min(x0, x1),
          Math.min(y0, y1),
          0,
          Math.max(x0, x1) + 3,
          Math.max(y0, y1) + 3,
          h,
        );
      }
      k.box('base', 'matte', '#8a8579', -w / 2, -d / 2, 0, w / 2, d / 2, 8);
      return;
    }
    case 'radonfan': {
      k.tube('pipe', 'matte', '#e8e8e4', v(0, 0, 0), v(0, 0, h), r * 0.4, 16);
      k.tube('fan', 'gloss', '#2a2b2e', v(0, 0, h * 0.35), v(0, 0, h * 0.65), r, 18);
      k.box('cord', 'matte', DARK, r * 0.7, -2, h * 0.45, r * 1.2, 2, h * 0.5);
      return;
    }
    case 'tank': {
      k.tube('shell', 'gloss', c.main, v(0, 0, h * 0.05), v(0, 0, h * 0.92), r, 24);
      k.tube('dome', 'gloss', shade(c.main, 1.05), v(0, 0, h * 0.92), v(0, 0, h), r * 0.7, 18);
      k.tube('base', 'matte', DARK, v(0, 0, 0), v(0, 0, h * 0.05), r * 0.9, 18);
      k.tube('port', 'metal', BRASS, v(0, r, h * 0.12), v(0, r + 60, h * 0.12), 16, 10);
      k.box('gauge', 'gloss', STEEL, -25, r * 0.3, h * 0.7, 25, r * 0.55, h * 0.78);
      return;
    }
    case 'wellpump': {
      k.tube('motor', 'metal', STEEL, v(0, 0, 0), v(0, 0, h * 0.5), r, 20);
      k.tube('pump', 'metal', shade(STEEL, 0.9), v(0, 0, h * 0.5), v(0, 0, h * 0.95), r * 0.95, 20);
      k.tube('outlet', 'metal', BRASS, v(0, 0, h * 0.95), v(0, 0, h), r * 0.3, 12);
      return;
    }
    case 'septic': {
      k.box('tank', 'matte', '#9a9a94', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.9);
      for (const sx of [-0.28, 0.28]) {
        k.tube(`riser/${sx}`, 'matte', c.main, v(w * sx, 0, h * 0.9), v(w * sx, 0, h), 300, 18);
        k.tube(
          `lid/${sx}`,
          'matte',
          shade(c.main, 0.8),
          v(w * sx, 0, h),
          v(w * sx, 0, h + 20),
          310,
          18,
        );
      }
      k.tube('inlet', 'matte', DARK, v(-w / 2 - 80, 0, h * 0.7), v(-w / 2, 0, h * 0.7), 55, 12);
      k.tube('outlet', 'matte', DARK, v(w / 2, 0, h * 0.65), v(w / 2 + 80, 0, h * 0.65), 55, 12);
      return;
    }
    case 'dbox': {
      k.box('box', 'matte', '#9a9a94', -w / 2, -d / 2, 0, w / 2, d / 2, h);
      k.box('lid', 'matte', '#8a8a84', -w / 2 - 6, -d / 2 - 6, h, w / 2 + 6, d / 2 + 6, h + 20);
      for (let i = 0; i < 4; i++)
        k.tube(
          `port/${i}`,
          'matte',
          DARK,
          v(w / 2, (-1.5 + i) * d * 0.22, h * 0.6),
          v(w / 2 + 50, (-1.5 + i) * d * 0.22, h * 0.6),
          40,
          10,
        );
      return;
    }
    case 'boiler': {
      k.box('cabinet', 'gloss', c.main, -w / 2, -d / 2, 80, w / 2, d / 2, h);
      k.box('panel', 'gloss', DARK, -w * 0.3, d / 2, h * 0.65, w * 0.3, d / 2 + 4, h * 0.85);
      k.box(
        'display',
        'screen',
        '#4fb3d9',
        -w * 0.18,
        d / 2 + 4,
        h * 0.7,
        w * 0.18,
        d / 2 + 5,
        h * 0.8,
      );
      for (let i = 0; i < 4; i++)
        k.tube(
          `pipe/${i}`,
          'metal',
          BRASS,
          v((-1.5 + i) * w * 0.18, 0, 0),
          v((-1.5 + i) * w * 0.18, 0, 80),
          14,
          10,
        );
      k.tube(
        'flue',
        'metal',
        STEEL,
        v(w * 0.3, -d * 0.2, h),
        v(w * 0.3, -d * 0.2, h + 120),
        40,
        14,
      );
      return;
    }
    case 'zonevalve': {
      k.box('body', 'metal', BRASS, -w * 0.4, -d * 0.2, 0, w * 0.4, d * 0.2, h * 0.5);
      k.tube('actuator', 'gloss', c.main, v(0, 0, h * 0.5), v(0, 0, h), Math.min(w, d) * 0.28, 16);
      k.box('lead', 'matte', DARK, d * 0.2, -2, h * 0.7, d * 0.2 + 40, 2, h * 0.75);
      return;
    }
    case 'chimneycap': {
      k.box('crown', 'matte', '#a8a49a', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.3);
      k.box('flue', 'matte', '#8c3b24', -w * 0.3, -d * 0.3, h * 0.3, w * 0.3, d * 0.3, h * 0.65);
      k.box('cap', 'metal', STEEL, -w * 0.5, -d * 0.5, h * 0.75, w * 0.5, d * 0.5, h * 0.8);
      for (const sx of [-1, 1])
        for (const sy of [-1, 1])
          k.box(
            `leg/${sx}/${sy}`,
            'metal',
            STEEL,
            sx * w * 0.45 - 4,
            sy * d * 0.45 - 4,
            h * 0.65,
            sx * w * 0.45 + 4,
            sy * d * 0.45 + 4,
            h * 0.75,
          );
      return;
    }
    case 'flueliner': {
      k.box('liner', 'matte', '#c4693c', -w / 2, -d / 2, 0, w / 2, d / 2, h);
      k.box('bore', 'matte', DARK, -w / 2 + 14, -d / 2 + 14, h - 1, w / 2 - 14, d / 2 - 14, h);
      k.box(
        'socket',
        'matte',
        shade('#c4693c', 0.9),
        -w / 2 - 4,
        -d / 2 - 4,
        h * 0.85,
        w / 2 + 4,
        d / 2 + 4,
        h,
      );
      return;
    }
    case 'stovepipe': {
      k.tube('pipe', 'metal', DARK, v(0, 0, 0), v(0, 0, h), r, 20);
      k.box('damper', 'metal', STEEL, -r - 14, -3, h * 0.45, r + 14, 3, h * 0.47);
      k.tube('collar', 'metal', shade(DARK, 1.2), v(0, 0, h * 0.97), v(0, 0, h), r * 1.05, 20);
      return;
    }
    case 'gaslog': {
      k.box('pan', 'metal', DARK, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.2);
      for (let i = 0; i < 4; i++)
        k.tube(
          `log/${i}`,
          'matte',
          '#a98a5a',
          v(-w * 0.4, (-1.5 + i) * d * 0.2, h * 0.35 + (i % 2) * h * 0.2),
          v(w * 0.4, (-1.5 + i) * d * 0.2 + 20, h * 0.35 + (i % 2) * h * 0.2),
          d * 0.08,
          10,
        );
      return;
    }
    case 'radiantroll': {
      for (let i = 0; i < 5; i++)
        k.tube(
          `coil/${i}`,
          'matte',
          c.main,
          v(0, 0, (i * h) / 5),
          v(0, 0, ((i + 0.8) * h) / 5),
          r,
          24,
        );
      k.tube('hub', 'matte', shade(c.main, 0.7), v(0, 0, 0), v(0, 0, h), r * 0.55, 16);
      return;
    }
    case 'shim': {
      for (let i = 0; i < 6; i++)
        k.box(
          `wedge/${i}`,
          'matte',
          '#c8a56a',
          -w / 2,
          -d / 2 + (i * d) / 6,
          0,
          w / 2,
          -d / 2 + ((i + 0.85) * d) / 6,
          h * (0.4 + 0.1 * (i % 3)),
        );
      return;
    }
    case 'rod': {
      // a downrod: a pipe with a ball end and a set screw
      k.tube('pipe', 'metal', c.main, v(0, 0, 0), v(0, 0, h), r, 14);
      k.tube('coupler', 'metal', shade(c.main, 1.1), v(0, 0, h - 40), v(0, 0, h), r * 1.5, 14);
      k.tube('ball', 'metal', shade(c.main, 1.1), v(0, 0, 0), v(0, 0, 30), r * 1.8, 12);
      return;
    }
    case 'remote': {
      k.box('body', 'gloss', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
      for (let i = 0; i < 4; i++)
        k.box(
          `button/${i}`,
          'gloss',
          '#d8d8d8',
          -w * 0.3,
          -d * 0.35 + i * d * 0.2,
          h,
          w * 0.3,
          -d * 0.35 + i * d * 0.2 + d * 0.12,
          h + 2,
        );
      return;
    }
    default: {
      // a nail plate or stud guard: a thin steel plate with rows of teeth
      k.box('plate', 'metal', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
      const nx = Math.max(2, Math.round(w / 12));
      const ny = Math.max(2, Math.round(d / 12));
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++)
          k.box(
            `tooth/${i}/${j}`,
            'metal',
            shade(c.main, 0.8),
            -w / 2 + ((i + 0.5) * w) / nx - 1,
            -d / 2 + ((j + 0.5) * d) / ny - 1,
            h,
            -w / 2 + ((i + 0.5) * w) / nx + 1,
            -d / 2 + ((j + 0.5) * d) / ny + 1,
            h + 3,
          );
    }
  }
};
