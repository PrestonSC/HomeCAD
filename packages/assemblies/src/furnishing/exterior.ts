import type { Model } from './appliances';
import { shade, type Kit } from './kit';

type V = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): V => ({ x, y, z });
const T = 0.9;

/** A K-style gutter section along x from xa to xb at y = yc: a back wall, a bottom and the stepped front, with its hem beads. */
const trough = (
  k: Kit,
  xa: number,
  xb: number,
  yc: number,
  W: number,
  H: number,
  color: string,
): void => {
  const x0 = Math.min(xa, xb);
  const x1 = Math.max(xa, xb);
  const y0 = yc - W / 2;
  const y1 = yc + W / 2;
  k.box('back', 'metal', color, x0, y0, 0, x1, y0 + T, H);
  k.box('bottom', 'metal', color, x0, y0, 0, x1, y1, T);
  // the K-style front: a lower face and a stepped, ogee upper
  k.box('front-low', 'metal', color, x0, y1 - T, 0, x1, y1, H * 0.55);
  k.box('front-up', 'metal', shade(color, 1.04), x0, y1 - T - 6, H * 0.55, x1, y1, H * 0.8);
  k.box('front-top', 'metal', shade(color, 1.08), x0, y1 - T - 12, H * 0.8, x1, y1 - 6, H);
  k.box('bead', 'metal', shade(color, 0.92), x0, y0 - 2, H - 4, x1, y0 + T, H);
};

/** The same, along y from ya to yb at x = xc. */
const troughY = (
  k: Kit,
  ya: number,
  yb: number,
  xc: number,
  W: number,
  H: number,
  color: string,
): void => {
  const y0 = Math.min(ya, yb);
  const y1 = Math.max(ya, yb);
  const x0 = xc - W / 2;
  const x1 = xc + W / 2;
  k.box('back', 'metal', color, x0, y0, 0, x0 + T, y1, H);
  k.box('bottom', 'metal', color, x0, y0, 0, x1, y1, T);
  k.box('front-low', 'metal', color, x1 - T, y0, 0, x1, y1, H * 0.55);
  k.box('front-up', 'metal', shade(color, 1.04), x1 - T - 6, y0, H * 0.55, x1, y1, H * 0.8);
  k.box('front-top', 'metal', shade(color, 1.08), x1 - T - 12, y0, H * 0.8, x1 - 6, y1, H);
  k.box('bead', 'metal', shade(color, 0.92), x0 - 2, y0, H - 4, x0 + T, y1, H);
};

/**
 * Gutter parts, 5 in K-style, in the item's colour: `corner` (inside, or outside with `out=1`: two runs meeting at a right angle),
 * `endcap` (a stamped end with its sealant bead), `outlet` (a drop outlet with a rectangular stub for a 2 x 3 in downspout),
 * `elbow` (a downspout elbow A: two rectangular runs joined by an angled piece, with a crimped band at each joint), `hanger` (a hidden hanger:
 * a clip, a strap and a screw), `splash` (a concrete splash block with a sloped channel), `extension` (a flexible corrugated extension),
 * `guard` (a mesh guard in a frame).
 */
