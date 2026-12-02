import type { Model } from './appliances';
import { shade } from './kit';

type V = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): V => ({ x, y, z });
const STEEL = '#b9bcc0';
const DARK = '#26272a';

/**
 * Small fasteners and accessories, centred, standing on z = 0:
 * `nut` (a hex nut with a washer face and a bore), `washer` (a flat washer with a hole), `rivet` (a pop rivet with a flange and a break stem),
 * `clip` (a hidden deck clip: a hook, a base with a screw hole and a spike), `chair` (a rebar chair: a plastic stand with a cradle),
 * `spacer` (a cross-shaped tile spacer), `levelclip` (a tile leveling clip with a strap and a base), `stake` (an edging stake: a point and a head),
 * `plug` (a screw-hole plug), `bracket` (a handrail bracket: a plate, an arm and a cradle), `anchor` (a handrail socket: a flange and a sleeve).
 */
export const smallPart: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'nut';
  const col = c.main;
  if (kind === 'nut') {
    k.disc('hex', 'metal', col, 0, 0, w / 2, 0, h, 6);
    k.disc('face', 'metal', shade(col, 1.12), 0, 0, w * 0.4, h, h + 0.4, 18);
    k.disc('bore', 'matte', DARK, 0, 0, w * 0.2, -0.1, h + 0.5, 12);
    return;
  }
  if (kind === 'washer') {
    k.disc('ring', 'metal', col, 0, 0, w / 2, 0, h, 22);
    k.disc('hole', 'matte', DARK, 0, 0, w * 0.2, -0.1, h + 0.1, 14);
    return;
  }
  if (kind === 'rivet') {
    k.disc('flange', 'metal', col, 0, 0, w * 0.5, 0, 1.2, 12);
    k.tube('body', 'metal', col, v(0, 0, 1.2), v(0, 0, h - 3), w * 0.28, 8);
    k.tube('stem', 'metal', '#8e9196', v(0, 0, h - 3), v(0, 0, h), w * 0.12, 6);
    return;
  }
  if (kind === 'clip') {
    k.box('base', 'metal', col, -w / 2, -d / 2, 0, w / 2, d / 2, 2);
    k.box('hook', 'metal', col, -w / 2, -d / 2, 2, -w / 2 + 6, d / 2, h);
    k.box('hook-top', 'metal', col, -w / 2, -d / 2, h - 2, -w / 2 + 12, d / 2, h);
    k.box('spike', 'metal', shade(col, 0.9), w / 2 - 6, -1, 2, w / 2 - 4, 1, h * 0.8);
    k.tube('hole', 'matte', DARK, v(0, 0, 1.9), v(0, 0, 2.2), 2.2, 8);
    return;
  }
  if (kind === 'chair') {
    // a plastic rebar chair: a four-legged stand and a cradle that holds the bar
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      k.box(
        'leg',
        'matte',
        col,
        x * (w / 2 - 3) - 1.5,
        y * (d / 2 - 3) - 1.5,
        0,
        x * (w / 2 - 3) + 1.5,
        y * (d / 2 - 3) + 1.5,
        h * 0.8,
      );
    k.box('ring', 'matte', col, -w / 2, -d / 2, h * 0.65, w / 2, d / 2, h * 0.75);
    k.box('cradle', 'matte', shade(col, 0.9), -w * 0.2, -d / 2, h * 0.75, w * 0.2, d / 2, h);
    k.box('notch', 'matte', DARK, -w * 0.08, -d / 2, h * 0.88, w * 0.08, d / 2, h + 0.1);
    return;
  }
  if (kind === 'spacer') {
    k.box('arm', 'matte', col, -w / 2, -1.5, 0, w / 2, 1.5, h);
    k.box('arm', 'matte', col, -1.5, -d / 2, 0, 1.5, d / 2, h);
    return;
  }
  if (kind === 'levelclip') {
    k.box('base', 'matte', col, -w / 2, -d / 2, 0, w / 2, d / 2, 1.5);
    k.box('strap', 'matte', shade(col, 0.9), -w * 0.1, -d / 2, 1.5, w * 0.1, -d / 2 + 2, h);
    k.box('cap', 'matte', shade(col, 1.1), -w * 0.3, -d / 2, h - 2, w * 0.3, d * 0.2, h);
    return;
  }
  if (kind === 'stake') {
    k.tube('shaft', 'rubber', col, v(0, 0, 14), v(0, 0, h - 4), w * 0.28, 8);
    k.tube('point', 'rubber', col, v(0, 0, 0), v(0, 0, 14), w * 0.05, 8);
    k.disc('head', 'rubber', shade(col, 1.1), 0, 0, w * 0.5, h - 4, h, 8);
    return;
  }
  if (kind === 'plug') {
    k.disc('plug', 'matte', col, 0, 0, w / 2, 0, h, 12);
    k.disc('shoulder', 'matte', shade(col, 1.08), 0, 0, w / 2 + 0.6, h - 1.2, h, 12);
    return;
  }
  if (kind === 'bracket') {
    k.box('plate', 'metal', col, -w / 2, -d / 2, 0, w / 2, d / 2, 3);
    k.box('arm', 'metal', col, -w * 0.12, -d * 0.12, 3, w * 0.12, d * 0.12, h * 0.75);
    k.box(
      'cradle',
      'metal',
      shade(col, 0.95),
      -w * 0.3,
      -d * 0.18,
      h * 0.75,
      w * 0.3,
      d * 0.18,
      h * 0.82,
    );
    k.tube('screw', 'metal', '#8e9196', v(0, 0, h * 0.82), v(0, 0, h * 0.9), 3, 6);
    for (const [x, y] of [
      [-1, -1],
      [1, 1],
    ] as const)
      k.tube(
        'hole',
        'matte',
        DARK,
        v(x * (w / 2 - 6), y * (d / 2 - 6), 2.9),
        v(x * (w / 2 - 6), y * (d / 2 - 6), 3.2),
        2.4,
        6,
      );
    return;
  }
  // handrail socket
  k.disc('flange', 'metal', col, 0, 0, w / 2, 0, 5, 20);
  k.tube('sleeve', 'metal', col, v(0, 0, 5), v(0, 0, h), w * 0.3, 18);
  k.disc('bore', 'matte', DARK, 0, 0, w * 0.24, h - 0.1, h + 0.3, 16);
  for (const s of [-1, 1])
    k.tube('screw', 'metal', '#8e9196', v(s * w * 0.4, 0, 5), v(s * w * 0.4, 0, 7), 3, 6);
  void d;
};

