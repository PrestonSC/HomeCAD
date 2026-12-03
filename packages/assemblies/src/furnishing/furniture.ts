import type { Model } from './appliances';
import { doorFront } from './cabinets';
import { IN, shade } from './kit';

const num = (a: Readonly<Record<string, string>>, key: string, dflt: number): number =>
  a[key] === undefined ? dflt : Number(a[key]);

/** A bed: legs and rails, a headboard at the back (-y), a footboard, a mattress, pillows and a duvet. `bunk=1` stacks a second one. */
export const bed: Model = (k, { w, d, h }, c, a) => {
  const x0 = -w / 2;
  const x1 = w / 2;
  const rail = 300;
  const post = 70;
  const head = Math.max(h, 700);
  const mat = 250;
  const levels = a['bunk'] === '1' ? [0, 1250] : [0];
  for (const lift of levels) {
    k.box(
      'leg',
      'wood',
      c.main,
      x0,
      -d / 2,
      lift,
      x0 + post,
      -d / 2 + post,
      lift + (lift ? 300 : head * 0.5),
    );
    k.box(
      'leg',
      'wood',
      c.main,
      x1 - post,
      -d / 2,
      lift,
      x1,
      -d / 2 + post,
      lift + (lift ? 300 : head * 0.5),
    );
    k.box(
      'leg',
      'wood',
      c.main,
      x0,
      d / 2 - post,
      lift,
      x0 + post,
      d / 2,
      lift + (lift ? 300 : rail + 120),
    );
    k.box(
      'leg',
      'wood',
      c.main,
      x1 - post,
      d / 2 - post,
      lift,
      x1,
      d / 2,
      lift + (lift ? 300 : rail + 120),
    );
    k.box(
      'rail',
      'wood',
      shade(c.main, 0.95),
      x0 + 10,
      -d / 2 + post,
      lift + rail - 120,
      x0 + 50,
      d / 2 - post,
      lift + rail + 20,
    );
    k.box(
      'rail',
      'wood',
      shade(c.main, 0.95),
      x1 - 50,
      -d / 2 + post,
      lift + rail - 120,
      x1 - 10,
      d / 2 - post,
      lift + rail + 20,
    );
    k.box(
      'slats',
      'wood',
      shade(c.main, 0.8),
      x0 + 50,
      -d / 2 + post,
      lift + rail - 40,
      x1 - 50,
      d / 2 - post,
      lift + rail - 10,
    );
    const top = lift + rail;
    k.box(
      'mattress',
      'fabric',
      '#f1eee6',
      x0 + 50,
      -d / 2 + post + 10,
      top,
      x1 - 50,
      d / 2 - 20,
      top + mat,
    );
    k.box(
      'mattress-edge',
      'fabric',
      '#d8d3c6',
      x0 + 50,
      -d / 2 + post + 10,
      top + mat * 0.45,
      x1 - 50,
      d / 2 - 20,
      top + mat * 0.5,
    );
    const t = top + mat;
    const pw = Math.min(700, (w - 140) / (w > 1300 ? 2 : 1) - 40);
    const pillows = w > 1300 ? 2 : 1;
    for (let i = 0; i < pillows; i++) {
      const cx = pillows === 1 ? 0 : (i === 0 ? -1 : 1) * (w / 4 - 10);
      k.box(
        'pillow',
        'fabric',
        '#faf9f4',
        cx - pw / 2,
        -d / 2 + post + 40,
        t,
        cx + pw / 2,
        -d / 2 + post + 40 + 380,
        t + 120,
      );
    }
    // the duvet over the lower two thirds, hanging a little over the sides
    k.box(
      'duvet',
      'fabric',
      a['duvet'] ?? '#aab6c4',
      x0 + 38,
      -d / 2 + post + 480,
      t,
      x1 - 38,
      d / 2 - 5,
      t + 70,
    );
    k.box(
      'duvet-fold',
      'fabric',
      shade(a['duvet'] ?? '#aab6c4', 1.15),
      x0 + 38,
      -d / 2 + post + 440,
      t,
      x1 - 38,
      -d / 2 + post + 480,
      t + 80,
    );
  }
  // the headboard, taller than the rest, and the footboard
  k.box('headboard', 'wood', c.main, x0, -d / 2, 150, x1, -d / 2 + 55, head);
  k.box(
    'headboard-panel',
    'wood',
    shade(c.main, 1.1),
    x0 + 70,
    -d / 2 + 55,
    head * 0.45,
    x1 - 70,
    -d / 2 + 62,
    head - 70,
  );
  if (a['bunk'] === '1') {
    k.box(
      'guard',
      'wood',
      c.main,
      x0,
      -d / 2 + post,
      1250 + rail + mat,
      x0 + 30,
      d / 2 - post,
      1250 + rail + mat + 220,
    );
    k.box(
      'ladder',
      'wood',
      shade(c.main, 0.9),
      x1 - 20,
      d / 2 - 300,
      0,
      x1 + 8,
      d / 2 - 260,
      1250 + rail,
    );
    k.box(
      'ladder',
      'wood',
      shade(c.main, 0.9),
      x1 - 20,
      d / 2 - 180,
      0,
      x1 + 8,
      d / 2 - 140,
      1250 + rail,
    );
  } else {
    k.box('footboard', 'wood', c.main, x0, d / 2 - 50, 100, x1, d / 2, rail + 220);
  }
};

