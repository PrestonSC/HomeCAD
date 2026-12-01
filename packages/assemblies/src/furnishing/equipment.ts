import type { Model } from './appliances';
import { shade } from './kit';

const num = (a: Readonly<Record<string, string>>, key: string, dflt: number): number =>
  a[key] === undefined ? dflt : Number(a[key]);

/** A lamp: `kind` table (base, stem, shade), floor (weighted base, pole, drum shade; `arc=1` an arc lamp), desk (articulated arm and cone head). */
export const lamp: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'table';
  const r = Math.min(w, d) / 2;
  if (kind === 'desk') {
    k.disc('base', 'metal', '#2b2b2d', 0, 0, r * 0.7, 0, h * 0.04, 20);
    k.bar(
      'arm1',
      'metal',
      c.main,
      { x: 0, y: 0, z: h * 0.04 },
      { x: 0, y: -r * 0.2, z: h * 0.55 },
      14,
      14,
    );
    k.bar(
      'arm2',
      'metal',
      c.main,
      { x: 0, y: -r * 0.2, z: h * 0.55 },
      { x: 0, y: r * 0.9, z: h * 0.85 },
      14,
      14,
    );
    k.disc('head', 'metal', shade(c.main, 1.1), 0, r * 0.9, r * 0.45, h * 0.7, h * 0.88, 18);
    k.disc('bulb', 'gloss', '#fff4d6', 0, r * 0.9, r * 0.2, h * 0.68, h * 0.72, 10);
    return;
  }
  if (kind === 'floor') {
    k.disc('base', 'metal', '#2b2b2d', 0, 0, r * 0.55, 0, h * 0.03, 24);
    k.disc('pole', 'metal', '#2b2b2d', 0, 0, 12, h * 0.03, h * 0.7, 10);
    k.disc('shade', 'fabric', c.main, 0, 0, r, h * 0.7, h, 28);
    k.disc('inner', 'gloss', '#fff4d6', 0, 0, r * 0.9, h * 0.72, h * 0.98, 20);
    return;
  }
  k.disc('base', 'stone', '#8a8a86', 0, 0, r * 0.38, 0, h * 0.4, 20);
  k.disc('foot', 'stone', shade('#8a8a86', 0.8), 0, 0, r * 0.28, 0, h * 0.04, 16);
  k.disc('neck', 'metal', '#b8b8b4', 0, 0, 14, h * 0.4, h * 0.5, 10);
  k.disc('shade', 'fabric', c.main, 0, 0, r, h * 0.48, h, 28);
  k.disc('inner', 'gloss', '#fff4d6', 0, 0, r * 0.9, h * 0.5, h * 0.98, 20);
};