/**
 * Painting and cleanup supplies: `sandpaper` (a stack of sheets), `sponge` (three sanding sponges), `cloth` (a folded canvas drop cloth),
 * `rollercover` (three roller covers on their cores), `roller` (a roller frame with a cover, and its tray), `brush` (an angled sash brush with
 * a handle, ferrule and bristles).
 */
export const paintSupply: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'sandpaper';
  if (kind === 'sandpaper') {
    for (let i = 0; i < 8; i++)
      k.box(
        'sheet',
        'matte',
        i % 2 ? '#c9a24a' : '#b88c3a',
        -w / 2 + (i % 3) * 1.2,
        -d / 2 + (i % 2) * 1.5,
        i * (h / 8),
        w / 2 - (i % 3) * 1.2,
        d / 2 - (i % 2) * 1.5,
        (i + 1) * (h / 8),
      );
    k.box('band', 'matte', '#2f6fd6', -w / 2, d * 0.2, 0, w / 2, d * 0.45, h);
    return;
  }
  if (kind === 'sponge') {
    for (let i = 0; i < 3; i++)
      k.box(
        'sponge',
        'fabric',
        ['#c9a24a', '#e8c070', '#d9b050'][i]!,
        -w / 2,
        -d / 2 + i * (d / 3),
        0,
        w / 2,
        -d / 2 + (i + 1) * (d / 3) - 1,
        h,
      );
    return;
  }
  if (kind === 'cloth') {
    // a canvas cloth folded in four, with the hem showing
    k.box('fold', 'fabric', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.5);
    k.box(
      'fold',
      'fabric',
      shade(c.main, 0.96),
      -w / 2 + 2,
      -d / 2 + 2,
      h * 0.5,
      w / 2 - 2,
      d / 2 - 2,
      h,
    );
    k.box(
      'hem',
      'fabric',
      shade(c.main, 0.85),
      -w / 2,
      d / 2 - 0.2,
      h * 0.1,
      w / 2,
      d / 2 + 0.6,
      h * 0.45,
    );
    k.box(
      'hem',
      'fabric',
      shade(c.main, 0.85),
      -w / 2 + 2,
      d / 2 - 2.2,
      h * 0.55,
      w / 2 - 2,
      d / 2 - 1.4,
      h * 0.95,
    );
    return;
  }
  if (kind === 'rollercover') {
    for (let i = 0; i < 3; i++) {
      const y = -d * 0.3 + i * d * 0.3;
      k.tube('nap', 'fabric', '#f2f2ee', v(-w / 2, y, h / 2), v(w / 2, y, h / 2), h * 0.45, 14);
      k.tube(
        'core',
        'matte',
        '#8a6a45',
        v(-w / 2 - 0.6, y, h / 2),
        v(w / 2 + 0.6, y, h / 2),
        h * 0.22,
        10,
      );
    }
    return;
  }
  if (kind === 'roller') {
    // the tray: a ramp and a well; the roller on its frame lying across
    k.box('well', 'gloss', '#8a8f94', -w / 2, -d / 2, 0, w / 2, -d * 0.1, h * 0.55);
    k.bar('ramp', 'gloss', '#8a8f94', v(0, -d * 0.1, h * 0.55), v(0, d / 2, 2), w, 2, v(1, 0, 0));
    k.tube(
      'nap',
      'fabric',
      '#f2f2ee',
      v(-w * 0.3, d * 0.2, h * 0.6),
      v(w * 0.3, d * 0.2, h * 0.6),
      h * 0.4,
      14,
    );
    k.tube(
      'frame',
      'metal',
      STEEL,
      v(-w * 0.34, d * 0.2, h * 0.6),
      v(w * 0.38, d * 0.2, h * 0.6),
      2,
      6,
    );
    k.tube(
      'handle',
      'rubber',
      '#2f6fd6',
      v(w * 0.38, d * 0.2, h * 0.6),
      v(w * 0.48, d * 0.2, h * 0.6),
      h * 0.12,
      8,
    );
    return;
  }
  // an angled sash brush
  k.box('handle', 'wood', '#8a6a45', -w * 0.18, -d * 0.2, h * 0.5, w * 0.18, d * 0.2, h);
  k.box('ferrule', 'metal', STEEL, -w * 0.4, -d * 0.4, h * 0.3, w * 0.4, d * 0.4, h * 0.5);
  for (let i = 0; i < 4; i++)
    k.box(
      'bristle',
      'fabric',
      i % 2 ? '#e8dcc0' : '#f2e8d0',
      -w * 0.4 + i * (w * 0.2),
      -d * 0.38,
      0,
      -w * 0.4 + (i + 1) * (w * 0.2),
      d * 0.38 - (i === 0 || i === 3 ? 4 : 0),
      h * 0.3,
    );
  k.box('tip', 'fabric', '#c9b48a', -w * 0.4, -d * 0.38, 0, w * 0.4, d * 0.38, 2);
};

/**
 * Safety and jobsite gear: `masks` (a carton of N95 masks with a window), `glasses` (a pair of safety glasses: two lenses, a frame and arms),
 * `gloves` (a pair of work gloves: palm, four fingers and a thumb each), `bags` (a carton of contractor bags), `ladder` (a step ladder: two
 * rails, steps, spreaders and a top), `scaffold` (a rolling scaffold tower: end frames, braces, a deck and castors).
 */