export const crib: Model = (k, { w, d, h }, c) => {
  const x0 = -w / 2;
  const x1 = w / 2;
  k.box('mattress', 'fabric', '#f1eee6', x0 + 30, -d / 2 + 30, 300, x1 - 30, d / 2 - 30, 380);
  for (const x of [x0, x1 - 40])
    for (const y of [-d / 2, d / 2 - 40]) k.box('post', 'wood', c.main, x, y, 0, x + 40, y + 40, h);
  k.box('rail-top', 'wood', c.main, x0, -d / 2, h - 40, x1, -d / 2 + 40, h);
  k.box('rail-top', 'wood', c.main, x0, d / 2 - 40, h - 40, x1, d / 2, h);
  k.box('rail-top', 'wood', c.main, x0, -d / 2, h - 40, x0 + 40, d / 2, h);
  k.box('rail-top', 'wood', c.main, x1 - 40, -d / 2, h - 40, x1, d / 2, h);
  for (const side of [x0, x1 - 16]) {
    for (let y = -d / 2 + 70; y < d / 2 - 60; y += 70)
      k.box('slat', 'wood', c.main, side, y, 250, side + 16, y + 18, h - 40);
  }
  for (let x = x0 + 70; x < x1 - 60; x += 70) {
    k.box('slat', 'wood', c.main, x, d / 2 - 22, 250, x + 18, d / 2, h - 40);
    k.box('slat', 'wood', c.main, x, -d / 2, 250, x + 18, -d / 2 + 22, h - 40);
  }
};

/**
 * A chest of drawers, nightstand, dresser or TV stand: a case on a plinth or legs, a grid of drawer fronts with knobs, and a top that overhangs.
 * `cols`, `rows`; `legs=1` for legs; `doors=1` swaps the drawers for doors with an open middle (a media console).
 */
export const chest: Model = (k, { w, d, h }, c, a) => {
  const x0 = -w / 2;
  const x1 = w / 2;
  const front = d / 2;
  const legs = a['legs'] === '1';
  const foot = legs ? Math.min(150, h * 0.22) : 70;
  const topT = 30;
  const cols = num(a, 'cols', 1);
  const rows = num(a, 'rows', 3);
  const t = 18;
  if (legs) {
    for (const x of [x0 + 5, x1 - 45])
      for (const y of [-d / 2 + 5, front - 45])
        k.box('leg', 'wood', shade(c.main, 0.9), x, y, 0, x + 40, y + 40, foot);
  } else
    k.box('plinth', 'wood', shade(c.main, 0.8), x0 + 20, -d / 2 + 20, 0, x1 - 20, front - 15, foot);
  const top = h - topT;
  k.box('case', 'wood', shade(c.main, 0.92), x0, -d / 2, foot, x1, front - 20, top);
  k.box('top', 'wood', shade(c.main, 1.05), x0 - 12, -d / 2 - 12, top, x1 + 12, front + 20, h);
  const gap = 4;
  const fx0 = x0 + t;
  const fx1 = x1 - t;
  const z0 = foot + t;
  const z1 = top - 6;
  if (a['doors'] === '1') {
    // an open middle bay with a dark back, a door either side
    const dw = (fx1 - fx0) * 0.3;
    k.box(
      'bay',
      'matte',
      '#1c1c1c',
      fx0 + dw + gap,
      front - 20,
      z0,
      fx1 - dw - gap,
      front - 18,
      z1,
    );
    k.box(
      'shelf',
      'wood',
      c.main,
      fx0 + dw,
      -d / 2,
      (z0 + z1) / 2,
      fx1 - dw,
      front - 20,
      (z0 + z1) / 2 + 16,
    );
    doorFront(k, c, fx0, fx0 + dw, z0, z1, front, 20);
    doorFront(k, c, fx1 - dw, fx1, z0, z1, front, 20);
    k.pull(fx0 + dw - 25, front, (z0 + z1) / 2 - 60, 120, '#b0b0b0', true);
    k.pull(fx1 - dw + 25, front, (z0 + z1) / 2 - 60, 120, '#b0b0b0', true);
    return;
  }
  const dw = (fx1 - fx0 - gap * (cols - 1)) / cols;
  const dh = (z1 - z0 - gap * (rows - 1)) / rows;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const xa = fx0 + i * (dw + gap);
      const za = z0 + j * (dh + gap);
      k.box('drawer', 'wood', c.main, xa, front - 20, za, xa + dw, front, za + dh);
      k.box(
        'drawer-panel',
        'wood',
        shade(c.main, 1.08),
        xa + 25,
        front,
        za + 22,
        xa + dw - 25,
        front + 4,
        za + dh - 22,
      );
      k.knob((xa + xa + dw) / 2, front + 4, za + dh / 2, 16, '#b8a070');
    }
};