/** A countertop appliance: `kind` toaster (two slots, lever), kettle, coffee (carafe, reservoir, hopper), mixer (stand mixer with bowl), blender, airfryer, slow (slow cooker). */
export const smallAppliance: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'toaster';
  const r = Math.min(w, d) / 2;
  if (kind === 'toaster') {
    k.box('body', 'chrome', c.main, -w / 2, -d / 2, h * 0.08, w / 2, d / 2, h);
    k.box(
      'foot',
      'rubber',
      '#222222',
      -w / 2 + 10,
      -d / 2 + 10,
      0,
      w / 2 - 10,
      d / 2 - 10,
      h * 0.08,
    );
    for (const sx of [-1, 1])
      k.box(
        'slot',
        'matte',
        '#111111',
        sx * w * 0.25 - w * 0.17,
        -d * 0.35,
        h * 0.96,
        sx * w * 0.25 + w * 0.17,
        d * 0.35,
        h * 1.0,
      );
    k.box('lever', 'rubber', '#222222', w / 2, -d * 0.1, h * 0.55, w / 2 + 10, d * 0.1, h * 0.75);
    k.disc('dial', 'rubber', '#222222', 0, d / 2, 12, h * 0.5, h * 0.62, 10);
    return;
  }
  if (kind === 'kettle') {
    k.disc('base', 'rubber', '#222222', 0, 0, r * 0.9, 0, h * 0.1, 24);
    k.disc('body', 'chrome', c.main, 0, 0, r * 0.78, h * 0.1, h * 0.85, 24);
    k.disc('lid', 'rubber', '#222222', 0, 0, r * 0.4, h * 0.85, h * 0.95, 14);
    k.box('handle', 'rubber', '#222222', r * 0.55, -12, h * 0.25, r * 0.95, 12, h * 0.8);
    k.box('spout', 'chrome', c.main, -r * 1.0, -16, h * 0.6, -r * 0.5, 16, h * 0.82);
    return;
  }
  if (kind === 'coffee') {
    k.box('back', 'gloss', c.main, -w / 2, d * 0.1, 0, w / 2, d / 2, h);
    k.box('head', 'gloss', c.main, -w / 2, -d * 0.3, h * 0.7, w / 2, d / 2, h);
    k.box('base', 'gloss', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.08);
    k.disc('carafe', 'glass', '#c8d4dc', 0, -d * 0.12, r * 0.62, h * 0.08, h * 0.66, 20);
    k.disc('coffee', 'matte', '#3a2a1c', 0, -d * 0.12, r * 0.58, h * 0.08, h * 0.35, 20);
    k.box('handle', 'rubber', '#222222', r * 0.62, -d * 0.2, h * 0.2, r * 0.8, -d * 0.04, h * 0.58);
    k.box(
      'panel',
      'screen',
      '#0d1114',
      -w * 0.15,
      -d * 0.3,
      h * 0.9,
      w * 0.15,
      -d * 0.3 + 3,
      h * 0.97,
    );
    return;
  }
  if (kind === 'mixer') {
    k.box('base', 'gloss', c.main, -w * 0.45, -d / 2, 0, w * 0.45, d * 0.15, h * 0.12);
    k.box('column', 'gloss', c.main, -w * 0.12, -d / 2, h * 0.12, w * 0.12, -d * 0.2, h * 0.7);
    k.box('head', 'gloss', c.main, -w * 0.2, -d / 2, h * 0.65, w * 0.2, d * 0.35, h);
    k.disc('bowl', 'chrome', '#c8c8c4', 0, d * 0.2, r * 0.5, h * 0.12, h * 0.5, 20);
    k.disc('hook', 'metal', '#999999', 0, d * 0.2, 8, h * 0.4, h * 0.65, 8);
    return;
  }
  if (kind === 'blender') {
    k.box('base', 'gloss', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.28);
    k.disc('jar', 'glass', '#d8e2e8', 0, 0, r * 0.8, h * 0.28, h * 0.92, 20);
    k.disc('lid', 'rubber', '#222222', 0, 0, r * 0.85, h * 0.92, h, 20);
    k.disc('blade', 'metal', '#999999', 0, 0, r * 0.3, h * 0.3, h * 0.34, 8);
    for (let i = 0; i < 3; i++)
      k.disc(
        'knob',
        'rubber',
        '#dddddd',
        -w * 0.25 + i * w * 0.25,
        d / 2 - 6,
        8,
        h * 0.1,
        h * 0.18,
        8,
      );
    return;
  }
  if (kind === 'airfryer') {
    k.box('body', 'gloss', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.box(
      'drawer',
      'gloss',
      shade(c.main, 0.85),
      -w * 0.42,
      d / 2 - 4,
      h * 0.1,
      w * 0.42,
      d / 2,
      h * 0.62,
    );
    k.box('handle', 'rubber', '#222222', -w * 0.3, d / 2, h * 0.38, w * 0.3, d / 2 + 22, h * 0.48);
    k.box('panel', 'screen', '#0d1114', -w * 0.3, d / 2 - 2, h * 0.7, w * 0.3, d / 2, h * 0.92);
    return;
  }
  k.box('base', 'gloss', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.35);
  k.disc('crock', 'matte', '#555555', 0, 0, r * 0.88, h * 0.35, h * 0.85, 24);
  k.disc('lid', 'glass', '#c8d4dc', 0, 0, r * 0.92, h * 0.85, h * 0.95, 24);
  k.disc('knob', 'rubber', '#222222', 0, 0, 16, h * 0.95, h, 8);
  for (const sx of [-1, 1])
    k.box(
      'handle',
      'rubber',
      '#222222',
      sx * r * 0.88 - 8,
      -20,
      h * 0.5,
      sx * r * 0.88 + 8,
      20,
      h * 0.65,
    );
};