export const safetyGear: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'masks';
  if (kind === 'masks' || kind === 'bags') {
    k.box(
      'carton',
      'matte',
      kind === 'bags' ? '#2b2d30' : '#e8e8e4',
      -w / 2,
      -d / 2,
      0,
      w / 2,
      d / 2,
      h,
    );
    k.box(
      'band',
      'matte',
      kind === 'bags' ? '#e0a82a' : '#2f6fd6',
      -w / 2 - 0.2,
      d / 2 - 0.1,
      h * 0.5,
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
      h * 0.1,
      w * 0.3,
      d / 2 + 0.4,
      h * 0.4,
    );
    k.box('flap', 'matte', '#c9c9c4', -w / 2, -d / 2, h - 0.6, w / 2, d / 2, h);
    return;
  }
  if (kind === 'glasses') {
    for (const s of [-1, 1]) {
      k.disc('lens', 'glass', '#d6e8f0', s * w * 0.22, 0, w * 0.16, 0, h * 0.7, 16);
      k.tube(
        'rim',
        'gloss',
        '#2f6fd6',
        v(s * w * 0.22, 0, h * 0.7),
        v(s * w * 0.22, 0, h * 0.8),
        w * 0.17,
        16,
      );
      k.box(
        'arm',
        'rubber',
        '#2f6fd6',
        s * w * 0.44 - 1.5,
        0,
        0,
        s * w * 0.44 + 1.5,
        d / 2,
        h * 0.2,
      );
    }
    k.box('bridge', 'gloss', '#2f6fd6', -w * 0.08, -1.5, h * 0.4, w * 0.08, 1.5, h * 0.55);
    return;
  }
  if (kind === 'gloves') {
    for (const s of [-1, 1]) {
      const cx = s * w * 0.25;
      k.box('palm', 'fabric', '#a07a38', cx - w * 0.2, -d * 0.1, 0, cx + w * 0.2, d * 0.3, h);
      for (let i = 0; i < 4; i++)
        k.box(
          'finger',
          'fabric',
          '#a07a38',
          cx - w * 0.2 + i * (w * 0.1),
          d * 0.3,
          0,
          cx - w * 0.2 + (i + 1) * (w * 0.1) - 1,
          d * 0.5,
          h * 0.85,
        );
      k.box(
        'thumb',
        'fabric',
        '#a07a38',
        cx - s * w * 0.3 - w * 0.04,
        0,
        0,
        cx - s * w * 0.3 + w * 0.04,
        d * 0.3,
        h * 0.8,
      );
      k.box(
        'cuff',
        'fabric',
        '#2f6fd6',
        cx - w * 0.2,
        -d * 0.4,
        0,
        cx + w * 0.2,
        -d * 0.1,
        h * 1.0,
      );
    }
    return;
  }
  if (kind === 'ladder') {
    // a step ladder (A-frame): front rails with steps and a back leg set, spreaders and a top cap; the ladder stands on x (width) and y (depth) with height z
    const rail = 20;
    for (const s of [-1, 1]) {
      k.bar(
        'front-rail',
        'metal',
        '#e0a82a',
        v(s * (w / 2 - rail / 2), -d / 2 + 10, 0),
        v(s * (w / 2 - rail / 2), 0, h),
        rail,
        6,
        v(1, 0, 0),
      );
      k.bar(
        'back-rail',
        'metal',
        '#e0a82a',
        v(s * (w / 2 - rail / 2), d / 2 - 10, 0),
        v(s * (w / 2 - rail / 2), 0, h),
        rail,
        6,
        v(1, 0, 0),
      );
    }
    for (let i = 1; i <= 6; i++) {
      const f = i / 7.5;
      const y = -d / 2 + 10 + (d / 2 - 10) * f;
      k.box(
        'step',
        'metal',
        '#b9bcc0',
        -w / 2 + rail,
        y - 22,
        h * f - 3,
        w / 2 - rail,
        y + 22,
        h * f + 3,
      );
    }
    k.box('top', 'gloss', '#3a3d41', -w / 2, -d * 0.12, h - 25, w / 2, d * 0.12, h);
    k.bar(
      'spreader',
      'metal',
      '#8e9196',
      v(-w / 2 + rail, (-d / 2) * 0.3, h * 0.35),
      v(w / 2 - rail, (d / 2) * 0.3, h * 0.35),
      12,
      3,
      v(0, 0, 1),
    );
    return;
  }
  // scaffold tower: two end frames (uprights and rungs), cross braces, a plank deck and four castors
  const up = 44;
  // the castors stand just inside the tower's footprint, so the frames start a wheel's radius in
  const wh = 40;
  for (const y of [-d / 2 + wh, d / 2 - wh])
    for (const x of [-w / 2 + wh, w / 2 - wh]) {
      k.tube('upright', 'metal', '#8a8f94', v(x, y, 150), v(x, y, h), up / 2, 10);
      k.tube('castor-post', 'metal', '#5a5d62', v(x, y, 60), v(x, y, 150), up / 4, 8);
      k.disc('wheel', 'rubber', '#3a3d41', x, y, wh, 0, 60, 14);
    }
  for (const y of [-d / 2 + wh, d / 2 - wh])
    for (let i = 0; i < 4; i++)
      k.tube(
        'rung',
        'metal',
        '#8a8f94',
        v(-w / 2 + wh, y, 400 + i * 430),
        v(w / 2 - wh, y, 400 + i * 430),
        16,
        8,
      );
  for (const x of [-w / 2 + wh, w / 2 - wh])
    k.bar(
      'brace',
      'metal',
      '#8a8f94',
      v(x, -d / 2 + wh, 450),
      v(x, d / 2 - wh, 1500),
      22,
      4,
      v(1, 0, 0),
    );
  k.box(
    'deck',
    'wood',
    '#c8a56a',
    -w / 2 + up,
    -d / 2 + up,
    h - 90,
    w / 2 - up,
    d / 2 - up,
    h - 60,
  );
  void c;
};

/**
 * Building pieces: `jackpost` (an adjustable steel post: a round tube, a threaded screw jack with a handle collar and two plates),
 * `column` (a round porch column: a plinth, a fluted shaft with a swelling, and a capital), `wrap` (a PVC post wrap: a square sleeve with
 * a base and a cap trim), `silt` (a roll of silt fence: black fabric on its stakes), `wattle` (a straw wattle: a mesh tube of straw), `stakes` (a bundle of
 * wooden stakes), `sheet` (a clear panel; `ribs=1` a multiwall polycarbonate with ribs), `radon` (a PVC vent pipe with an in-line fan and
 * a sub-slab fitting), `weatherkit` (jamb seal strips, a sweep and a bag of nails), `sweep` (an aluminium door sweep with a vinyl blade), `foam` (a roll of foam tape).
 */
