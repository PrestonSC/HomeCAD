import type { Model } from './appliances';
import { shade, type Kit, type Palette } from './kit';

/** Grid bars (colonial or prairie) across a pane. */
function grid(
  k: Kit,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
  cols: number,
  rows: number,
  color: string,
): void {
  for (let i = 1; i < cols; i++) {
    const x = x0 + ((x1 - x0) * i) / cols;
    k.box('grid', 'satin', color, x - 7, y, z0, x + 7, y + 6, z1);
  }
  for (let j = 1; j < rows; j++) {
    const z = z0 + ((z1 - z0) * j) / rows;
    k.box('grid', 'satin', color, x0, y, z - 7, x1, y + 6, z + 7);
  }
}

const GLASS = '#a9c7d6';

/** A sash: a frame of four rails round a pane of glass (and optional grid), standing at `y`. */
function sash(
  k: Kit,
  c: Palette,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
  th: number,
  rail: number,
  cols: number,
  rows: number,
): void {
  k.box('sash-l', 'satin', c.main, x0, y, z0, x0 + rail, y + th, z1);
  k.box('sash-r', 'satin', c.main, x1 - rail, y, z0, x1, y + th, z1);
  k.box('sash-b', 'satin', c.main, x0 + rail, y, z0, x1 - rail, y + th, z0 + rail);
  k.box('sash-t', 'satin', c.main, x0 + rail, y, z1 - rail, x1 - rail, y + th, z1);
  k.box(
    'glass',
    'glass',
    GLASS,
    x0 + rail,
    y + th * 0.3,
    z0 + rail,
    x1 - rail,
    y + th * 0.3 + 6,
    z1 - rail,
  );
  if (cols > 1 || rows > 1)
    grid(k, x0 + rail, x1 - rail, z0 + rail, z1 - rail, y + th * 0.3 + 6, cols, rows, c.main);
}

/**
 * Windows. `style`: `double-hung`, `single-hung`, `slider`, `casement` (`sashes=2` for a pair), `awning`, `picture`, `skylight`, `hopper`.
 * `grid=2x3` adds colonial grid bars to each pane. The frame is the product's colour; the pane is glass. The model fills the rough opening
 * of the item's size: x across, y depth (the room is +y), z up.
 */