export const gutterPart: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'corner';
  const col = c.main;
  const W = Math.min(110, Math.min(w, d) * 0.7);
  if (kind === 'corner') {
    const out = (a['out'] ?? '0') === '1';
    trough(k, -w / 2, w * 0.1, -d / 2 + W / 2, W, h, col);
    troughY(k, -d / 2, d / 2, w * 0.1 - W / 2 + (out ? 0 : 0), W, h, col);
    // the mitred joint: a riveted lap and sealant
    k.box(
      'lap',
      'metal',
      shade(col, 0.9),
      w * 0.1 - W,
      -d / 2 + 2,
      h * 0.2,
      w * 0.1,
      -d / 2 + 2 + W,
      h * 0.22,
    );
    for (const [x, y] of [
      [w * 0.1 - W * 0.8, -d / 2 + W * 0.3],
      [w * 0.1 - W * 0.2, -d / 2 + W * 0.7],
    ] as const)
      k.tube('rivet', 'metal', '#8e9196', v(x, y, h * 0.22), v(x, y, h * 0.22 + 2), 2.2, 6);
    return;
  }
  if (kind === 'endcap') {
    k.box('plate', 'metal', col, -w / 2, -d / 2, 0, w / 2, -d / 2 + 2.4, h);
    k.box('rim', 'metal', shade(col, 1.08), -w / 2 + 6, -d / 2 + 2.4, 6, w / 2 - 6, -d / 2 + 5, 8);
    k.box(
      'rim',
      'metal',
      shade(col, 1.08),
      -w / 2 + 6,
      -d / 2 + 2.4,
      h - 8,
      w / 2 - 6,
      -d / 2 + 5,
      h - 6,
    );
    k.box('seal', 'rubber', '#d8d8d4', -w / 2 + 4, -d / 2 + 2.4, 4, -w / 2 + 6, -d / 2 + 5, h - 4);
    k.box('seal', 'rubber', '#d8d8d4', w / 2 - 6, -d / 2 + 2.4, 4, w / 2 - 4, -d / 2 + 5, h - 4);
    k.box(
      'tab',
      'metal',
      shade(col, 0.9),
      -w * 0.25,
      -d / 2 + 2.4,
      h * 0.8,
      w * 0.25,
      -d / 2 + 5,
      h * 0.88,
    );
    return;
  }
  if (kind === 'outlet') {
    trough(k, -w / 2, w / 2, 0, Math.min(W, d * 0.9), h, col);
    // the drop: a rectangular stub (2 x 3 in) with a flange, going down through the bottom
    k.box('flange', 'metal', shade(col, 0.9), -22, -29, T, 22, 29, T + 2);
    k.box('stub', 'metal', shade(col, 0.95), -19, -25, -h * 0.0 - 2, 19, 25, T);
    k.box('hole', 'matte', '#26272a', -15, -21, T + 0.1, 15, 21, T + 2.3);
    return;
  }
  if (kind === 'elbow') {
    const sw = 51;
    const sd = 76;
    k.box(
      'upper',
      'metal',
      col,
      -sw / 2,
      -sd / 2 + sd * 0.1,
      h * 0.7,
      sw / 2,
      (sd / 2) * 0.0 + sd * 0.1 + sd * 0.4,
      h,
    );
    // the angled piece forward, then the lower run
    k.bar(
      'slant',
      'metal',
      shade(col, 0.97),
      v(0, -sd * 0.1, h * 0.7),
      v(0, sd * 0.3, h * 0.28),
      sw,
      1.1,
      v(1, 0, 0),
    );
    k.bar(
      'slant',
      'metal',
      shade(col, 0.97),
      v(-sw / 2 + 0.5, -sd * 0.1, h * 0.7),
      v(-sw / 2 + 0.5, sd * 0.3, h * 0.28),
      3,
      1.1,
      v(1, 0, 0),
    );
    k.box(
      'lower',
      'metal',
      col,
      -sw / 2,
      sd * 0.3 - sd * 0.2,
      0,
      sw / 2,
      sd * 0.3 + sd * 0.2,
      h * 0.3,
    );
    for (const z of [h * 0.7, h * 0.28])
      k.box(
        'band',
        'metal',
        shade(col, 0.88),
        -sw / 2 - 1,
        -sd * 0.3,
        z - 1.5,
        sw / 2 + 1,
        sd * 0.5,
        z + 1.5,
      );
    return;
  }
  if (kind === 'hanger') {
    // a hidden hanger: a clip over the gutter's front lip, a strap to the back and a long screw through a ferrule
    k.box('strap', 'metal', '#b0b4b8', -w * 0.3, -d / 2, h * 0.55, w * 0.3, d / 2, h * 0.6);
    k.box('clip', 'metal', '#b0b4b8', -w * 0.3, d / 2 - 2, h * 0.2, w * 0.3, d / 2, h * 0.6);
    k.tube('ferrule', 'metal', '#8e9196', v(0, -d * 0.2, 0), v(0, -d * 0.2, h * 0.55), 3.5, 8);
    k.tube('screw', 'metal', '#6c7076', v(0, -d * 0.2, 0), v(0, -d * 0.2, h * 0.6), 1.8, 6);
    return;
  }
  if (kind === 'splash') {
    k.box('base', 'stone', '#b9b6ae', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.45);
    k.box('rim', 'stone', '#c4c1b9', -w / 2, -d / 2, h * 0.45, w / 2, -d / 2 + 60, h);
    k.box('rim', 'stone', '#c4c1b9', -w / 2, d / 2 - 60, h * 0.45, w / 2, d / 2, h);
    k.box('end', 'stone', '#c4c1b9', -w / 2, -d / 2 + 60, h * 0.45, -w / 2 + 70, d / 2 - 60, h);
    // the sloped channel floor: a ramp down away from the downspout
    k.bar(
      'ramp',
      'stone',
      '#bdbab2',
      v(-w / 2 + 70, 0, h * 0.7),
      v(w / 2, 0, h * 0.46),
      d - 120,
      6,
      v(0, 0, 1),
    );
    return;
  }
  if (kind === 'extension') {
    // a flexible extension: corrugated rectangular tube along z with ribs
    const n = Math.floor(h / 36);
    k.box('tube', 'metal', shade(col, 0.95), -w / 2 + 3, -d / 2 + 3, 0, w / 2 - 3, d / 2 - 3, h);
    for (let i = 0; i < n; i++)
      k.box('rib', 'metal', col, -w / 2, -d / 2, i * 36, w / 2, d / 2, i * 36 + 16);
    return;
  }
  // guard: a frame with a perforated mesh between (length along y)
  k.box('edge', 'metal', '#3a3d41', -w / 2, -d / 2, 0, -w / 2 + 6, d / 2, h);
  k.box('edge', 'metal', '#3a3d41', w / 2 - 6, -d / 2, 0, w / 2, d / 2, h);
  k.box('mesh', 'metal', '#2a2b2e', -w / 2 + 6, -d / 2, h * 0.5, w / 2 - 6, d / 2, h * 0.6);
  const n = Math.floor(d / 30);
  for (let i = 0; i < n; i++)
    k.box(
      'hole',
      'matte',
      '#8e9196',
      -w / 2 + 14,
      -d / 2 + i * (d / n) + 6,
      h * 0.6,
      w / 2 - 14,
      -d / 2 + i * (d / n) + 12,
      h * 0.6 + 0.3,
    );
};