export const buildingPart: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'jackpost';
  const col = c.main;
  if (kind === 'jackpost') {
    const r = w / 2;
    k.box('base', 'metal', '#8a8f94', -w * 0.55, -w * 0.55, 0, w * 0.55, w * 0.55, 6);
    k.tube('sleeve', 'metal', col, v(0, 0, 6), v(0, 0, h * 0.62), r, 18);
    k.tube('inner', 'metal', shade(col, 1.12), v(0, 0, h * 0.62), v(0, 0, h - 8), r * 0.82, 16);
    for (let i = 0; i < 9; i++)
      k.tube(
        'thread',
        'metal',
        '#6c7076',
        v(0, 0, h * 0.62 + i * 8),
        v(0, 0, h * 0.62 + i * 8 + 3),
        r * 0.86,
        16,
      );
    k.tube('collar', 'metal', '#c0392b', v(0, 0, h * 0.5), v(0, 0, h * 0.58), r * 1.1, 12);
    k.tube('handle', 'metal', '#c0392b', v(-r * 1.1, 0, h * 0.54), v(r * 1.1, 0, h * 0.54), 3, 6);
    k.box('cap', 'metal', '#8a8f94', -w * 0.55, -w * 0.55, h - 8, w * 0.55, w * 0.55, h);
    return;
  }
  if (kind === 'column') {
    const r = w / 2;
    k.box('plinth', 'matte', col, -r * 1.05, -r * 1.05, 0, r * 1.05, r * 1.05, h * 0.04);
    k.disc('base', 'matte', col, 0, 0, r * 1.0, h * 0.04, h * 0.08, 24);
    k.tube('shaft', 'matte', col, v(0, 0, h * 0.08), v(0, 0, h * 0.9), r * 0.9, 24);
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * Math.PI * 2;
      k.tube(
        'flute',
        'matte',
        shade(col, 0.88),
        v(Math.cos(t) * r * 0.88, Math.sin(t) * r * 0.88, h * 0.12),
        v(Math.cos(t) * r * 0.88, Math.sin(t) * r * 0.88, h * 0.86),
        2.4,
        6,
      );
    }
    k.disc('neck', 'matte', shade(col, 1.04), 0, 0, r * 1.0, h * 0.9, h * 0.93, 24);
    k.box('capital', 'matte', col, -r * 1.05, -r * 1.05, h * 0.93, r * 1.05, r * 1.05, h);
    return;
  }
  if (kind === 'wrap') {
    const t = 3;
    for (const [x0, y0, x1, y1] of [
      [-w / 2, -d / 2, w / 2, -d / 2 + t],
      [-w / 2, d / 2 - t, w / 2, d / 2],
      [-w / 2, -d / 2, -w / 2 + t, d / 2],
      [w / 2 - t, -d / 2, w / 2, d / 2],
    ] as const)
      k.box('sleeve', 'gloss', col, x0, y0, h * 0.06, x1, y1, h * 0.94);
    k.box(
      'base',
      'gloss',
      shade(col, 0.96),
      -w / 2 - 6,
      -d / 2 - 6,
      0,
      w / 2 + 6,
      d / 2 + 6,
      h * 0.06,
    );
    k.box(
      'cap',
      'gloss',
      shade(col, 0.96),
      -w / 2 - 6,
      -d / 2 - 6,
      h * 0.94,
      w / 2 + 6,
      d / 2 + 6,
      h,
    );
    return;
  }
  if (kind === 'silt') {
    k.box('fabric', 'fabric', '#2b2d30', -w / 2, -d * 0.08, 0, w / 2, d * 0.08, h * 0.9);
    for (const x of [-w * 0.4, 0, w * 0.4])
      k.box('stake', 'wood', '#c9a46a', x - 4, -d * 0.12, 0, x + 4, d * 0.12 - 1, h);
    k.box('top', 'fabric', '#e0a82a', -w / 2, -d * 0.09, h * 0.84, w / 2, d * 0.09, h * 0.9);
    return;
  }
  if (kind === 'wattle') {
    k.tube('straw', 'matte', '#c9b27a', v(0, 0, 0), v(0, 0, h), w / 2, 14);
    for (let i = 0; i < 6; i++)
      k.tube(
        'mesh',
        'fabric',
        '#8a8f94',
        v(0, 0, i * (h / 6)),
        v(0, 0, i * (h / 6) + 2),
        w / 2 + 0.6,
        14,
      );
    return;
  }
  if (kind === 'stakes') {
    for (let i = 0; i < 6; i++) {
      const x = ((i % 3) - 1) * w * 0.28;
      const y = (Math.floor(i / 3) - 0.5) * d * 0.4;
      k.box('stake', 'wood', '#c9a46a', x - 5, y - 5, h * 0.05, x + 5, y + 5, h);
      k.box('point', 'wood', '#b88c52', x - 3, y - 3, 0, x + 3, y + 3, h * 0.05);
    }
    k.tube(
      'strap',
      'metal',
      '#2f6fd6',
      v(0, 0, h * 0.5),
      v(0, 0, h * 0.5 + 6),
      Math.max(w, d) * 0.5,
      16,
    );
    return;
  }
  if (kind === 'sheet') {
    k.box('sheet', 'glass', '#d6e8f0', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    if ((a['ribs'] ?? '0') === '1') {
      const n = Math.floor(w / 100);
      for (let i = 1; i < n; i++)
        k.box(
          'rib',
          'glass',
          '#c0d8e4',
          -w / 2 + i * (w / n) - 0.8,
          -d / 2,
          h,
          -w / 2 + i * (w / n) + 0.8,
          d / 2,
          h + 0.3,
        );
    }
    k.box('film', 'matte', '#2f6fd6', -w / 2, -d / 2, h, -w / 2 + 40, d / 2, h + 0.2);
    return;
  }
  if (kind === 'radon') {
    k.tube('riser', 'gloss', '#f2f2ee', v(0, 0, 0), v(0, 0, h * 0.5), w * 0.1, 14);
    k.tube('fan', 'gloss', '#3a3d41', v(0, 0, h * 0.5), v(0, 0, h * 0.7), w * 0.18, 16);
    k.tube('riser', 'gloss', '#f2f2ee', v(0, 0, h * 0.7), v(0, 0, h), w * 0.1, 14);
    k.box('gauge', 'gloss', '#2f6fd6', w * 0.1, -d * 0.1, h * 0.25, w * 0.3, d * 0.1, h * 0.38);
    k.tube('slab-fitting', 'gloss', '#f2f2ee', v(0, 0, 0), v(0, 0, 10), w * 0.17, 16);
    return;
  }
  if (kind === 'weatherkit') {
    for (const [y, z] of [
      [-d * 0.3, 0],
      [d * 0.3, 0],
    ] as const)
      k.box('seal', 'rubber', '#4a4d52', -w / 2, y - 6, z, w / 2, y + 6, 14);
    k.box('sweep', 'metal', '#c8ccd0', -w * 0.45, -4, h * 0.35, w * 0.45, 4, h * 0.65);
    k.box('nails', 'matte', '#e8e8e4', w * 0.38, -d * 0.4, h * 0.65, w * 0.5, d * 0.4, h);
    return;
  }
  if (kind === 'sweep') {
    k.box('track', 'metal', '#c8ccd0', -w / 2, -d / 2, h * 0.3, w / 2, d / 2, h);
    k.box('blade', 'rubber', '#26272a', -w / 2, -d * 0.2, 0, w / 2, d * 0.2, h * 0.32);
    for (const x of [-w * 0.4, -w * 0.15, w * 0.15, w * 0.4])
      k.tube('hole', 'matte', DARK, v(x, 0, h * 0.95), v(x, 0, h + 0.2), 2.2, 6);
    return;
  }
  // foam tape roll
  k.tube('roll', 'rubber', '#26272a', v(0, 0, 0), v(0, 0, h), Math.min(w, d) / 2, 20);
  k.tube('core', 'matte', '#e8e8e4', v(0, 0, -0.2), v(0, 0, h + 0.2), Math.min(w, d) * 0.2, 12);
};