export const wardrobe: Model = (k, { w, d, h }, c) => {
  const x0 = -w / 2;
  const x1 = w / 2;
  const front = d / 2;
  k.box('plinth', 'wood', shade(c.main, 0.8), x0 + 15, -d / 2 + 15, 0, x1 - 15, front - 10, 90);
  k.box('case', 'wood', shade(c.main, 0.92), x0, -d / 2, 90, x1, front - 20, h - 90);
  const z0 = 140;
  const z1 = h - 140;
  doorFront(k, c, x0 + 15, -2, z0, z1, front, 20);
  doorFront(k, c, 2, x1 - 15, z0, z1, front, 20);
  k.box('drawer', 'wood', c.main, x0 + 15, front - 20, 95, x1 - 15, front, 135);
  k.box(
    'crown',
    'wood',
    shade(c.main, 1.05),
    x0 - 12,
    -d / 2 - 12,
    h - 90,
    x1 + 12,
    front + 12,
    h - 55,
  );
  k.box('crown-top', 'wood', shade(c.main, 0.95), x0 - 4, -d / 2 - 4, h - 55, x1 + 4, front + 4, h);
  k.pull(-30, front, h * 0.5 - 60, 140, '#b0b0b0', true);
  k.pull(30, front, h * 0.5 - 60, 140, '#b0b0b0', true);
};

/** A sofa, loveseat, armchair or recliner: legs, a base, arms, a back, and a seat and back cushion for each seat. `seats`, `l=1` adds a chaise. */
export const sofa: Model = (k, { w, d, h }, c, a) => {
  const seats = num(a, 'seats', Math.max(1, Math.round(w / (24 * IN))));
  const x0 = -w / 2;
  const x1 = w / 2;
  const arm = Math.min(170, w * 0.14);
  const leg = 90;
  const seatTop = h * 0.5;
  const backT = Math.min(210, d * 0.28);
  const fabric = c.main;
  for (const x of [x0 + 40, x1 - 80])
    for (const y of [-d / 2 + 40, d / 2 - 80])
      k.box('leg', 'wood', '#4a3626', x, y, 0, x + 40, y + 40, leg);
  k.box('base', 'fabric', shade(fabric, 0.9), x0, -d / 2, leg, x1, d / 2, seatTop - 130);
  k.box('arm', 'fabric', fabric, x0, -d / 2, leg, x0 + arm, d / 2, h * 0.7);
  k.box('arm', 'fabric', fabric, x1 - arm, -d / 2, leg, x1, d / 2, h * 0.7);
  k.box('back', 'fabric', fabric, x0 + arm, -d / 2, leg, x1 - arm, -d / 2 + backT, h);
  const inner = w - 2 * arm;
  const cw = inner / seats;
  const seatDepth = d - backT - (a['l'] === '1' ? 0 : 0);
  for (let i = 0; i < seats; i++) {
    const xa = x0 + arm + i * cw;
    k.box(
      'seat',
      'fabric',
      shade(fabric, 1.06),
      xa + 3,
      -d / 2 + backT,
      seatTop - 130,
      xa + cw - 3,
      d / 2 - 15,
      seatTop,
    );
    k.box(
      'back-cushion',
      'fabric',
      shade(fabric, 1.12),
      xa + 8,
      -d / 2 + backT,
      seatTop,
      xa + cw - 8,
      -d / 2 + backT + Math.min(190, seatDepth * 0.4),
      h - 40,
    );
  }
  if (a['recline'] === '1')
    k.box(
      'footrest',
      'fabric',
      shade(fabric, 0.85),
      x0 + arm,
      d / 2 - 15,
      leg + 60,
      x1 - arm,
      d / 2,
      seatTop - 80,
    );
};

export const ottoman: Model = (k, { w, d, h }, c) => {
  for (const x of [-w / 2 + 40, w / 2 - 70])
    for (const y of [-d / 2 + 40, d / 2 - 70])
      k.box('leg', 'wood', '#4a3626', x, y, 0, x + 30, y + 30, 80);
  k.box('body', 'fabric', c.main, -w / 2, -d / 2, 80, w / 2, d / 2, h - 50);
  k.box(
    'cushion',
    'fabric',
    shade(c.main, 1.1),
    -w / 2 + 8,
    -d / 2 + 8,
    h - 50,
    w / 2 - 8,
    d / 2 - 8,
    h,
  );
};

/**
 * Tables: `style=rect` (top, apron, four legs; `shelf=1` adds a lower shelf), `round` (a disc top on a pedestal or legs), `desk` (a pedestal of
 * drawers on one side), `work` (a heavy top, a frame and a shelf), `picnic`, `console`.
 */
