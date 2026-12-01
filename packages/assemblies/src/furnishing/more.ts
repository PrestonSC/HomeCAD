import type { Model } from './appliances';
import { shade } from './kit';

const num = (a: Readonly<Record<string, string>>, key: string, dflt: number): number =>
  a[key] === undefined ? dflt : Number(a[key]);
const FIN: Record<string, string> = {
  brass: '#c8a951',
  nickel: '#b8b8b4',
  black: '#1e1e20',
  bronze: '#4a3a2c',
  chrome: '#d4d6d8',
  white: '#f2f2ee',
};
const fin = (a: Readonly<Record<string, string>>, d: string): string => FIN[a['finish'] ?? ''] ?? d;

/** Window hardware: `kind` sash (a cam sash lock with its keeper), crank (casement operator: gear box, arm, handle), tilt (balance latches), screen (a mesh frame with spline and pull tabs). */
export const windowHardware: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'sash';
  const f = fin(a, c.main);
  const y0 = -d / 2;
  if (kind === 'crank') {
    k.box('box', 'chrome', f, -w * 0.4, y0, 0, w * 0.1, y0 + d * 0.5, h * 0.7);
    k.bar(
      'arm',
      'metal',
      shade(f, 0.8),
      { x: w * 0.1, y: y0 + d * 0.3, z: h * 0.3 },
      { x: w * 0.45, y: y0 + d * 0.3, z: h * 0.3 },
      14,
      6,
      { x: 0, y: 1, z: 0 },
    );
    k.disc('shaft', 'chrome', f, -w * 0.15, y0 + d * 0.5, 8, h * 0.7, h * 0.7, 8);
    k.discY('shaft', 'chrome', f, -w * 0.15, h * 0.35, 8, y0 + d * 0.5, y0 + d * 0.9, 8);
    k.box(
      'handle',
      'chrome',
      f,
      -w * 0.15 - w * 0.25,
      y0 + d * 0.85,
      h * 0.33,
      -w * 0.15,
      y0 + d,
      h * 0.37,
    );
    k.discY('knob', 'rubber', '#222222', -w * 0.4, h * 0.35, 10, y0 + d * 0.85, y0 + d, 8);
    return;
  }
  if (kind === 'screen') {
    k.box('frame', 'metal', f, -w / 2, y0, 0, w / 2, d / 2, h);
    k.box('mesh', 'screen', '#4a4f55', -w / 2 + 14, y0 + 2, 14, w / 2 - 14, y0 + 4, h - 14);
    for (const sx of [-1, 1])
      k.box(
        'tab',
        'rubber',
        '#222222',
        sx * (w / 2 - 40) - 20,
        y0,
        h * 0.45,
        sx * (w / 2 - 40) + 20,
        y0 + 14,
        h * 0.55,
      );
    return;
  }
  if (kind === 'tilt') {
    k.box('latch', 'metal', f, -w / 2, y0, 0, w / 2, d / 2, h);
    k.box('slider', 'rubber', '#222222', -w * 0.3, d / 2 - 4, h * 0.3, w * 0.3, d / 2, h * 0.7);
    k.discY('screw', 'metal', '#666666', -w * 0.4, h * 0.5, 3, d / 2 - 2, d / 2, 6);
    return;
  }
  k.box('base', 'chrome', f, -w / 2, y0, 0, w * 0.2, d / 2, h * 0.6);
  k.box(
    'cam',
    'chrome',
    shade(f, 1.1),
    w * 0.1,
    y0 + d * 0.3,
    h * 0.15,
    w * 0.5,
    y0 + d * 0.8,
    h * 0.45,
  );
  k.discY('pivot', 'metal', '#666666', w * 0.1, h * 0.3, 8, y0, y0 + d, 8);
  k.box('keeper', 'chrome', f, w * 0.55, y0, 0, w * 0.5 + w * 0.45, d / 2, h * 0.5);
};