/**
 * Site and yard items: `panel` (a fence panel: rails and boards; `style` picket or privacy), `gate` (a framed gate with a brace, boards and
 * two hinges), `metalpost` (a galvanised round post with a cap), `postcap` (a pyramid post cap), `sprinkler` (a pop-up sprinkler: a body, a riser
 * and a nozzle cap), `drip` (a coil of drip tubing), `pathlight` (a stake, a stem and a hooded lamp), `mailbox` (a post, an arm and a mailbox),
 * `numbers` (four house numerals on a bar), `plant` (a generic plant: `form` shrub, tree, grass or perennial).
 */
export const siteItem: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'panel';
  const col = c.main;
  if (kind === 'panel' || kind === 'gate') {
    const privacy = (a['style'] ?? 'picket') === 'privacy';
    const bw = privacy ? 140 : 89;
    const gap = privacy ? 2 : 50;
    const n = Math.max(2, Math.floor(w / (bw + gap)));
    const pitch = (w - bw) / (n - 1);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + i * pitch;
      k.box(
        'board',
        'wood',
        col,
        x,
        -d / 2,
        privacy ? h * 0.04 : h * 0.1,
        x + bw,
        d / 2,
        h * (privacy ? 1 : 0.96),
      );
      if (!privacy)
        k.box(
          'point',
          'wood',
          shade(col, 1.06),
          x + bw * 0.3,
          -d / 2,
          h * 0.96,
          x + bw * 0.7,
          d / 2,
          h,
        );
    }
    for (const z of [h * 0.18, h * 0.78])
      k.box('rail', 'wood', shade(col, 0.82), -w / 2, 0, z, w / 2, d / 2, z + 89);
    if (kind === 'gate') {
      k.bar(
        'brace',
        'wood',
        shade(col, 0.8),
        v(-w / 2, d / 4, h * 0.18 + 40),
        v(w / 2, d / 4, h * 0.78 + 40),
        89,
        20,
        v(0, 1, 0),
      );
      for (const z of [h * 0.18 + 30, h * 0.78 + 30]) {
        k.box('hinge', 'metal', '#3a3d41', -w / 2, d / 2 - 4, z, -w / 2 + 200, d / 2, z + 36);
        k.tube(
          'pin',
          'metal',
          '#3a3d41',
          v(-w / 2 + 6, d / 2 - 2, z - 10),
          v(-w / 2 + 6, d / 2 - 2, z + 46),
          5,
          8,
        );
      }
      k.box(
        'latch',
        'metal',
        '#3a3d41',
        w / 2 - 110,
        d / 2 - 6,
        h * 0.5,
        w / 2 - 10,
        d / 2,
        h * 0.5 + 40,
      );
    }
    return;
  }
  if (kind === 'metalpost') {
    k.tube('post', 'metal', '#a4a8ac', v(0, 0, 0), v(0, 0, h - 14), w / 2, 14);
    k.tube('cap', 'metal', '#8e9196', v(0, 0, h - 14), v(0, 0, h), w * 0.56, 14);
    for (const z of [h * 0.3, h * 0.55, h * 0.8])
      k.tube('hole', 'matte', DARK, v(-w / 2 - 0.3, 0, z), v(w / 2 + 0.3, 0, z), 4, 6);
    return;
  }
  if (kind === 'postcap') {
    k.box('skirt', 'wood', col, -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.35);
    k.box('mid', 'wood', col, -w * 0.4, -d * 0.4, h * 0.35, w * 0.4, d * 0.4, h * 0.6);
    k.box('top', 'wood', col, -w * 0.22, -d * 0.22, h * 0.6, w * 0.22, d * 0.22, h * 0.85);
    k.box('tip', 'wood', shade(col, 1.06), -w * 0.07, -d * 0.07, h * 0.85, w * 0.07, d * 0.07, h);
    return;
  }
  if (kind === 'sprinkler') {
    k.tube('body', 'gloss', '#2b2d30', v(0, 0, 0), v(0, 0, h * 0.8), w * 0.4, 16);
    k.tube('riser', 'metal', '#c9c9c4', v(0, 0, h * 0.8), v(0, 0, h * 0.97), w * 0.12, 10);
    k.tube('cap', 'gloss', '#2f9d4a', v(0, 0, h * 0.8), v(0, 0, h), w * 0.46, 16);
    k.tube('nozzle', 'gloss', '#c0392b', v(0, 0, h * 0.97), v(0, 0, h), w * 0.1, 8);
    k.tube('thread', 'gloss', '#2b2d30', v(0, 0, 0), v(0, 0, 10), w * 0.3, 10);
    return;
  }
  if (kind === 'drip') {
    for (let i = 0; i < 5; i++)
      k.tube(
        'coil',
        'rubber',
        '#26272a',
        v(0, 0, i * 11 + 2),
        v(0, 0, i * 11 + 11),
        w * (1.5 + i * 0.02),
        20,
      );
    k.tube('hole', 'matte', '#8e9196', v(0, 0, -0.1), v(0, 0, h + 0.1), w * 0.6, 12);
    return;
  }
  if (kind === 'pathlight') {
    k.tube('stake', 'gloss', '#2b2d30', v(0, 0, 0), v(0, 0, h * 0.18), w * 0.06, 8);
    k.tube('stem', 'metal', '#3a3d41', v(0, 0, h * 0.18), v(0, 0, h * 0.8), w * 0.05, 10);
    k.disc('lamp', 'glass', '#f8e7a8', 0, 0, w * 0.2, h * 0.8, h * 0.9, 14);
    k.disc('hood', 'metal', '#3a3d41', 0, 0, w * 0.45, h * 0.9, h * 0.94, 16);
    k.disc('cap', 'metal', '#3a3d41', 0, 0, w * 0.25, h * 0.94, h, 14);
    return;
  }
  if (kind === 'mailbox') {
    k.box('post', 'wood', col, -d * 0.04, -d * 0.04, 0, d * 0.04, d * 0.04, h * 0.88);
    k.box('arm', 'wood', col, -d * 0.04, -d * 0.04, h * 0.8, d * 0.04, d * 0.5, h * 0.84);
    k.box('shelf', 'wood', col, -w / 2, d * 0.1, h * 0.84, w / 2, d * 0.5, h * 0.86);
    k.box('box', 'metal', '#2f3235', -w * 0.4, d * 0.12, h * 0.86, w * 0.4, d * 0.48, h * 0.98);
    k.box('flag', 'gloss', '#c0392b', w * 0.4, d * 0.2, h * 0.9, w * 0.43, d * 0.22, h * 1.0);
    k.box('door', 'metal', '#3a3d41', -w * 0.4, d * 0.46, h * 0.88, w * 0.4, d * 0.48, h * 0.97);
    return;
  }
  if (kind === 'numbers') {
    k.box('bar', 'matte', '#26272a', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.14);
    for (let i = 0; i < 4; i++) {
      const x = -w / 2 + (i + 0.5) * (w / 4);
      k.box('digit', 'metal', '#c8ccd0', x - 10, -d / 2, h * 0.14, x + 10, d / 2, h);
      k.box(
        'counter',
        'matte',
        '#26272a',
        x - 4,
        -d / 2 - 0.2,
        h * 0.4,
        x + 4,
        d / 2 + 0.2,
        h * 0.7,
      );
    }
    return;
  }
  // plants: a trunk or stems, and foliage in stacked blobs
  const form = a['form'] ?? 'shrub';
  const green = col.length === 7 ? col : '#3f7d3a';
  const r = Math.min(w, d) / 2;
  if (form === 'tree') {
    k.tube('trunk', 'wood', '#6b4a2a', v(0, 0, 0), v(0, 0, h * 0.5), r * 0.07, 10);
    for (const [zr, rr, t] of [
      [0.42, 0.55, 0.9],
      [0.62, 0.8, 1.0],
      [0.82, 0.6, 1.1],
      [0.9, 0.35, 1.2],
    ] as const)
      k.disc('crown', 'matte', shade(green, t), 0, 0, r * rr, h * (zr - 0.14), h * (zr + 0.1), 14);
    return;
  }
  if (form === 'grass') {
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * Math.PI * 2;
      k.bar(
        'blade',
        'matte',
        shade(green, 0.9 + (i % 3) * 0.1),
        v(Math.cos(t) * r * 0.1, Math.sin(t) * r * 0.1, 0),
        v(Math.cos(t) * r * 0.85, Math.sin(t) * r * 0.85, h),
        14,
        1.5,
        v(Math.cos(t + 1.57), Math.sin(t + 1.57), 0),
      );
    }
    k.tube('pot', 'matte', '#6b4a2a', v(0, 0, 0), v(0, 0, h * 0.14), r * 0.35, 12);
    return;
  }
  k.tube('pot', 'matte', '#2a2b2e', v(0, 0, 0), v(0, 0, h * 0.2), r * 0.5, 14);
  k.tube('soil', 'matte', '#4a3a2a', v(0, 0, h * 0.2), v(0, 0, h * 0.22), r * 0.46, 14);
  for (const [zr, rr, t] of [
    [0.3, 0.9, 0.9],
    [0.52, 0.8, 1.0],
    [0.74, 0.55, 1.08],
    [0.9, 0.3, 1.14],
  ] as const)
    k.disc('foliage', 'matte', shade(green, t), 0, 0, r * rr, h * (zr - 0.12), h * (zr + 0.1), 14);
  if (form === 'perennial')
    for (let i = 0; i < 5; i++)
      k.tube(
        'bloom',
        'matte',
        '#d96aa0',
        v(Math.cos(i * 1.26) * r * 0.4, Math.sin(i * 1.26) * r * 0.4, h * 0.9),
        v(Math.cos(i * 1.26) * r * 0.4, Math.sin(i * 1.26) * r * 0.4, h),
        r * 0.09,
        8,
      );
};