export const window: Model = (k, { w, d, h }, c, a) => {
  const style = a['style'] ?? 'double-hung';
  const x0 = -w / 2;
  const x1 = w / 2;
  const [gc, gr] = (a['grid'] ?? '1x1').split('x').map(Number) as [number, number];
  const fr = Math.min(60, w * 0.08, h * 0.08);
  const th = Math.min(d * 0.45, 40);
  const mid = -d / 2 + d * 0.3;
  if (style === 'skylight') {
    // lies flat: a curb frame, a dome-like glass and a flange
    k.box('curb', 'satin', c.main, x0, -d / 2, 0, x1, d / 2, 30);
    k.box('glass', 'glass', GLASS, x0 + fr, -d / 2 + fr, 30, x1 - fr, d / 2 - fr, 40);
    k.box('flange', 'metal', shade(c.main, 0.8), x0 - 25, -d / 2 - 25, 0, x1 + 25, d / 2 + 25, 6);
    return;
  }
  // the frame: head, sill and jambs, the full depth
  k.box('head', 'satin', c.main, x0, -d / 2, h - fr, x1, d / 2, h);
  k.box('sill', 'satin', c.main, x0, -d / 2, 0, x1, d / 2, fr);
  k.box('jamb', 'satin', c.main, x0, -d / 2, fr, x0 + fr, d / 2, h - fr);
  k.box('jamb', 'satin', c.main, x1 - fr, -d / 2, fr, x1, d / 2, h - fr);
  // the sill sticks out on the outside, a drip edge under the head
  k.box('ext-sill', 'satin', shade(c.main, 0.92), x0 - 15, -d / 2 - 38, 0, x1 + 15, -d / 2, 20);
  const ix0 = x0 + fr;
  const ix1 = x1 - fr;
  const iz0 = fr;
  const iz1 = h - fr;
  switch (style) {
    case 'picture':
      k.box('glass', 'glass', GLASS, ix0, mid, iz0, ix1, mid + 8, iz1);
      grid(k, ix0, ix1, iz0, iz1, mid + 8, gc, gr, c.main);
      break;
    case 'slider': {
      const m = (ix0 + ix1) / 2;
      sash(k, c, ix0, m + 25, iz0, iz1, mid + th * 0.9, th * 0.8, 42, gc, gr);
      sash(k, c, m - 25, ix1, iz0, iz1, mid - th * 0.1, th * 0.8, 42, gc, gr);
      k.box(
        'lock',
        'chrome',
        '#c8c8c8',
        m - 25,
        mid + th * 1.7,
        (iz0 + iz1) / 2 - 30,
        m - 10,
        mid + th * 1.7 + 22,
        (iz0 + iz1) / 2 + 30,
      );
      break;
    }
    case 'casement': {
      const n = Number(a['sashes'] ?? (w > 1100 ? 2 : 1));
      const sw = (ix1 - ix0) / n;
      for (let i = 0; i < n; i++)
        sash(k, c, ix0 + i * sw + 3, ix0 + (i + 1) * sw - 3, iz0 + 3, iz1 - 3, mid, th, 48, gc, gr);
      if (n === 2)
        k.box(
          'mullion',
          'satin',
          c.main,
          (ix0 + ix1) / 2 - 20,
          mid - 4,
          iz0,
          (ix0 + ix1) / 2 + 20,
          mid + th + 4,
          iz1,
        );
      // the crank handle at the bottom, and a lock
      k.box(
        'crank',
        'chrome',
        '#c8c8c8',
        ix0 + 90,
        mid + th,
        iz0 + 60,
        ix0 + 130,
        mid + th + 40,
        iz0 + 80,
      );
      k.box(
        'lock',
        'chrome',
        '#c8c8c8',
        ix1 - 150,
        mid + th,
        (iz0 + iz1) / 2 - 30,
        ix1 - 120,
        mid + th + 26,
        (iz0 + iz1) / 2 + 30,
      );
      break;
    }
    case 'awning':
    case 'hopper':
      sash(k, c, ix0 + 3, ix1 - 3, iz0 + 3, iz1 - 3, mid, th, 46, gc, gr);
      k.box(
        'crank',
        'chrome',
        '#c8c8c8',
        (ix0 + ix1) / 2 - 20,
        mid + th,
        iz0 + 40,
        (ix0 + ix1) / 2 + 20,
        mid + th + 40,
        iz0 + 60,
      );
      break;
    case 'single-hung':
    default: {
      const split = (iz0 + iz1) / 2 + 30;
      // the upper sash is fixed (further back), the lower one slides in front of it
      sash(k, c, ix0 + 2, ix1 - 2, split - 10, iz1, mid - th * 0.2, th * 0.8, 46, gc, gr);
      sash(k, c, ix0 + 2, ix1 - 2, iz0, split + 20, mid + th * 0.7, th * 0.8, 46, gc, gr);
      // the meeting rail's lock and the sash lifts
      k.box(
        'lock',
        'chrome',
        '#c8c8c8',
        -45,
        mid + th * 1.5,
        split + 5,
        45,
        mid + th * 1.5 + 18,
        split + 30,
      );
      k.box(
        'lift',
        'chrome',
        '#c8c8c8',
        ix0 + 90,
        mid + th * 1.5,
        iz0 + 6,
        ix0 + 150,
        mid + th * 1.5 + 14,
        iz0 + 24,
      );
      if (style === 'double-hung')
        // a second pair of lifts at the top of the upper sash, so both are shown to move
        k.box(
          'lift',
          'chrome',
          '#c8c8c8',
          ix1 - 150,
          mid - th * 0.2 + th * 0.8,
          iz1 - 24,
          ix1 - 90,
          mid + th * 0.8 + 14,
          iz1 - 6,
        );
    }
  }
};

/**
 * Doors. `style`: `flush`, `panel6`, `shaker`, `exterior` (six panel, thicker, a deadbolt), `craftsman` (a lite over panels), `french` (a pair, ten lites),
 * `slider` (a patio pair of glass doors), `garage` (sectional panels, a row of windows, a track), `bifold` (louvered closet), `barn`.
 * `hinge=left|right`. The jamb and head frame it; the slab is 35 mm thick (45 mm for an exterior door).
 */