export const table: Model = (k, { w, d, h }, c, a) => {
  const style = a['style'] ?? 'rect';
  const x0 = -w / 2;
  const x1 = w / 2;
  const topT = style === 'work' ? 50 : 30;
  const wood = c.main;
  if (style === 'round') {
    k.disc('top', 'wood', wood, 0, 0, w / 2, h - topT, h, 28);
    if (a['legs'] === '1') {
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const)
        k.box(
          'leg',
          'wood',
          shade(wood, 0.9),
          sx * w * 0.3 - 25,
          sy * w * 0.3 - 25,
          0,
          sx * w * 0.3 + 25,
          sy * w * 0.3 + 25,
          h - topT,
        );
    } else {
      k.disc('column', 'wood', shade(wood, 0.9), 0, 0, w * 0.07, 40, h - topT);
      k.disc('foot', 'wood', shade(wood, 0.85), 0, 0, w * 0.22, 0, 40);
    }
    return;
  }
  if (style === 'picnic') {
    k.box('top', 'wood', wood, x0, -d * 0.2, h - 40, x1, d * 0.2, h);
    for (const sy of [-1, 1])
      k.box(
        'bench',
        'wood',
        shade(wood, 0.95),
        x0 + 60,
        sy * d * 0.4 - 140,
        h * 0.55,
        x1 - 60,
        sy * d * 0.4 + 140,
        h * 0.55 + 40,
      );
    for (const x of [x0 + 150, x1 - 190]) {
      k.box('brace', 'wood', shade(wood, 0.85), x, -d * 0.45, h * 0.5, x + 40, d * 0.45, h * 0.55);
      k.box('leg', 'wood', shade(wood, 0.85), x, -d * 0.2, 0, x + 40, -d * 0.18, h - 40);
      k.box('leg', 'wood', shade(wood, 0.85), x, d * 0.18, 0, x + 40, d * 0.2, h - 40);
    }
    return;
  }
  const legW = style === 'work' ? 90 : 55;
  k.box(
    'top',
    'wood',
    style === 'work' ? shade(wood, 1.1) : wood,
    x0,
    -d / 2,
    h - topT,
    x1,
    d / 2,
    h,
  );
  const inset = 25;
  const legPositions: Array<[number, number]> = [
    [x0 + inset, -d / 2 + inset],
    [x1 - inset - legW, -d / 2 + inset],
    [x0 + inset, d / 2 - inset - legW],
    [x1 - inset - legW, d / 2 - inset - legW],
  ];
  if (style === 'desk' && a['ped'] !== '0') {
    // a pedestal of drawers at the left and legs at the right
    const pw = Math.min(450, w * 0.35);
    k.box(
      'pedestal',
      'wood',
      shade(wood, 0.92),
      x0 + inset,
      -d / 2 + inset,
      0,
      x0 + inset + pw,
      d / 2 - inset,
      h - topT,
    );
    const rows = 3;
    const dh = (h - topT - 60) / rows;
    for (let j = 0; j < rows; j++) {
      k.box(
        'drawer',
        'wood',
        wood,
        x0 + inset + 12,
        d / 2 - inset,
        40 + j * dh,
        x0 + inset + pw - 12,
        d / 2 - inset + 18,
        40 + (j + 1) * dh - 6,
      );
      k.pull(x0 + inset + pw / 2, d / 2 - inset + 18, 40 + (j + 1) * dh - 40, 100, '#b0b0b0');
    }
    for (const y of [-d / 2 + inset, d / 2 - inset - legW])
      k.box(
        'leg',
        'wood',
        shade(wood, 0.9),
        x1 - inset - legW,
        y,
        0,
        x1 - inset,
        y + legW,
        h - topT,
      );
    k.box(
      'modesty',
      'wood',
      shade(wood, 0.9),
      x0 + inset + pw,
      -d / 2 + inset,
      h * 0.5,
      x1 - inset,
      -d / 2 + inset + 18,
      h - topT,
    );
    return;
  }
  for (const [x, y] of legPositions)
    k.box('leg', 'wood', shade(wood, 0.88), x, y, 0, x + legW, y + legW, h - topT);
  k.box(
    'apron',
    'wood',
    shade(wood, 0.92),
    x0 + inset + legW,
    -d / 2 + inset,
    h - topT - 90,
    x1 - inset - legW,
    -d / 2 + inset + 20,
    h - topT,
  );
  k.box(
    'apron',
    'wood',
    shade(wood, 0.92),
    x0 + inset + legW,
    d / 2 - inset - 20,
    h - topT - 90,
    x1 - inset - legW,
    d / 2 - inset,
    h - topT,
  );
  k.box(
    'apron',
    'wood',
    shade(wood, 0.92),
    x0 + inset,
    -d / 2 + inset + legW,
    h - topT - 90,
    x0 + inset + 20,
    d / 2 - inset - legW,
    h - topT,
  );
  k.box(
    'apron',
    'wood',
    shade(wood, 0.92),
    x1 - inset - 20,
    -d / 2 + inset + legW,
    h - topT - 90,
    x1 - inset,
    d / 2 - inset - legW,
    h - topT,
  );
  if (a['shelf'] === '1' || style === 'work')
    k.box(
      'shelf',
      'wood',
      shade(wood, 0.95),
      x0 + inset + legW,
      -d / 2 + inset + legW,
      h * 0.22,
      x1 - inset - legW,
      d / 2 - inset - legW,
      h * 0.22 + 25,
    );
};