/**
 * Plumbing units: `sumppump` (a cast-iron submersible pump: motor housing, volute, discharge, a float switch on a lead), `basin` (a sump basin:
 * a drum with an inlet hub and a lid with holes), `tank` (a water heater expansion tank: a blue tank with a dome, a stem and an air valve),
 * `gasflex` (a stainless gas connector: braided hose with a fitting at each end), `sediment` (a gas drip leg: a tee, a nipple and a cap),
 * `detector` (a plug-in gas detector: a case with a grille, an LED and two prongs), `hosebib` (a frost-free hose bib: flange, a long stem pipe,
 * a spout with a vacuum breaker and a wheel handle), `disposal` (a garbage disposal: a flange, a hopper, a motor and a discharge).
 */
export const plumbingUnit: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'sumppump';
  const r = Math.min(w, d) / 2;
  const brass = '#c8a24a';
  if (kind === 'sumppump') {
    k.tube('base', 'metal', '#3a3d41', v(0, 0, 0), v(0, 0, h * 0.14), r * 0.8, 16);
    k.tube('volute', 'metal', '#4a4d52', v(0, 0, h * 0.14), v(0, 0, h * 0.32), r * 0.85, 16);
    k.tube('motor', 'metal', '#3a3d41', v(0, 0, h * 0.32), v(0, 0, h * 0.78), r * 0.7, 18);
    k.tube('cap', 'metal', '#4a4d52', v(0, 0, h * 0.78), v(0, 0, h * 0.86), r * 0.5, 14);
    k.tube('handle', 'metal', '#5a5d62', v(-r * 0.4, 0, h * 0.86), v(r * 0.4, 0, h * 0.86), 5, 8);
    k.tube('discharge', 'metal', '#3a3d41', v(r * 0.2, 0, h * 0.5), v(r * 0.2, 0, h), r * 0.2, 12);
    k.box('float', 'gloss', '#e0a82a', r * 0.7, -r * 0.2, h * 0.34, r * 1.0, r * 0.2, h * 0.5);
    k.tube('lead', 'rubber', '#26272a', v(0, r * 0.7, h * 0.84), v(0, r, h * 0.92), 3, 6);
    return;
  }
  if (kind === 'basin') {
    k.tube('drum', 'gloss', '#2f3235', v(0, 0, 0), v(0, 0, h * 0.96), r, 24);
    k.tube('lid', 'gloss', '#3a3d41', v(0, 0, h * 0.96), v(0, 0, h), r * 1.02, 24);
    for (const [x, y, rr] of [
      [0, 0, 36],
      [r * 0.55, r * 0.3, 14],
      [-r * 0.5, -r * 0.2, 12],
    ] as const)
      k.tube('hole', 'matte', DARK, v(x, y, h - 0.1), v(x, y, h + 0.3), rr, 14);
    k.tube('inlet', 'gloss', '#3a3d41', v(-r, 0, h * 0.6), v(-r - 20, 0, h * 0.6), 30, 14);
    k.tube('rib', 'gloss', '#3a3d41', v(0, 0, h * 0.35), v(0, 0, h * 0.38), r * 1.03, 24);
    return;
  }
  if (kind === 'tank') {
    k.tube('shell', 'gloss', '#2f6fd6', v(0, 0, 30), v(0, 0, h * 0.82), r, 24);
    k.disc('dome', 'gloss', shade('#2f6fd6', 1.08), 0, 0, r * 0.8, h * 0.82, h * 0.93, 20);
    k.disc('crown', 'gloss', shade('#2f6fd6', 1.12), 0, 0, r * 0.4, h * 0.93, h * 0.98, 16);
    k.tube('valve', 'metal', '#3a3d41', v(0, 0, h * 0.98), v(0, 0, h), 5, 6);
    k.tube('stem', 'metal', brass, v(0, 0, 0), v(0, 0, 30), r * 0.14, 10);
    for (const s of [-1, 1])
      k.box('foot', 'gloss', '#1f4f9f', s * r * 0.8 - 4, -8, 28, s * r * 0.8 + 4, 8, 40);
    return;
  }
  if (kind === 'gasflex') {
    k.tube('hose', 'metal', '#c8ccd0', v(0, 0, 24), v(0, 0, h - 24), r * 0.75, 12);
    for (let i = 0; i < Math.floor(h / 60); i++)
      k.tube('braid', 'metal', '#a4a8ac', v(0, 0, 24 + i * 60), v(0, 0, 26 + i * 60), r * 0.8, 12);
    for (const z of [0, h - 24]) {
      k.tube('nut', 'metal', brass, v(0, 0, z), v(0, 0, z + 24), r * 1.1, 6);
      k.tube(
        'ferrule',
        'metal',
        STEEL,
        v(0, 0, z === 0 ? 24 : h - 30),
        v(0, 0, z === 0 ? 30 : h - 24),
        r * 0.9,
        10,
      );
    }
    return;
  }
  if (kind === 'sediment') {
    k.tube('tee', 'metal', '#3a3d41', v(0, 0, h * 0.75), v(0, 0, h), r * 0.75, 12);
    k.tube('side', 'metal', '#3a3d41', v(0, 0, h * 0.87), v(r * 1.4, 0, h * 0.87), r * 0.6, 12);
    k.tube('nipple', 'metal', '#3a3d41', v(0, 0, h * 0.2), v(0, 0, h * 0.75), r * 0.55, 12);
    k.tube('cap', 'metal', '#4a4d52', v(0, 0, 0), v(0, 0, h * 0.2), r * 0.8, 6);
    return;
  }
  if (kind === 'detector') {
    k.box('case', 'gloss', '#f2f2ee', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    for (let i = 0; i < 5; i++)
      k.box(
        'grille',
        'matte',
        '#c9c9c4',
        -w * 0.3,
        d / 2 - 0.2,
        h * 0.3 + i * (h * 0.1),
        w * 0.3,
        d / 2 + 0.4,
        h * 0.3 + i * (h * 0.1) + 2,
      );
    k.tube(
      'led',
      'gloss',
      '#3ad65a',
      v(w * 0.3, d / 2, h * 0.85),
      v(w * 0.3, d / 2 + 1.5, h * 0.85),
      2.4,
      8,
    );
    for (const s of [-1, 1])
      k.box(
        'prong',
        'metal',
        STEEL,
        s * 7 - 1.5,
        -d / 2 - 6,
        h * 0.5 - 6,
        s * 7 + 1.5,
        -d / 2,
        h * 0.5 + 6,
      );
    return;
  }
  if (kind === 'hosebib') {
    k.box('flange', 'metal', '#b9bcc0', -w * 0.04, -d * 0.4, h * 0.2, w * 0.0, d * 0.4, h * 0.8);
    k.tube('body', 'metal', brass, v(-w * 0.04, 0, h * 0.5), v(w * 0.55, 0, h * 0.5), d * 0.2, 14);
    k.tube('spout', 'metal', brass, v(w * 0.55, 0, h * 0.5), v(w * 0.55, 0, h * 0.1), d * 0.16, 12);
    k.tube(
      'breaker',
      'metal',
      shade(brass, 1.12),
      v(w * 0.4, 0, h * 0.68),
      v(w * 0.4, 0, h * 0.9),
      d * 0.2,
      12,
    );
    k.tube(
      'thread',
      'metal',
      '#8e9196',
      v(w * 0.55, 0, h * 0.1),
      v(w * 0.55, 0, h * 0.03),
      d * 0.2,
      12,
    );
    k.tube('stem', 'metal', STEEL, v(w * 0.2, 0, h * 0.5), v(w * 0.2, 0, h * 0.8), d * 0.07, 8);
    k.disc('wheel', 'metal', '#c0392b', w * 0.2, 0, d * 0.5, h * 0.8, h * 0.84, 6);
    return;
  }
  // disposal
  k.tube('flange', 'metal', STEEL, v(0, 0, h * 0.9), v(0, 0, h), r * 1.0, 22);
  k.tube('hopper', 'metal', '#b9bcc0', v(0, 0, h * 0.62), v(0, 0, h * 0.9), r * 0.85, 22);
  k.tube('grind', 'metal', '#8e9196', v(0, 0, h * 0.4), v(0, 0, h * 0.62), r * 0.9, 22);
  k.tube('motor', 'gloss', '#2f3235', v(0, 0, 0), v(0, 0, h * 0.4), r * 0.8, 22);
  k.tube('discharge', 'gloss', '#d8d8d4', v(0, 0, h * 0.5), v(r * 1.05, 0, h * 0.5), r * 0.2, 12);
  k.tube(
    'dishwasher',
    'rubber',
    '#26272a',
    v(0, 0, h * 0.6),
    v(-r * 0.95, 0, h * 0.6),
    r * 0.12,
    8,
  );
};