/**
 * Roof and eave parts: `ridge` (a ridge vent: a baffle, a louvred cap and end caps), `soffit` (a vented soffit strip: slots along its length),
 * `box` (a static roof box vent: a flange and a louvred hood), `boot` (a pipe boot flashing: a base plate and a stepped rubber collar; `round=1` for a
 * roof flashing with a round base), `drainpipe` (a corrugated perforated drain pipe: rings and slots along y).
 */
export const roofPart: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'ridge';
  const col = c.main;
  if (kind === 'ridge') {
    k.box('baffle', 'matte', '#6c7076', -w / 2, -d / 2, 0, w / 2, d / 2, 3);
    k.box('cap', 'matte', col, -w * 0.4, -d / 2, 3, w * 0.4, d / 2, h * 0.7);
    k.box('lip', 'matte', shade(col, 0.9), -w / 2, -d / 2, 3, -w * 0.4, d / 2, h * 0.4);
    k.box('lip', 'matte', shade(col, 0.9), w * 0.4, -d / 2, 3, w / 2, d / 2, h * 0.4);
    const n = Math.floor(d / 40);
    for (let i = 0; i < n; i++)
      for (const s of [-1, 1])
        k.box(
          'louver',
          'rubber',
          '#26272a',
          s * w * 0.4 - (s < 0 ? 0 : 6),
          -d / 2 + i * (d / n) + 8,
          3.5,
          s * w * 0.4 + (s < 0 ? 6 : 0),
          -d / 2 + i * (d / n) + 24,
          h * 0.7 + 0.2,
        );
    return;
  }
  if (kind === 'soffit') {
    k.box('strip', 'metal', col, -w / 2, -d / 2, 0, w / 2, d / 2, h);
    const n = Math.floor(d / 80);
    for (let i = 0; i < n; i++)
      k.box(
        'slot',
        'matte',
        '#26272a',
        -w * 0.3,
        -d / 2 + i * (d / n) + 20,
        h - 0.2,
        w * 0.3,
        -d / 2 + i * (d / n) + 62,
        h + 0.2,
      );
    k.box('rib', 'metal', shade(col, 0.9), -w / 2, -d / 2, h, -w / 2 + 4, d / 2, h + 1.5);
    k.box('rib', 'metal', shade(col, 0.9), w / 2 - 4, -d / 2, h, w / 2, d / 2, h + 1.5);
    return;
  }
  if (kind === 'box') {
    k.box('flange', 'metal', col, -w / 2, -d / 2, 0, w / 2, d / 2, 3);
    k.box('hood', 'metal', shade(col, 1.04), -w * 0.4, -d * 0.4, 3, w * 0.4, d * 0.4, h);
    for (let i = 0; i < 6; i++)
      k.box(
        'louver',
        'rubber',
        '#26272a',
        -w * 0.34 + i * w * 0.136,
        d * 0.4 - 0.2,
        h * 0.3,
        -w * 0.34 + i * w * 0.136 + 18,
        d * 0.4 + 0.5,
        h * 0.8,
      );
    k.box('lip', 'metal', shade(col, 0.88), -w * 0.42, -d * 0.42, h - 6, w * 0.42, d * 0.42, h);
    return;
  }
  if (kind === 'boot') {
    const round = (a['round'] ?? '0') === '1';
    if (round) k.disc('base', 'metal', '#8a8f94', 0, 0, w / 2, 0, 2.4, 24);
    else k.box('base', 'metal', '#8a8f94', -w / 2, -d / 2, 0, w / 2, d / 2, 2.4);
    k.tube('cone', 'metal', '#8a8f94', v(0, 0, 2.4), v(0, 0, h * 0.5), w * 0.2, 18);
    k.tube('collar', 'rubber', '#26272a', v(0, 0, h * 0.5), v(0, 0, h * 0.82), w * 0.14, 18);
    for (const z of [0.62, 0.74])
      k.tube('step', 'rubber', '#2f3235', v(0, 0, h * z), v(0, 0, h * z + 3), w * 0.16, 18);
    k.tube('clamp', 'metal', '#b9bcc0', v(0, 0, h * 0.84), v(0, 0, h * 0.9), w * 0.15, 18);
    return;
  }
  // a corrugated perforated drain pipe along y
  const r = Math.min(w, h) / 2;
  k.tube('pipe', 'rubber', '#26272a', v(0, -d / 2, r), v(0, d / 2, r), r * 0.92, 18);
  const n = Math.floor(d / 90);
  for (let i = 0; i < n; i++) {
    const y = -d / 2 + i * (d / n);
    k.tube('rib', 'rubber', '#3a3d41', v(0, y, r), v(0, y + 22, r), r, 18);
  }
  for (let i = 0; i < n; i++)
    k.box(
      'slot',
      'matte',
      '#8e9196',
      -r * 0.5,
      -d / 2 + i * (d / n) + 40,
      r * 2 - 0.5,
      r * 0.5,
      -d / 2 + i * (d / n) + 62,
      r * 2 + 0.2,
    );
};