export const door: Model = (k, { w, d, h }, c, a) => {
  const style = a['style'] ?? 'panel6';
  const x0 = -w / 2;
  const x1 = w / 2;
  const jamb = Math.min(38, w * 0.05);
  const thick = style === 'exterior' || style === 'craftsman' ? 45 : 35;
  const left = a['hinge'] === 'left';
  const slabY0 = -thick / 2;
  const slabY1 = thick / 2;
  const frame = shade(c.main, 0.97);
  const knobX = (hingeLeft: boolean, sx0: number, sx1: number): number =>
    hingeLeft ? sx1 - 60 : sx0 + 60;

  if (style === 'garage') {
    // panels of 21 in or so, a window row in the second, a track and torsion spring
    const rows = Math.max(3, Math.round(h / 533));
    const ph = h / rows;
    for (let i = 0; i < rows; i++) {
      k.box('panel', 'satin', c.main, x0, slabY0, i * ph + 4, x1, slabY1, (i + 1) * ph - 4);
      k.box(
        'panel-recess',
        'satin',
        shade(c.main, 0.93),
        x0 + 90,
        slabY1,
        i * ph + 40,
        x1 - 90,
        slabY1 + 4,
        (i + 1) * ph - 40,
      );
    }
    const wz = ph * 2;
    const nw = Math.max(3, Math.round(w / 700));
    for (let i = 0; i < nw; i++) {
      const wx0 = x0 + 100 + (i * (w - 200)) / nw;
      k.box(
        'lite',
        'glass',
        GLASS,
        wx0 + 10,
        slabY1 - 2,
        wz + 70,
        wx0 + (w - 200) / nw - 10,
        slabY1 + 3,
        wz + ph - 70,
      );
    }
    k.box('track', 'metal', '#8a8f94', x0 - 25, -d / 2, 0, x0, d / 2 + 200, h);
    k.box('track', 'metal', '#8a8f94', x1, -d / 2, 0, x1 + 25, d / 2 + 200, h);
    k.box('trim-head', 'satin', frame, x0 - 25, slabY0 - 10, h, x1 + 25, slabY1 + 10, h + 90);
    k.disc('spring', 'metal', '#555555', 0, d / 2 + 100, 55, h + 20, h + 130, 10);
    return;
  }
  if (style === 'slider') {
    const m = 0;
    for (const [i, sx0, sx1] of [
      [0, x0 + jamb, m + 30],
      [1, m - 30, x1 - jamb],
    ] as const) {
      const y = i === 0 ? slabY0 : slabY0 - 25;
      const rail = 70;
      k.box('stile', 'satin', c.main, sx0, y, 60, sx0 + rail, y + 40, h - 60);
      k.box('stile', 'satin', c.main, sx1 - rail, y, 60, sx1, y + 40, h - 60);
      k.box('rail', 'satin', c.main, sx0, y, 60, sx1, y + 40, 60 + 120);
      k.box('rail', 'satin', c.main, sx0, y, h - 60 - 70, sx1, y + 40, h - 60);
      k.box('glass', 'glass', GLASS, sx0 + rail, y + 12, 60 + 120, sx1 - rail, y + 18, h - 60 - 70);
    }
    k.box(
      'handle',
      'chrome',
      '#c8c8c8',
      m - 50,
      slabY0 - 25 + 40,
      h * 0.45,
      m - 30,
      slabY0 - 25 + 60,
      h * 0.45 + 180,
    );
    k.box('head', 'satin', frame, x0, -d / 2, h - 60, x1, d / 2, h);
    k.box('jamb', 'satin', frame, x0, -d / 2, 60, x0 + jamb, d / 2, h - 60);
    k.box('jamb', 'satin', frame, x1 - jamb, -d / 2, 60, x1, d / 2, h - 60);
    k.box('track', 'metal', '#9a9a9a', x0, -d / 2, 0, x1, d / 2, 60);
    return;
  }
  // the frame: head and two jambs, and a threshold for an exterior door
  k.box('head', 'satin', frame, x0, -d / 2, h - jamb, x1, d / 2, h);
  k.box('jamb', 'satin', frame, x0, -d / 2, 0, x0 + jamb, d / 2, h - jamb);
  k.box('jamb', 'satin', frame, x1 - jamb, -d / 2, 0, x1, d / 2, h - jamb);
  if (style === 'exterior' || style === 'craftsman' || style === 'french')
    k.box('threshold', 'metal', '#b0b0b0', x0 + jamb, -d / 2, 0, x1 - jamb, d / 2, 20);
  const sx0 = x0 + jamb + 3;
  const sx1 = x1 - jamb - 3;
  const sz0 = style === 'exterior' ? 22 : 12;
  const sz1 = h - jamb - 3;

  const panels = (
    px0: number,
    px1: number,
    z0: number,
    z1: number,
    y: number,
    rows: number,
    cols: number,
  ): void => {
    // raised panels: rectangles standing proud of the slab on both faces
    const m = 90;
    const pw = (px1 - px0 - m * (cols + 1)) / cols;
    const ph = (z1 - z0 - m * (rows + 1)) / rows;
    for (let r = 0; r < rows; r++)
      for (let cc = 0; cc < cols; cc++) {
        const ax = px0 + m + cc * (pw + m);
        const az = z0 + m + r * (ph + m);
        k.box('raised', 'satin', shade(c.main, 1.03), ax, y + 3, az, ax + pw, y + 9, az + ph);
      }
  };
  const slab = (px0: number, px1: number, hingeLeft: boolean): void => {
    k.box('slab', 'satin', c.main, px0, slabY0, sz0, px1, slabY1, sz1);
    const front = slabY1;
    switch (style) {
      case 'flush':
        break;
      case 'shaker':
        panels(px0, px1, sz0, sz1, front - 3, 2, 1);
        break;
      case 'craftsman': {
        // a lite across the top third, panels below
        const lz0 = sz0 + (sz1 - sz0) * 0.58;
        k.box(
          'lite-frame',
          'satin',
          shade(c.main, 0.95),
          px0 + 130,
          front,
          lz0,
          px1 - 130,
          front + 8,
          sz1 - 160,
        );
        k.box(
          'lite',
          'glass',
          GLASS,
          px0 + 160,
          front + 3,
          lz0 + 30,
          px1 - 160,
          front + 6,
          sz1 - 190,
        );
        panels(px0, px1, sz0, lz0 - 30, front - 3, 1, 2);
        break;
      }
      case 'french': {
        // ten lites in a frame
        const fx0 = px0 + 90;
        const fx1 = px1 - 90;
        const fz0 = sz0 + 120;
        const fz1 = sz1 - 120;
        k.box('lites', 'glass', GLASS, fx0, front - 6, fz0, fx1, front - 2, fz1);
        for (let i = 1; i < 2; i++)
          k.box(
            'muntin',
            'satin',
            c.main,
            fx0 + ((fx1 - fx0) * i) / 2 - 10,
            front - 6,
            fz0,
            fx0 + ((fx1 - fx0) * i) / 2 + 10,
            front + 4,
            fz1,
          );
        for (let j = 1; j < 5; j++)
          k.box(
            'muntin',
            'satin',
            c.main,
            fx0,
            front - 6,
            fz0 + ((fz1 - fz0) * j) / 5 - 10,
            fx1,
            front + 4,
            fz0 + ((fz1 - fz0) * j) / 5 + 10,
          );
        break;
      }
      case 'bifold':
        for (let z = sz0 + 60; z < sz1 - 60; z += 50)
          k.box(
            'louver',
            'satin',
            shade(c.main, 0.95),
            px0 + 50,
            front - 4,
            z,
            px1 - 50,
            front + 6,
            z + 22,
          );
        break;
      default:
        // six panels: two across, three down
        panels(px0, px1, sz0, sz1, front - 3, 3, 2);
    }
    // the knob or lever at about 36 in, on the side away from the hinges; hinges on the other side
    if (style !== 'bifold') {
      const kx = knobX(hingeLeft, px0, px1);
      k.disc('knob-rose', 'chrome', '#c9c9c9', kx, 0, 28, 0, 1);
      k.box(
        'lever',
        'chrome',
        '#c9c9c9',
        kx - 70 * (hingeLeft ? 1 : -1),
        front,
        915,
        kx,
        front + 36,
        940,
      );
      k.box('latch-plate', 'chrome', '#c9c9c9', kx - 20, front, 880, kx + 20, front + 4, 1010);
      if (style === 'exterior' || style === 'craftsman')
        k.box('deadbolt', 'chrome', '#d4af37', kx - 25, front, 1050, kx + 25, front + 24, 1100);
    }
    const hx = hingeLeft ? px0 : px1 - 12;
    for (const z of [180, (sz0 + sz1) / 2, sz1 - 230])
      k.box('hinge', 'chrome', '#bcbcbc', hx, slabY0 - 3, z, hx + 12, slabY1 + 3, z + 100);
  };
  if (style === 'french') {
    slab(sx0, -2, true);
    slab(2, sx1, false);
  } else if (style === 'bifold') {
    slab(sx0, -2, true);
    slab(2, sx1, false);
  } else if (style === 'barn') {
    k.box(
      'rail',
      'metal',
      '#2a2a2a',
      x0 - w * 0.1,
      slabY0 - 60,
      h + 40,
      x1 + w,
      slabY0 - 40,
      h + 70,
    );
    slab(x0 + w * 0.15, x1 + w * 0.15, !left);
  } else if (style === 'pocket') {
    // the door slid half into the wall, its track on the head and a flush pull on the edge
    k.box('track', 'metal', '#8e9196', x0, slabY0 - 6, h - 30, x1 + w * 0.55, slabY1 + 6, h - 10);
    slab(sx0 + w * 0.5, sx1 + w * 0.5, !left);
    k.box('edge-pull', 'chrome', '#c9c9c9', sx1 - 4, slabY1, 880, sx1, slabY1 + 6, 1010);
  } else if (style === 'dutch') {
    // two leaves, the upper one opens alone; a shelf on the lower one
    k.box('lower', 'satin', c.main, sx0, slabY0, sz0, sx1, slabY1, sz0 + (sz1 - sz0) * 0.5 - 2);
    k.box('upper', 'satin', c.main, sx0, slabY0, sz0 + (sz1 - sz0) * 0.5 + 2, sx1, slabY1, sz1);
    k.box(
      'shelf',
      'satin',
      shade(c.main, 0.9),
      sx0,
      slabY1,
      sz0 + (sz1 - sz0) * 0.5 - 2,
      sx1,
      slabY1 + 70,
      sz0 + (sz1 - sz0) * 0.5 + 8,
    );
    k.box(
      'bolt',
      'chrome',
      '#c9c9c9',
      sx1 - 80,
      slabY1,
      sz0 + (sz1 - sz0) * 0.5 - 20,
      sx1 - 20,
      slabY1 + 12,
      sz0 + (sz1 - sz0) * 0.5 + 20,
    );
    k.box('lever', 'chrome', '#c9c9c9', sx1 - 90, slabY1, 915, sx1 - 20, slabY1 + 36, 940);
  } else if (style === 'storm') {
    // an aluminium frame, a glass lite over a screen panel, a closer on the hinge side
    const t = 38;
    k.box('stile-l', 'metal', c.main, sx0, slabY0, sz0, sx0 + t, slabY1, sz1);
    k.box('stile-r', 'metal', c.main, sx1 - t, slabY0, sz0, sx1, slabY1, sz1);
    k.box('rail-top', 'metal', c.main, sx0, slabY0, sz1 - t, sx1, slabY1, sz1);
    k.box(
      'rail-mid',
      'metal',
      c.main,
      sx0,
      slabY0,
      sz0 + (sz1 - sz0) * 0.45,
      sx1,
      slabY1,
      sz0 + (sz1 - sz0) * 0.45 + 60,
    );
    k.box('rail-bot', 'metal', c.main, sx0, slabY0, sz0, sx1, slabY1, sz0 + 120);
    k.box('glass', 'glass', GLASS, sx0 + t, -2, sz0 + (sz1 - sz0) * 0.45 + 60, sx1 - t, 2, sz1 - t);
    k.box(
      'screen',
      'glass',
      '#9aa0a4',
      sx0 + t,
      -1,
      sz0 + 120,
      sx1 - t,
      1,
      sz0 + (sz1 - sz0) * 0.45,
    );
    k.tube(
      'closer',
      'metal',
      '#8e9196',
      { x: sx1 - 200, y: slabY1 + 12, z: sz1 - 260 },
      { x: sx1 - 40, y: slabY1 + 12, z: sz1 - 260 },
      14,
      10,
    );
    k.box('handle', 'chrome', '#c9c9c9', sx0 + 60, slabY1, 900, sx0 + 90, slabY1 + 40, 1000);
  } else slab(sx0, sx1, left);
};