/**
 * Trim and strip goods, lying along y (the long way), `kind`: `tack` (a carpet tack strip: a plywood strip with angled pins), `seam` (a roll of
 * seam tape), `tmold` (a T-molding: a stem and a cap), `endcap`, `threshold` (a flat bar with a sloped edge and screw holes), `stairnose` (a stair nose: a
 * flat tread flange and a rounded nose), `schluter` (a metal edge trim: a leg and a rounded cap), `tee` (a ceiling grid tee: a bulb, a web and a flange),
 * `angle` (a ceiling wall angle), `ceilingtile` (an acoustic ceiling tile with a fissured face and a bevelled edge).
 */
export const trimStrip: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'tack';
  const col = c.main;
  // goods that are listed standing up (long in z): draw them lying along z in their own box, so the long axis is whichever is longest
  const longZ = h > Math.max(w, d);
  const L = longZ ? h : d;
  // the height of the profile (its y when the goods stand long in z)
  const H = longZ ? d : h;
  const bar = (
    x0: number,
    x1: number,
    a0: number,
    a1: number,
    cls: 'wood' | 'metal' | 'matte' | 'gloss',
    color: string,
    role: string,
  ): void => {
    if (longZ) k.box(role, cls, color, x0, a0 - d / 2, 0, x1, a1 - d / 2, L);
    else k.box(role, cls, color, x0, -L / 2, a0, x1, L / 2, a1);
  };
  if (kind === 'seam') {
    k.tube('roll', 'matte', '#c9c9c4', v(0, 0, 0), v(0, 0, h), Math.min(w, d) / 2, 16);
    k.tube('core', 'matte', '#8a6a45', v(0, 0, -0.1), v(0, 0, h + 0.1), Math.min(w, d) * 0.2, 10);
    return;
  }
  if (kind === 'ceilingtile') {
    k.box('tile', 'matte', '#f2f2ee', -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.box('edge', 'matte', '#e0e0dc', -w / 2, -d / 2, h - 3, w / 2, -d / 2 + 6, h);
    k.box('edge', 'matte', '#e0e0dc', -w / 2, d / 2 - 6, h - 3, w / 2, d / 2, h);
    k.box('edge', 'matte', '#e0e0dc', -w / 2, -d / 2, h - 3, -w / 2 + 6, d / 2, h);
    k.box('edge', 'matte', '#e0e0dc', w / 2 - 6, -d / 2, h - 3, w / 2, d / 2, h);
    for (let i = 0; i < 24; i++)
      k.box(
        'fissure',
        'matte',
        '#c9c9c4',
        -w * 0.45 + (i % 6) * (w * 0.17),
        -d * 0.45 + Math.floor(i / 6) * (d * 0.23),
        -0.01,
        -w * 0.45 + (i % 6) * (w * 0.17) + 22,
        -d * 0.45 + Math.floor(i / 6) * (d * 0.23) + 3,
        0.3,
      );
    return;
  }
  if (kind === 'tack') {
    bar(-w / 2, w / 2, 0, H, 'wood', '#c9a46a', 'strip');
    const n = Math.floor(L / 40);
    for (let i = 0; i < n; i++) {
      const p = -L / 2 + (i + 0.5) * (L / n);
      k.tube(
        'pin',
        'metal',
        STEEL,
        longZ ? v(w * 0.2, d / 2 - 2, p + L / 2) : v(w * 0.2, p, H),
        longZ ? v(w * 0.2, d / 2 + 6, p + L / 2) : v(w * 0.2, p + 4, H + 8),
        0.9,
        4,
      );
    }
    return;
  }
  if (kind === 'tmold') {
    bar(-w * 0.1, w * 0.1, 0, H * 0.5, 'metal', shade(col, 0.9), 'stem');
    bar(-w / 2, w / 2, H * 0.5, H, 'wood', col, 'cap');
    return;
  }
  if (kind === 'endcap') {
    bar(-w / 2, w / 2, H * 0.5, H, 'wood', col, 'cap');
    bar(-w / 2, -w * 0.1, 0, H * 0.5, 'metal', shade(col, 0.9), 'stem');
    return;
  }
  if (kind === 'threshold') {
    bar(-w / 2, w / 2, 0, H * 0.6, 'wood', col, 'bar');
    bar(-w / 2, -w * 0.25, H * 0.6, H, 'wood', shade(col, 1.04), 'slope');
    bar(-w * 0.25, w * 0.1, H * 0.6, H * 0.85, 'wood', shade(col, 1.04), 'slope');
    bar(w * 0.1, w / 2, H * 0.6, H * 0.7, 'wood', shade(col, 1.04), 'slope');
    return;
  }
  if (kind === 'stairnose') {
    bar(-w / 2, w / 2, H * 0.6, H, 'wood', col, 'tread');
    bar(-w / 2, -w * 0.15, 0, H * 0.6, 'wood', shade(col, 0.95), 'nose');
    bar(-w / 2 - 2, -w * 0.15, H * 0.2, H * 0.5, 'wood', shade(col, 1.02), 'round');
    return;
  }
  if (kind === 'schluter') {
    bar(-w / 2, -w / 2 + 1.2, 0, H * 0.8, 'metal', '#c8ccd0', 'leg');
    bar(-w / 2, w / 2, H * 0.8 - 0.1, H, 'metal', '#d8dadc', 'cap');
    bar(-w / 2, w / 2, 0, 1.2, 'metal', '#b9bcc0', 'flange');
    return;
  }
  if (kind === 'tee') {
    bar(-w / 2, w / 2, 0, 3, 'matte', '#f2f2ee', 'flange');
    bar(-1.2, 1.2, 3, H - 6, 'matte', '#f2f2ee', 'web');
    bar(-w * 0.2, w * 0.2, H - 6, H, 'matte', '#f2f2ee', 'bulb');
    return;
  }
  bar(-w / 2, w / 2, 0, 2, 'matte', '#f2f2ee', 'leg');
  bar(-w / 2, -w / 2 + 2, 0, H, 'matte', '#f2f2ee', 'leg');
};