/** A chair: `style=dining` (seat, four legs, a slatted back), `stool` (round seat, legs and a foot ring), `office` (a star base on a post, arms). */
export const chair: Model = (k, { w, d, h }, c, a) => {
  const style = a['style'] ?? 'dining';
  const x0 = -w / 2;
  const x1 = w / 2;
  const wood = c.main;
  if (style === 'stool') {
    k.disc('seat', 'wood', shade(wood, 1.05), 0, 0, w / 2, h - 40, h);
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      k.box(
        'leg',
        'wood',
        shade(wood, 0.85),
        sx * w * 0.3 - 15,
        sy * w * 0.3 - 15,
        0,
        sx * w * 0.3 + 15,
        sy * w * 0.3 + 15,
        h - 40,
      );
    k.disc('ring', 'wood', shade(wood, 0.85), 0, 0, w * 0.38, h * 0.35, h * 0.35 + 18, 16);
    return;
  }
  if (style === 'office') {
    k.disc('hub', 'rubber', '#222222', 0, 0, 40, 40, 90);
    for (let i = 0; i < 5; i++) {
      const ang = (i * 2 * Math.PI) / 5;
      const ex = Math.cos(ang) * (w * 0.42);
      const ey = Math.sin(ang) * (w * 0.42);
      k.box(
        'star',
        'rubber',
        '#222222',
        Math.min(0, ex) - 20,
        Math.min(0, ey) - 20,
        40,
        Math.max(0, ex) + 20,
        Math.max(0, ey) + 20,
        70,
      );
      k.disc('caster', 'rubber', '#111111', ex, ey, 22, 0, 40, 10);
    }
    k.disc('post', 'metal', '#555555', 0, 0, 25, 90, h * 0.45);
    k.box(
      'seat',
      'fabric',
      '#2a2a2e',
      x0 + 20,
      -d / 2 + 30,
      h * 0.45,
      x1 - 20,
      d / 2 - 20,
      h * 0.45 + 90,
    );
    k.box(
      'back',
      'fabric',
      '#2a2a2e',
      x0 + 40,
      -d / 2 + 20,
      h * 0.45 + 120,
      x1 - 40,
      -d / 2 + 70,
      h - 10,
    );
    k.box(
      'arm',
      'rubber',
      '#1a1a1a',
      x0 + 10,
      -d / 4,
      h * 0.45 + 90,
      x0 + 40,
      d / 4,
      h * 0.45 + 220,
    );
    k.box(
      'arm',
      'rubber',
      '#1a1a1a',
      x1 - 40,
      -d / 4,
      h * 0.45 + 90,
      x1 - 10,
      d / 4,
      h * 0.45 + 220,
    );
    return;
  }
  const seatZ = h * 0.46;
  for (const [x, y, top] of [
    [x0, -d / 2, h],
    [x1 - 35, -d / 2, h],
    [x0, d / 2 - 35, seatZ],
    [x1 - 35, d / 2 - 35, seatZ],
  ] as const)
    k.box('leg', 'wood', shade(wood, 0.88), x, y, 0, x + 35, y + 35, top);
  k.box(
    'seat',
    a['upholstered'] === '1' ? 'fabric' : 'wood',
    a['upholstered'] === '1' ? '#9a8f80' : shade(wood, 1.05),
    x0,
    -d / 2,
    seatZ,
    x1,
    d / 2,
    seatZ + 35,
  );
  k.box('rail', 'wood', shade(wood, 0.95), x0 + 35, -d / 2 + 4, h - 70, x1 - 35, -d / 2 + 30, h);
  for (let i = 0; i < 3; i++) {
    const sx = x0 + 35 + ((x1 - x0 - 70) / 3) * i + 10;
    k.box(
      'slat',
      'wood',
      shade(wood, 1.0),
      sx,
      -d / 2 + 6,
      seatZ + 35,
      sx + (x1 - x0 - 70) / 3 - 20,
      -d / 2 + 22,
      h - 70,
    );
  }
};

/** Shelving: sides, a top, `n` shelves, a thin back. `style=wire` for garage shelving of metal posts and wire decks. */
export const shelf: Model = (k, { w, d, h }, c, a) => {
  const n = num(a, 'n', 4);
  const x0 = -w / 2;
  const x1 = w / 2;
  if (a['style'] === 'wire') {
    for (const [x, y] of [
      [x0, -d / 2],
      [x1 - 25, -d / 2],
      [x0, d / 2 - 25],
      [x1 - 25, d / 2 - 25],
    ] as const)
      k.box('post', 'metal', '#8a8f94', x, y, 0, x + 25, y + 25, h);
    for (let i = 0; i < n; i++) {
      const z = 150 + (i * (h - 190)) / Math.max(1, n - 1);
      k.box('deck', 'metal', '#b0b4b8', x0, -d / 2, z, x1, d / 2, z + 12);
    }
    return;
  }
  const t = 20;
  k.box('side', 'wood', c.main, x0, -d / 2, 0, x0 + t, d / 2, h);
  k.box('side', 'wood', c.main, x1 - t, -d / 2, 0, x1, d / 2, h);
  k.box('back', 'wood', shade(c.main, 0.8), x0 + t, -d / 2, 0, x1 - t, -d / 2 + 6, h);
  k.box('top', 'wood', shade(c.main, 1.05), x0 - 5, -d / 2 - 5, h - t, x1 + 5, d / 2 + 5, h);
  for (let i = 0; i < n; i++) {
    const z = 60 + (i * (h - 60 - t)) / n;
    k.box('shelf', 'wood', c.main, x0 + t, -d / 2 + 6, z, x1 - t, d / 2 - 5, z + t);
  }
};

export const filing: Model = (k, { w, d, h }, c, a) => {
  const rows = num(a, 'rows', 2);
  const front = d / 2;
  k.box('body', 'metal', c.main, -w / 2, -d / 2, 0, w / 2, front - 20, h);
  const dh = (h - 20) / rows;
  for (let j = 0; j < rows; j++) {
    k.box(
      'drawer',
      'metal',
      shade(c.main, 1.05),
      -w / 2 + 5,
      front - 20,
      10 + j * dh,
      w / 2 - 5,
      front,
      10 + (j + 1) * dh - 5,
    );
    k.pull(0, front, 10 + (j + 1) * dh - 45, w * 0.5, '#555555');
    k.box(
      'label',
      'matte',
      '#f0f0f0',
      -w * 0.2,
      front,
      10 + (j + 1) * dh - 90,
      w * 0.2,
      front + 2,
      10 + (j + 1) * dh - 65,
    );
  }
};