/** Cabinet hardware: `kind` pull (bar pull on two posts), knob (round or square), cup (bin pull), slide (full-extension drawer slide pair), hinge (concealed European cup hinge), softclose (damper). */
export const cabinetHardware: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'pull';
  const f = fin(a, c.main);
  if (kind === 'knob') {
    const r = Math.min(w, h) * 0.45;
    k.disc('rose', 'chrome', shade(f, 0.9), 0, 0, r * 0.7, 0, d * 0.12, 20);
    k.disc('stem', 'chrome', shade(f, 0.7), 0, 0, r * 0.25, d * 0.12, d * 0.4, 8);
    k.disc('knob', 'chrome', f, 0, 0, r, d * 0.4, d * 0.92, 20);
    k.disc('cap', 'chrome', shade(f, 1.15), 0, 0, r * 0.6, d * 0.92, d, 16);
    return;
  }
  if (kind === 'cup') {
    k.box('back', 'chrome', f, -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.box('lip', 'chrome', shade(f, 1.1), -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.3);
    for (const sx of [-1, 1])
      k.discY('screw', 'metal', '#666666', sx * w * 0.3, h * 0.65, 3, d / 2, d / 2 + 1.5, 6);
    return;
  }
  if (kind === 'slide') {
    for (const sx of [-1, 1]) {
      k.box(
        'outer',
        'metal',
        '#8a8a88',
        sx * (w / 2 - 6) - 6,
        -d / 2,
        0,
        sx * (w / 2 - 6) + 6,
        d / 2,
        h,
      );
      k.box(
        'inner',
        'metal',
        '#b0b0ac',
        sx * (w / 2 - 6) - (sx > 0 ? 12 : 0),
        -d * 0.3,
        h * 0.2,
        sx * (w / 2 - 6) + (sx > 0 ? 0 : 12),
        d * 0.5,
        h * 0.8,
      );
      for (let i = 0; i < 4; i++)
        k.discY(
          'screw',
          'metal',
          '#666666',
          sx * (w / 2 - 6),
          h * 0.5,
          3,
          -d / 2 + (d * (i + 0.5)) / 4,
          -d / 2 + (d * (i + 0.5)) / 4 + 2,
          6,
        );
    }
    return;
  }
  if (kind === 'hinge') {
    k.disc('cup', 'chrome', f, -w * 0.25, 0, Math.min(w, d) * 0.3, 0, h, 18);
    k.box('arm', 'chrome', shade(f, 0.9), -w * 0.25, -d * 0.2, h * 0.5, w / 2, d * 0.2, h);
    k.box('plate', 'chrome', f, w * 0.1, -d * 0.35, 0, w / 2, d * 0.35, h * 0.35);
    k.discY('screw', 'metal', '#666666', w * 0.35, h * 0.2, 4, d * 0.2, d * 0.2 + 2, 6);
    return;
  }
  if (kind === 'softclose') {
    k.box('body', 'matte', '#222222', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.disc('piston', 'chrome', '#c8c8c4', w * 0.2, 0, Math.min(d, h) * 0.18, h, h, 6);
    k.box('rod', 'chrome', '#c8c8c4', w * 0.25, -d * 0.1, h * 0.4, w / 2, d * 0.1, h * 0.6);
    k.box('bracket', 'metal', '#888888', -w / 2, -d / 2, 0, -w * 0.3, d / 2, h * 0.3);
    return;
  }
  for (const sx of [-1, 1])
    k.box(
      'post',
      'chrome',
      f,
      sx * (w / 2 - 14) - 7,
      -d / 2,
      0,
      sx * (w / 2 - 14) + 7,
      d / 2 - 10,
      h,
    );
  k.box('bar', 'chrome', f, -w / 2, d / 2 - 12, 0, w / 2, d / 2, h);
};

/** A bidet seat or standalone bidet: seat and lid on a toilet outline (`kind=seat`), or a floor bidet with a faucet. */
export const bidet: Model = (k, { w, d, h }, c, a) => {
  if (a['kind'] === 'seat') {
    k.box('ring', 'gloss', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.5);
    k.box(
      'hole',
      'matte',
      shade(c.main, 0.7),
      -w * 0.3,
      -d * 0.15,
      h * 0.5,
      w * 0.3,
      d * 0.4,
      h * 0.52,
    );
    k.box('lid', 'gloss', shade(c.main, 1.05), -w / 2, -d / 2, h * 0.5, w / 2, d / 2, h);
    k.box('panel', 'screen', '#0d1114', w / 2 - 6, -d * 0.1, h * 0.2, w / 2 + 40, d * 0.3, h * 0.7);
    k.box('hinge', 'chrome', '#d4d6d8', -w * 0.3, -d / 2 - 20, 0, w * 0.3, -d / 2, h * 0.5);
    return;
  }
  k.oval('bowl', 'gloss', c.main, 0, d * 0.1, w * 0.48, d * 0.4, h * 0.1, h * 0.85, 24);
  k.oval('foot', 'gloss', shade(c.main, 0.95), 0, d * 0.1, w * 0.3, d * 0.25, 0, h * 0.1, 18);
  k.disc('faucet', 'chrome', '#d4d6d8', 0, -d * 0.3, 18, h * 0.85, h * 1.0, 10);
  for (const sx of [-1, 1])
    k.disc('handle', 'chrome', '#d4d6d8', sx * w * 0.3, -d * 0.3, 14, h * 0.85, h * 0.98, 10);
};

/** A tankless water heater: a wall-hung case with a display, the vent collar on top, and the water and gas connections underneath. */
export const tankless: Model = (k, { w, d, h }, c) => {
  k.box('case', 'satin', c.main, -w / 2, -d / 2, h * 0.08, w / 2, d / 2, h);
  k.box(
    'face',
    'satin',
    shade(c.main, 1.05),
    -w / 2 + 8,
    d / 2,
    h * 0.12,
    w / 2 - 8,
    d / 2 + 4,
    h * 0.95,
  );
  k.box('display', 'screen', '#0d1114', -w * 0.2, d / 2 + 4, h * 0.7, w * 0.2, d / 2 + 6, h * 0.85);
  k.disc('vent', 'metal', '#999999', -w * 0.2, 0, Math.min(w, d) * 0.22, h, h + 100, 14);
  k.disc('intake', 'metal', '#999999', w * 0.2, 0, Math.min(w, d) * 0.22, h, h + 100, 14);
  const cols = ['#2f6fd6', '#c23a2a', '#e0b020', '#999999'];
  for (let i = 0; i < 4; i++)
    k.disc('pipe', 'chrome', cols[i]!, -w * 0.3 + i * w * 0.2, d * 0.1, 14, 0, h * 0.1, 10);
};

/** A hot-water recirculation pump: a small pump body with motor, flanges, check valve and a union, on a wall bracket. */
export const recircPump: Model = (k, { w, d, h }, c) => {
  k.box('volute', 'chrome', '#b8b8b4', -w * 0.15, -d / 2, h * 0.2, w * 0.2, d / 2, h * 0.8);
  k.disc('motor', 'gloss', c.main, w * 0.3, 0, Math.min(d, h) * 0.38, h * 0.2, h * 0.8, 18);
  k.box('flange-in', 'chrome', '#b8b8b4', -w / 2, -d * 0.3, h * 0.35, -w * 0.15, d * 0.3, h * 0.65);
  k.box('box', 'matte', '#222222', w * 0.3 - 40, -d * 0.25, h * 0.75, w * 0.3 + 40, d * 0.25, h);
  k.discY('led', 'matte', '#7fe0a0', 0, h * 0.5, 5, d / 2, d / 2 + 2, 8);
};

/** A fire sprinkler head: deflector, frame arms, glass bulb and escutcheon (`kind=pendant`, `upright` or `sidewall`). */
export const sprinkler: Model = (k, { w, d, h }, c) => {
  const r = Math.min(w, d) / 2;
  k.disc('escutcheon', 'chrome', '#f2f2ee', 0, 0, r, h * 0.8, h, 20);
  k.disc('thread', 'chrome', '#c8a951', 0, 0, r * 0.3, h * 0.5, h * 0.8, 10);
  for (const sx of [-1, 1])
    k.box('arm', 'chrome', '#c8a951', sx * r * 0.5 - 4, -4, h * 0.1, sx * r * 0.5 + 4, 4, h * 0.5);
  k.disc('bulb', 'glass', '#c23a2a', 0, 0, 5, h * 0.2, h * 0.5, 8);
  k.disc('deflector', 'chrome', '#c8a951', 0, 0, r * 0.7, h * 0.08, h * 0.14, 12);
  void c;
};

/** A fire alarm panel (a red wall box with a display, status LEDs and keys) or a pull station (`kind=pull`). */
export const alarmPanel: Model = (k, { w, d, h }, c, a) => {
  k.box('box', 'gloss', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
  if (a['kind'] === 'pull') {
    k.box(
      'lever',
      'gloss',
      shade(c.main, 1.2),
      -w * 0.3,
      d / 2,
      h * 0.3,
      w * 0.3,
      d / 2 + 14,
      h * 0.6,
    );
    k.box('label', 'matte', '#f2f2ee', -w * 0.3, d / 2, h * 0.65, w * 0.3, d / 2 + 1, h * 0.85);
    return;
  }
  k.box('door', 'gloss', shade(c.main, 0.9), -w / 2 + 10, d / 2, 10, w / 2 - 10, d / 2 + 4, h - 10);
  k.box('display', 'screen', '#0d1114', -w * 0.3, d / 2 + 4, h * 0.6, w * 0.3, d / 2 + 6, h * 0.85);
  for (let i = 0; i < 6; i++)
    k.discY(
      'led',
      'matte',
      ['#7fe0a0', '#e0b020', '#c23a2a'][i % 3]!,
      -w * 0.3 + i * w * 0.12,
      h * 0.5,
      6,
      d / 2 + 4,
      d / 2 + 6,
      8,
    );
  for (let i = 0; i < 12; i++)
    k.box(
      'key',
      'matte',
      '#dddddd',
      -w * 0.25 + (i % 4) * w * 0.15,
      d / 2 + 4,
      h * 0.1 + Math.floor(i / 4) * h * 0.1,
      -w * 0.25 + (i % 4) * w * 0.15 + w * 0.1,
      d / 2 + 6,
      h * 0.1 + Math.floor(i / 4) * h * 0.1 + h * 0.06,
    );
};

/** A shop machine: `kind` tablesaw (cabinet, cast top, fence, blade slot, miter gauge), drill (column drill press with table and chuck), compressor (tank, pump and wheels), bandsaw, grinder (bench grinder with two wheels). */
export const shopMachine: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'tablesaw';
  const r = Math.min(w, d) / 2;
  if (kind === 'drill') {
    k.box('base', 'metal', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.04);
    k.disc('column', 'metal', '#999999', 0, -d * 0.2, r * 0.18, h * 0.04, h * 0.92, 14);
    k.box(
      'table',
      'metal',
      shade(c.main, 1.1),
      -w * 0.4,
      -d * 0.35,
      h * 0.35,
      w * 0.4,
      d * 0.4,
      h * 0.38,
    );
    k.box('head', 'gloss', c.main, -w * 0.35, -d * 0.4, h * 0.8, w * 0.35, d * 0.25, h);
    k.disc('chuck', 'metal', '#888888', 0, d * 0.05, r * 0.14, h * 0.62, h * 0.8, 10);
    k.disc('handle', 'rubber', '#222222', w * 0.4, -d * 0.1, r * 0.1, h * 0.7, h * 0.8, 6);
    return;
  }
  if (kind === 'compressor') {
    k.disc('tank', 'gloss', c.main, 0, 0, r * 0.7, h * 0.15, h * 0.55, 24);
    k.box('pump', 'metal', '#555555', -w * 0.3, -d * 0.2, h * 0.55, w * 0.3, d * 0.2, h * 0.85);
    k.disc('motor', 'gloss', shade(c.main, 0.8), w * 0.15, 0, r * 0.3, h * 0.55, h * 0.8, 14);
    k.box('handle', 'metal', '#222222', -w * 0.4, -d * 0.35, h * 0.85, w * 0.4, -d * 0.3, h);
    for (const sx of [-1, 1])
      k.discY(
        'wheel',
        'rubber',
        '#222222',
        sx * w * 0.38,
        h * 0.1,
        h * 0.1,
        -d * 0.1,
        d * 0.05,
        14,
      );
    k.discY('gauge', 'matte', '#eeeeee', w * 0.2, h * 0.7, 25, d * 0.2, d * 0.2 + 6, 12);
    return;
  }
  if (kind === 'grinder') {
    k.box('base', 'metal', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.3);
    for (const sx of [-1, 1]) {
      k.discY('wheel', 'stone', '#8a8a86', sx * w * 0.3, h * 0.6, h * 0.35, -d * 0.1, d * 0.1, 20);
      k.box(
        'guard',
        'metal',
        '#555555',
        sx * w * 0.3 - (sx > 0 ? 0 : h * 0.4),
        -d * 0.2,
        h * 0.45,
        sx * w * 0.3 + (sx > 0 ? h * 0.4 : 0),
        d * 0.2,
        h,
      );
    }
    return;
  }
  if (kind === 'bandsaw') {
    k.box('base', 'metal', c.main, -w * 0.4, -d / 2, 0, w * 0.4, d / 2, h * 0.3);
    k.box('column', 'metal', c.main, -w * 0.3, -d * 0.4, h * 0.3, w * 0.3, d * 0.4, h * 0.88);
    k.box(
      'table',
      'metal',
      shade(c.main, 1.15),
      -w * 0.3,
      -d * 0.45,
      h * 0.55,
      w * 0.3,
      d * 0.45,
      h * 0.58,
    );
    for (const z of [h * 0.35, h * 0.85])
      k.discY('wheel', 'rubber', '#222222', 0, z, w * 0.2, d * 0.4, d * 0.4 + 10, 20);
    k.box('blade', 'metal', '#888888', -2, d * 0.4, h * 0.35, 2, d * 0.4 + 4, h * 0.85);
    return;
  }
  k.box('cabinet', 'gloss', c.main, -w * 0.45, -d * 0.4, 0, w * 0.45, d * 0.4, h * 0.82);
  k.box('top', 'metal', '#a8a8a4', -w / 2, -d / 2, h * 0.82, w / 2, d / 2, h * 0.88);
  k.box('slot', 'matte', '#222222', -w * 0.05, -d * 0.2, h * 0.88, w * 0.05, d * 0.2, h * 0.9);
  k.disc('blade', 'metal', '#c8c8c4', 0, 0, h * 0.2, h * 0.88, h * 0.9 + h * 0.12, 24);
  k.box('fence', 'metal', '#888888', w * 0.15, -d / 2, h * 0.88, w * 0.2, d / 2, h);
  k.box('rail', 'metal', '#888888', -w / 2, d / 2 - 20, h * 0.8, w / 2, d / 2, h * 0.9);
  k.box(
    'dust-port',
    'rubber',
    '#222222',
    -w * 0.3,
    -d * 0.4 - 80,
    h * 0.2,
    -w * 0.18,
    -d * 0.4,
    h * 0.35,
  );
};

/** A houseplant: a pot with soil and leaves. `kind` fern (arching fronds), palm (tall trunk and a fan of fronds), succulent (rosette), tree (fiddle-leaf fig: trunk and leaf clusters), hanging (a pot with trailing vines). */
export const plant: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'fern';
  const r = Math.min(w, d) / 2;
  const lift = kind === 'hanging' ? h * 0.6 : 0;
  const potH = lift + h * (kind === 'tree' || kind === 'palm' ? 0.18 : 0.35);
  k.disc('pot', 'matte', '#a86f4a', 0, 0, r * 0.7, lift, potH, 20);
  k.disc('rim', 'matte', shade('#a86f4a', 1.1), 0, 0, r * 0.78, potH * 0.9, potH, 20);
  k.disc('soil', 'matte', '#3a2a1c', 0, 0, r * 0.66, potH, potH + 8, 16);
  const leaf = c.main;
  const n = kind === 'succulent' ? 10 : 8;
  if (kind === 'tree' || kind === 'palm') {
    k.disc('trunk', 'wood', '#6b4a2a', 0, 0, r * 0.08, potH, h * 0.7, 8);
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const z = kind === 'palm' ? h * 0.7 : h * (0.45 + (i % 4) * 0.12);
      k.bar(
        'frond',
        'fabric',
        i % 2 ? shade(leaf, 0.9) : leaf,
        { x: 0, y: 0, z },
        {
          x: Math.cos(t) * r * 0.95,
          y: Math.sin(t) * r * 0.95,
          z: z + (kind === 'palm' ? -h * 0.15 : h * 0.12),
        },
        r * 0.28,
        5,
        { x: 0, y: 0, z: 1 },
      );
    }
    return;
  }
  if (kind === 'hanging') {
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      k.bar(
        'vine',
        'fabric',
        leaf,
        { x: Math.cos(t) * r * 0.5, y: Math.sin(t) * r * 0.5, z: potH },
        { x: Math.cos(t) * r * 0.8, y: Math.sin(t) * r * 0.8, z: h * 0.08 },
        r * 0.12,
        4,
        { x: 0, y: 0, z: 1 },
      );
    }
    return;
  }
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const rise = kind === 'succulent' ? h * 0.35 : h * 0.6;
    k.bar(
      'leaf',
      'fabric',
      i % 2 ? shade(leaf, 0.88) : leaf,
      { x: 0, y: 0, z: potH + 8 },
      { x: Math.cos(t) * r * 0.9, y: Math.sin(t) * r * 0.9, z: potH + rise },
      r * 0.22,
      4,
      { x: 0, y: 0, z: 1 },
    );
  }
};