/** An EV charger: a wall box with a cable coil, the holster and connector (`kind=pedestal` is on a post). */
export const evCharger: Model = (k, { w, d, h }, c, a) => {
  if (a['kind'] === 'pedestal') {
    k.box('post', 'metal', '#555555', -w * 0.2, -d * 0.2, 0, w * 0.2, d * 0.2, h * 0.5);
    k.box('head', 'gloss', c.main, -w / 2, -d / 2, h * 0.5, w / 2, d / 2, h);
  } else k.box('body', 'gloss', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
  k.box(
    'face',
    'screen',
    '#0d1114',
    -w * 0.3,
    d / 2,
    h * (a['kind'] === 'pedestal' ? 0.7 : 0.5),
    w * 0.3,
    d / 2 + 2,
    h * (a['kind'] === 'pedestal' ? 0.9 : 0.8),
  );
  k.disc('holster', 'rubber', '#222222', w * 0.3, d / 2, 28, h * 0.12, h * 0.3, 12);
  for (let i = 0; i < 5; i++)
    k.discY(
      'cable',
      'rubber',
      '#222222',
      0,
      h * 0.2,
      w * 0.3 - i * 4,
      d / 2,
      d / 2 + 6 + i * 2,
      20,
    );
  k.discY('led', 'matte', '#7fe0a0', 0, h * 0.9, 8, d / 2, d / 2 + 2, 8);
};

/** A standby generator: a weatherproof enclosure with louvered side panels, a hinged lid, exhaust and a pad. `kind=portable` is an open-frame inverter set. */
export const generator: Model = (k, { w, d, h }, c, a) => {
  if (a['kind'] === 'portable') {
    for (const sx of [-1, 1])
      k.box(
        'frame',
        'metal',
        '#555555',
        sx * (w / 2 - 12) - 12,
        -d / 2,
        0,
        sx * (w / 2 - 12) + 12,
        d / 2,
        h,
      );
    k.box('top-bar', 'metal', '#555555', -w / 2, -12, h - 24, w / 2, 12, h);
    k.box('body', 'gloss', c.main, -w * 0.42, -d * 0.4, h * 0.2, w * 0.42, d * 0.4, h * 0.9);
    k.box('panel', 'matte', '#222222', -w * 0.3, d * 0.4, h * 0.4, w * 0.3, d * 0.4 + 2, h * 0.8);
    return;
  }
  k.box('pad', 'stone', '#9a9a96', -w / 2 - 20, -d / 2 - 20, 0, w / 2 + 20, d / 2 + 20, 60);
  k.box('enclosure', 'satin', c.main, -w / 2, -d / 2, 60, w / 2, d / 2, h);
  k.box(
    'lid',
    'satin',
    shade(c.main, 1.1),
    -w / 2 - 4,
    -d / 2 - 4,
    h - 40,
    w / 2 + 4,
    d / 2 + 4,
    h,
  );
  for (let i = 0; i < 8; i++)
    k.box(
      'louver',
      'metal',
      '#555555',
      -w / 2 - 4,
      -d * 0.4,
      h * 0.2 + i * 40,
      -w / 2,
      d * 0.4,
      h * 0.2 + i * 40 + 16,
    );
  k.box('exhaust', 'metal', '#555555', w * 0.3, -d * 0.2, h, w * 0.4, d * 0.1, h + 80);
  k.box(
    'control-door',
    'satin',
    shade(c.main, 0.9),
    -w * 0.2,
    d / 2,
    h * 0.5,
    w * 0.2,
    d / 2 + 4,
    h * 0.9,
  );
};

/** A rooftop or ground solar panel (60 cell, 1 x 1.7 m): glass, cells in a grid, busbars, a frame and a junction box; `panels=2|3` joins several. */
export const solarPanel: Model = (k, { w, d, h }, c, a) => {
  const n = Math.max(1, num(a, 'panels', 1));
  const pw = w / n;
  for (let p = 0; p < n; p++) {
    const x0 = -w / 2 + p * pw;
    k.box('frame', 'metal', '#888888', x0, -d / 2, 0, x0 + pw - 6, d / 2, h);
    k.box('cells', 'screen', '#14233f', x0 + 14, -d / 2 + 14, h * 0.6, x0 + pw - 20, d / 2 - 14, h);
    for (let i = 1; i < 6; i++)
      k.box(
        'gridline',
        'matte',
        '#8aa0c0',
        x0 + 14,
        -d / 2 + 14 + (i * (d - 28)) / 6 - 1,
        h * 0.98,
        x0 + pw - 20,
        -d / 2 + 14 + (i * (d - 28)) / 6 + 1,
        h,
      );
    for (let i = 1; i < 4; i++)
      k.box(
        'bus',
        'matte',
        '#c8c8c4',
        x0 + 14 + (i * (pw - 34)) / 4 - 1,
        -d / 2 + 14,
        h * 0.98,
        x0 + 14 + (i * (pw - 34)) / 4 + 1,
        d / 2 - 14,
        h,
      );
    k.box(
      'jbox',
      'matte',
      '#222222',
      x0 + pw / 2 - 25,
      -d / 2 + 20,
      0,
      x0 + pw / 2 + 25,
      -d / 2 + 60,
      h * 0.5,
    );
  }
};

/** A battery or inverter on the wall: a slab with a display, status light and conduit knockouts (`kind=inverter`). */
export const energyBox: Model = (k, { w, d, h }, c, a) => {
  k.box('body', 'gloss', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
  k.box('trim', 'satin', shade(c.main, 0.8), -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.04);
  k.box('panel', 'screen', '#0d1114', -w * 0.2, d / 2, h * 0.65, w * 0.2, d / 2 + 2, h * 0.88);
  k.discY('led', 'matte', '#7fe0a0', w * 0.3, h * 0.8, 8, d / 2, d / 2 + 2, 8);
  if (a['kind'] === 'inverter')
    for (let i = 0; i < 3; i++)
      k.disc('conduit', 'metal', '#888888', -w * 0.25 + i * w * 0.25, 0, 20, 0, h * 0.08, 10);
  else
    for (let i = 0; i < 4; i++)
      k.box(
        'cell-seam',
        'matte',
        shade(c.main, 0.85),
        -w / 2,
        d / 2,
        h * (0.12 + i * 0.1),
        w / 2,
        d / 2 + 1,
        h * (0.12 + i * 0.1) + 3,
      );
};

/** A mini-split indoor head (wall cassette with louver, filter and display) or the outdoor unit (`kind=outdoor`: fan guard, coil fins, service valves). */
export const miniSplit: Model = (k, { w, d, h }, c, a) => {
  if (a['kind'] === 'outdoor') {
    k.box('cabinet', 'satin', c.main, -w / 2, -d / 2, h * 0.04, w / 2, d / 2, h);
    k.box('base', 'metal', '#555555', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.04);
    k.discY('fan-guard', 'metal', '#333333', -w * 0.15, h * 0.52, h * 0.38, d / 2, d / 2 + 6, 24);
    k.discY(
      'fan-hub',
      'rubber',
      '#111111',
      -w * 0.15,
      h * 0.52,
      h * 0.08,
      d / 2 + 6,
      d / 2 + 10,
      10,
    );
    for (let i = 0; i < 12; i++)
      k.box(
        'fin',
        'metal',
        '#aaaaaa',
        w / 2,
        -d * 0.4,
        h * 0.1 + i * ((h * 0.8) / 12),
        w / 2 + 3,
        d * 0.4,
        h * 0.1 + i * ((h * 0.8) / 12) + 6,
      );
    for (const z of [h * 0.1, h * 0.2])
      k.disc('valve', 'chrome', '#c8a951', w * 0.35, -d / 2 + 10, 14, z, z + 40, 10);
    return;
  }
  k.box('body', 'gloss', c.main, -w / 2, -d / 2, h * 0.2, w / 2, d / 2, h);
  k.box(
    'face',
    'gloss',
    shade(c.main, 1.05),
    -w / 2 + 8,
    d / 2 - 14,
    h * 0.4,
    w / 2 - 8,
    d / 2,
    h * 0.95,
  );
  k.box(
    'louver',
    'gloss',
    shade(c.main, 0.92),
    -w / 2 + 10,
    -d * 0.1,
    h * 0.05,
    w / 2 - 10,
    d / 2,
    h * 0.3,
  );
  k.box('vane', 'matte', '#dddddd', -w / 2 + 12, 0, h * 0.02, w / 2 - 12, d / 2 - 2, h * 0.08);
  k.box('display', 'screen', '#0d1114', w * 0.3, d / 2, h * 0.7, w * 0.42, d / 2 + 2, h * 0.82);
};

/** An energy-recovery ventilator or humidifier box: a case with four duct collars and a drain (`kind=humidifier`: a steam-pad box with a bypass duct). */
export const ventBox: Model = (k, { w, d, h }, c, a) => {
  k.box('case', 'satin', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h);
  const col = Math.min(w, d, h) * 0.2;
  if (a['kind'] === 'humidifier') {
    k.disc('bypass', 'metal', '#999999', -w * 0.3, 0, col, h, h + 120, 14);
    k.disc('bypass', 'metal', '#999999', w * 0.3, 0, col, h, h + 120, 14);
    k.box('panel', 'screen', '#0d1114', -w * 0.15, d / 2, h * 0.5, w * 0.15, d / 2 + 2, h * 0.8);
    k.disc('drain', 'matte', '#dddddd', w * 0.4, d / 2 - 20, 8, 0, -30, 6);
    return;
  }
  for (const [x, y] of [
    [-w / 2, -d * 0.25],
    [-w / 2, d * 0.25],
    [w / 2, -d * 0.25],
    [w / 2, d * 0.25],
  ] as const)
    k.disc('collar', 'metal', '#999999', x, y, col, h * 0.25, h * 0.75, 12);
  k.box(
    'door',
    'satin',
    shade(c.main, 0.9),
    -w * 0.3,
    d / 2,
    h * 0.15,
    w * 0.3,
    d / 2 + 4,
    h * 0.85,
  );
  k.disc('handle', 'rubber', '#222222', w * 0.2, d / 2 + 4, 10, h * 0.45, h * 0.55, 8);
};