export const piano: Model = (k, { w, d, h }, c) => {
  const x0 = -w / 2;
  const x1 = w / 2;
  const front = d / 2;
  k.box('body', 'gloss', c.main, x0, -d / 2, 150, x1, front - 130, h - 30);
  k.box('lid', 'gloss', shade(c.main, 1.1), x0 - 8, -d / 2 - 8, h - 30, x1 + 8, front - 120, h);
  k.box('toe', 'gloss', shade(c.main, 0.9), x0 + 40, -d / 2 + 30, 0, x1 - 40, front - 140, 150);
  // the keyboard: a long white strip with black keys
  k.box('keybed', 'gloss', c.main, x0 + 40, front - 130, 640, x1 - 40, front, 700);
  k.box('keys', 'gloss', '#f6f3ea', x0 + 70, front - 150, 700, x1 - 70, front - 10, 716);
  const span = w - 140;
  for (let i = 0; i < 36; i++) {
    const o = i % 7;
    if (o === 2 || o === 6) continue;
    const x = x0 + 70 + (i / 36) * span + 12;
    k.box('black-key', 'gloss', '#161616', x, front - 150, 716, x + 14, front - 60, 730);
  }
  k.box(
    'music-stand',
    'gloss',
    shade(c.main, 1.05),
    x0 + 120,
    front - 130,
    770,
    x1 - 120,
    front - 118,
    h - 60,
  );
  for (const x of [x0 + 20, x1 - 20 - 20])
    k.box('leg', 'gloss', c.main, x, front - 150, 150, x + 20, front - 130, 640);
  k.box('pedal', 'chrome', '#c8a951', -50, front - 110, 40, 50, front - 40, 70);
};

export const treadmill: Model = (k, { w, d, h }) => {
  k.box('deck', 'rubber', '#222222', -w / 2, -d / 2, 130, w / 2, d / 2 - 250, 190);
  k.box('belt', 'rubber', '#101010', -w / 2 + 70, -d / 2 + 30, 190, w / 2 - 70, d / 2 - 280, 196);
  k.box('motor', 'matte', '#333333', -w / 2, d / 2 - 250, 60, w / 2, d / 2, 330);
  for (const sx of [-1, 1])
    k.box(
      'upright',
      'metal',
      '#555555',
      sx * (w / 2 - 25) - 20,
      d / 2 - 140,
      330,
      sx * (w / 2 - 25) + 20,
      d / 2 - 100,
      h - 120,
    );
  k.box(
    'console',
    'matte',
    '#222222',
    -w / 2 + 30,
    d / 2 - 220,
    h - 220,
    w / 2 - 30,
    d / 2 - 60,
    h - 100,
  );
  k.box(
    'screen',
    'screen',
    '#0a0e12',
    -w / 2 + 80,
    d / 2 - 60,
    h - 200,
    w / 2 - 80,
    d / 2 - 56,
    h - 120,
  );
  k.box(
    'handlebar',
    'rubber',
    '#333333',
    -w / 2 + 10,
    d / 2 - 170,
    h - 210,
    w / 2 - 10,
    d / 2 - 150,
    h - 195,
  );
  for (const x of [-w / 2 + 10, w / 2 - 40])
    k.box('foot', 'rubber', '#111111', x, -d / 2, 0, x + 30, -d / 2 + 60, 130);
};

export const mirror: Model = (k, { w, d, h }, c) => {
  k.box('frame', 'wood', c.main, -w / 2, -d / 2, 100, w / 2, d / 2, h);
  k.box('glass', 'chrome', '#cfe0e8', -w / 2 + 40, d / 2, 140, w / 2 - 40, d / 2 + 2, h - 40);
  for (const x of [-w * 0.35, w * 0.35 - 40])
    k.box('foot', 'wood', shade(c.main, 0.8), x, -d / 2 - 60, 0, x + 40, d / 2 + 60, 100);
};

/**
 * An area rug (x by y, h thick). `shape` rect, round or oval; `style` border (the default: a field with a medallion), solid, stripe
 * (stripes along its length), shag (a deep pile of tufts), jute (a woven natural mat with a border), runner (a long narrow rug with a
 * fringe).
 */