/** Bedding on a bed: a duvet, pillows and a throw, sized to the bed (`size` is the bed's width). Not a bed itself; it goes on one. */
export const bedding: Model = (k, { w, d, h }, c, a) => {
  const pillows = num(a, 'pillows', w > 1500 ? 4 : 2);
  k.box('sheet', 'fabric', '#f2f2ee', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.2);
  k.box(
    'duvet',
    'fabric',
    c.main,
    -w / 2 - 20,
    -d * 0.35,
    h * 0.1,
    w / 2 + 20,
    d / 2 + 30,
    h * 0.5,
  );
  for (let i = 1; i < 5; i++)
    k.box(
      'quilt-line',
      'fabric',
      shade(c.main, 0.9),
      -w / 2 - 20,
      -d * 0.35 + (d * 0.85 * i) / 5,
      h * 0.5,
      w / 2 + 20,
      -d * 0.35 + (d * 0.85 * i) / 5 + 6,
      h * 0.52,
    );
  for (let i = 0; i < pillows; i++)
    k.box(
      'pillow',
      'fabric',
      i % 2 ? '#e8e4da' : '#f7f5ef',
      -w / 2 + (w * (i + 0.5)) / pillows - (w / pillows) * 0.42,
      -d / 2,
      h * 0.3,
      -w / 2 + (w * (i + 0.5)) / pillows + (w / pillows) * 0.42,
      -d / 2 + d * 0.22,
      h,
    );
  k.box(
    'throw',
    'fabric',
    shade(c.main, 1.2),
    -w * 0.3,
    d * 0.25,
    h * 0.5,
    w * 0.3,
    d / 2,
    h * 0.58,
  );
};