export const rug: Model = (k, { w, d, h }, c, a) => {
  const style = a['style'] ?? 'border';
  const shape = a['shape'] ?? 'rect';
  const edge = shade(c.main, 0.82);
  const inset = Math.min(w, d) * 0.06;
  if (shape === 'round' || shape === 'oval') {
    const rx = w / 2;
    const ry = shape === 'round' ? w / 2 : d / 2;
    k.oval('rug', 'fabric', edge, 0, 0, rx, ry, 0, h, 40);
    k.oval('field', 'fabric', c.main, 0, 0, rx - inset, ry - inset, h, h + 3, 40);
    if (style === 'border' || style === 'jute')
      k.oval(
        'medallion',
        'fabric',
        shade(c.main, 1.2),
        0,
        0,
        rx * 0.45,
        ry * 0.45,
        h + 3,
        h + 5,
        32,
      );
    if (style === 'stripe')
      for (let i = -2; i <= 2; i++)
        k.oval(
          `ring/${i}`,
          'fabric',
          i % 2 ? shade(c.main, 1.2) : edge,
          0,
          0,
          rx * (0.2 + 0.14 * (i + 2)),
          ry * (0.2 + 0.14 * (i + 2)),
          h + 3,
          h + 3.4 + (2 - Math.abs(i)) * 0.1,
          40,
        );
    return;
  }
  const pile = style === 'shag' ? Math.max(h, 30) : h;
  k.box('rug', 'fabric', edge, -w / 2, -d / 2, 0, w / 2, d / 2, pile);
  k.box(
    'field',
    'fabric',
    c.main,
    -w / 2 + inset,
    -d / 2 + inset,
    pile,
    w / 2 - inset,
    d / 2 - inset,
    pile + 3,
  );
  if (style === 'border' || style === 'jute')
    k.box(
      'medallion',
      'fabric',
      shade(c.main, 1.2),
      -w * 0.2,
      -d * 0.2,
      pile + 3,
      w * 0.2,
      d * 0.2,
      pile + 5,
    );
  if (style === 'stripe' || style === 'runner') {
    const n = Math.max(3, Math.round(Math.min(w, d) / 150));
    const along = w >= d;
    for (let i = 0; i < n; i += 2) {
      const t0 = -0.5 + (i + 0.5) / n;
      const t1 = -0.5 + (i + 1.5) / n;
      if (along)
        k.box(
          `stripe/${i}`,
          'fabric',
          shade(c.main, 1.18),
          -w / 2 + inset,
          t0 * d,
          pile + 3,
          w / 2 - inset,
          Math.min(t1 * d, d / 2 - inset),
          pile + 4,
        );
      else
        k.box(
          `stripe/${i}`,
          'fabric',
          shade(c.main, 1.18),
          t0 * w,
          -d / 2 + inset,
          pile + 3,
          Math.min(t1 * w, w / 2 - inset),
          d / 2 - inset,
          pile + 4,
        );
    }
  }
  if (style === 'runner') {
    const along = w >= d;
    const m = Math.min(w, d);
    for (let i = 0; i < 14; i++) {
      const t = -0.5 + (i + 0.5) / 14;
      if (along) {
        k.box(
          `fringe-a/${i}`,
          'fabric',
          '#e8e2d4',
          -w / 2 - 40,
          t * d - 3,
          0,
          -w / 2,
          t * d + 3,
          3,
        );
        k.box(`fringe-b/${i}`, 'fabric', '#e8e2d4', w / 2, t * d - 3, 0, w / 2 + 40, t * d + 3, 3);
      } else {
        k.box(
          `fringe-a/${i}`,
          'fabric',
          '#e8e2d4',
          t * m - 3,
          -d / 2 - 40,
          0,
          t * m + 3,
          -d / 2,
          3,
        );
        k.box(`fringe-b/${i}`, 'fabric', '#e8e2d4', t * m - 3, d / 2, 0, t * m + 3, d / 2 + 40, 3);
      }
    }
  }
  if (style === 'shag') {
    const nx = Math.max(6, Math.round(w / 120));
    const ny = Math.max(6, Math.round(d / 120));
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++)
        if ((i * 7 + j * 3) % 4 === 0)
          k.box(
            `tuft/${i}/${j}`,
            'fabric',
            shade(c.main, 1.1),
            -w / 2 + ((i + 0.5) * w) / nx - 20,
            -d / 2 + ((j + 0.5) * d) / ny - 20,
            pile + 3,
            -w / 2 + ((i + 0.5) * w) / nx + 20,
            -d / 2 + ((j + 0.5) * d) / ny + 20,
            pile + 18,
          );
  }
};

/** A bench with a back-less seat, a shoe rack or a toy chest: a box with a lid, or open shelves. */
export const bench: Model = (k, { w, d, h }, c, a) => {
  if (a['style'] === 'chest') {
    k.box('box', 'wood', c.main, -w / 2, -d / 2, 0, w / 2, d / 2, h - 40);
    k.box(
      'lid',
      'wood',
      shade(c.main, 1.08),
      -w / 2 - 8,
      -d / 2 - 8,
      h - 40,
      w / 2 + 8,
      d / 2 + 8,
      h,
    );
    k.box(
      'band',
      'wood',
      shade(c.main, 0.8),
      -w / 2,
      d / 2 - 4,
      h * 0.3,
      w / 2,
      d / 2,
      h * 0.3 + 40,
    );
    return;
  }
  k.box('seat', 'wood', c.main, -w / 2, -d / 2, h - 50, w / 2, d / 2, h);
  for (const sx of [-1, 1])
    k.box(
      'side',
      'wood',
      shade(c.main, 0.9),
      sx * (w / 2 - 25) - 25,
      -d / 2,
      0,
      sx * (w / 2 - 25) + 25,
      d / 2,
      h - 50,
    );
  for (const z of [h * 0.15, h * 0.5])
    k.box(
      'shelf',
      'wood',
      shade(c.main, 0.95),
      -w / 2 + 50,
      -d / 2 + 15,
      z,
      w / 2 - 50,
      d / 2 - 15,
      z + 18,
    );
};

export const mantel: Model = (k, { w, d, h }, c) => {
  const pw = w * 0.14;
  k.box('pier', 'wood', c.main, -w / 2, -d / 2, 0, -w / 2 + pw, d / 2, h - 120);
  k.box('pier', 'wood', c.main, w / 2 - pw, -d / 2, 0, w / 2, d / 2, h - 120);
  k.box('lintel', 'wood', c.main, -w / 2, -d / 2, h - 220, w / 2, d / 2, h - 120);
  k.box(
    'shelf',
    'wood',
    shade(c.main, 1.08),
    -w / 2 - 40,
    -d / 2 - 40,
    h - 120,
    w / 2 + 40,
    d / 2 + 40,
    h - 80,
  );
  k.box('opening', 'matte', '#1a1a1a', -w / 2 + pw, -d / 2, 0, w / 2 - pw, -d / 2 + 30, h - 220);
  k.box('hearth', 'stone', '#6a6a68', -w / 2 + pw, d / 2, 0, w / 2 - pw, d / 2 + 300, 25);
};

export const coatRack: Model = (k, { w, h }, c) => {
  k.disc('base', 'wood', shade(c.main, 0.8), 0, 0, w / 2, 0, 40);
  k.disc('pole', 'wood', c.main, 0, 0, 20, 40, h);
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const)
    k.box(
      'hook',
      'wood',
      shade(c.main, 0.9),
      Math.min(0, dx * 90) - 8,
      Math.min(0, dy * 90) - 8,
      h - 120,
      Math.max(0, dx * 90) + 8,
      Math.max(0, dy * 90) + 8,
      h - 100,
    );
};

// ── outdoors ──

export const lounge: Model = (k, { w, d, h }, c) => {
  for (const sx of [-1, 1])
    for (const y of [-d * 0.42, d * 0.42])
      k.box(
        'leg',
        'metal',
        '#c8c4bc',
        sx * (w / 2 - 25) - 15,
        y - 15,
        0,
        sx * (w / 2 - 25) + 15,
        y + 15,
        h * 0.7,
      );
  k.box('frame', 'metal', '#c8c4bc', -w / 2, -d / 2, h * 0.65, w / 2, d / 2, h * 0.75);
  k.box(
    'seat',
    'fabric',
    c.main,
    -w / 2 + 25,
    -d * 0.1,
    h * 0.75,
    w / 2 - 25,
    d / 2 - 10,
    h * 0.75 + 60,
  );
  k.box(
    'back-1',
    'fabric',
    c.main,
    -w / 2 + 25,
    -d / 2 + 10,
    h * 0.75,
    w / 2 - 25,
    -d * 0.3,
    h * 0.75 + 70,
  );
  k.box(
    'back-2',
    'fabric',
    c.main,
    -w / 2 + 25,
    -d * 0.3,
    h * 0.75,
    w / 2 - 25,
    -d * 0.1,
    h * 0.75 + 140,
  );
};

export const umbrella: Model = (k, { w, h }, c) => {
  k.disc('base', 'stone', '#6a6a68', 0, 0, w * 0.2, 0, 60);
  k.disc('pole', 'metal', '#8a8a8a', 0, 0, 22, 60, h);
  k.disc('canopy-1', 'fabric', c.main, 0, 0, w / 2, h - 340, h - 320, 16);
  k.disc('canopy-2', 'fabric', c.main, 0, 0, w * 0.4, h - 320, h - 200, 16);
  k.disc('canopy-3', 'fabric', c.main, 0, 0, w * 0.22, h - 200, h - 90, 16);
  k.disc('finial', 'metal', '#8a8a8a', 0, 0, 30, h - 90, h);
};

export const grill: Model = (k, { w, d, h }) => {
  const front = d / 2;
  k.box('cart', 'metal', '#3a3a3a', -w * 0.38, -d / 2 + 30, 180, w * 0.38, front - 30, h * 0.6);
  for (const sx of [-1, 1])
    k.box(
      'door',
      'metal',
      '#4a4a4a',
      sx * w * 0.19 - w * 0.18,
      front - 30,
      200,
      sx * w * 0.19 + w * 0.18,
      front - 20,
      h * 0.58,
    );
  k.box('body', 'metal', '#2a2a2a', -w * 0.4, -d / 2 + 20, h * 0.6, w * 0.4, front - 20, h * 0.82);
  k.box('lid', 'metal', '#303030', -w * 0.4, -d / 2 + 20, h * 0.82, w * 0.4, front - 20, h);
  k.pull(0, front - 20, h * 0.9, w * 0.5, '#c0c0c0');
  for (let i = 0; i < 4; i++) k.knob(-w * 0.27 + i * w * 0.18, front - 30, h * 0.52, 22, '#111111');
  k.box(
    'shelf-l',
    'metal',
    '#555555',
    -w / 2,
    -d / 2 + 60,
    h * 0.6,
    -w * 0.38,
    front - 60,
    h * 0.6 + 20,
  );
  k.box(
    'shelf-r',
    'metal',
    '#555555',
    w * 0.38,
    -d / 2 + 60,
    h * 0.6,
    w / 2,
    front - 60,
    h * 0.6 + 20,
  );
  for (const sx of [-1, 1])
    k.discY('wheel', 'rubber', '#111111', sx * w * 0.35, 80, 80, -d / 2 + 30, -d / 2 + 70, 14);
};

export const firePit: Model = (k, { w, h }) => {
  k.disc('bowl', 'metal', '#3a3a3a', 0, 0, w / 2, 0, h, 24);
  k.disc('hole', 'rubber', '#161616', 0, 0, w / 2 - 40, h - 2, h, 24);
  k.disc('embers', 'matte', '#c24a1a', 0, 0, w * 0.3, h - 1, h + 25, 12);
  k.disc('glow', 'matte', '#f08a2a', 0, 0, w * 0.15, h + 25, h + 60, 8);
};
