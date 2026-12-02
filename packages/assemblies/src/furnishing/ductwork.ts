import type { Model } from './appliances';
import { shade } from './kit';

type V = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): V => ({ x, y, z });
const GALV = '#b0b4b8';

/**
 * Round duct fittings in sheet metal, centred in the box and standing on z = 0 (`dia` the duct's diameter, mm):
 * `elbow` (an adjustable 90°: four gored sections, each joined by a crimped ring), `tee` (a main run and a takeoff up), `collar` (a starter
 * collar: a short tube on a flange with the sheet-metal screws and a damper handle).
 */
export const ductFitting: Model = (k, { w, h }, c, a) => {
  const kind = a['kind'] ?? 'elbow';
  const dia = Number(a['dia'] ?? Math.min(w, h) * 0.55);
  const r = Math.min(dia / 2, w * 0.4);
  const steel = c.main.length === 7 ? c.main : GALV;
  const ring = (p: V, q: V, rr: number): void => {
    k.tube('crimp', 'metal', shade(steel, 0.88), p, q, rr * 1.04, 16);
  };
  if (kind === 'collar') {
    k.tube('flange', 'metal', shade(steel, 0.92), v(0, 0, 0), v(0, 0, 3), r * 1.45, 18);
    k.tube('collar', 'metal', steel, v(0, 0, 3), v(0, 0, h), r, 18);
    ring(v(0, 0, h * 0.5), v(0, 0, h * 0.5 + 4), r);
    // the damper rod and its wing nut across the collar
    k.tube('rod', 'metal', '#8e9196', v(-r * 1.15, 0, h * 0.55), v(r * 1.15, 0, h * 0.55), 1.8, 6);
    k.box('handle', 'metal', '#8e9196', r * 1.15, -3, h * 0.55 - 8, r * 1.15 + 14, 3, h * 0.55 + 8);
    for (let i = 0; i < 4; i++) {
      const t = (i * Math.PI) / 2 + Math.PI / 4;
      k.tube(
        'screw',
        'metal',
        '#6c7076',
        v(Math.cos(t) * r * 1.22, Math.sin(t) * r * 1.22, 1),
        v(Math.cos(t) * r * 1.22, Math.sin(t) * r * 1.22, 3.4),
        2,
        6,
      );
    }
    return;
  }
  if (kind === 'tee') {
    const cz = h * 0.35;
    k.tube('run', 'metal', steel, v(-w / 2, 0, cz), v(w / 2, 0, cz), r, 18);
    k.tube('takeoff', 'metal', steel, v(0, 0, cz), v(0, 0, h), r * 0.9, 18);
    ring(v(-w / 2 + 14, 0, cz), v(-w / 2 + 18, 0, cz), r);
    ring(v(w / 2 - 18, 0, cz), v(w / 2 - 14, 0, cz), r);
    ring(v(0, 0, h * 0.78), v(0, 0, h * 0.78 + 4), r * 0.9);
    return;
  }
  // an adjustable elbow: four gored sections turning from along x to up z, each pair joined by a crimped band
  const cx0 = -w / 2;
  const pts: V[] = [];
  const rad = Math.min(w, h) * 0.38;
  for (let i = 0; i <= 4; i++) {
    const t = (i / 4) * (Math.PI / 2);
    pts.push(
      v(
        cx0 + (w / 2 - rad * 0.2) + Math.sin(t) * rad,
        0,
        r + (h - r * 2 - rad) * 0 + (1 - Math.cos(t)) * rad,
      ),
    );
  }
  k.tube('end', 'metal', steel, v(-w / 2, 0, r), v(pts[0]!.x, 0, pts[0]!.z), r, 18);
  for (let i = 0; i < 4; i++) {
    k.tube('gore', 'metal', steel, pts[i]!, pts[i + 1]!, r, 18);
    if (i > 0) ring(v(pts[i]!.x - 1.5, 0, pts[i]!.z), v(pts[i]!.x + 1.5, 0, pts[i]!.z), r);
  }
  const last = pts[4]!;
  k.tube('end', 'metal', steel, last, v(last.x, 0, h), r, 18);
};

/**
 * Larger HVAC pieces:
 * `boot` (a register boot: a rectangle at the floor, a collar, with a mounting flange and ears), `plenum` (a sheet metal box with takeoff
 * collars on one face and a flange), `coil` (an evaporator coil: an A of fins in a cabinet over a drain pan, with the two lines),
 * `pad` (a condenser pad: concrete with a bevelled edge), `pump` (a condensate pump: a tank, motor, tube and a float lead),
 * `flue` (a flue pipe: double-wall with bands, `pvc` a plain pipe with a coupling), `wallcap` (an exterior vent cap with a hood and a flap),
 * `lineset` (a refrigerant line set: a thick insulated suction line and a thin liquid line side by side).
 */
export const hvacPart: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'boot';
  const steel = c.main.length === 7 ? c.main : GALV;
  if (kind === 'boot') {
    const t = 1.2;
    // a rectangular box from the floor grille down to a round collar on the side/top
    k.box('rim', 'metal', shade(steel, 1.05), -w / 2, -d / 2, h - 12, w / 2, d / 2, h);
    k.box('wall', 'metal', steel, -w / 2, -d / 2, h * 0.3, -w / 2 + t, d / 2, h - 12);
    k.box('wall', 'metal', steel, w / 2 - t, -d / 2, h * 0.3, w / 2, d / 2, h - 12);
    k.box('wall', 'metal', steel, -w / 2, -d / 2, h * 0.3, w / 2, -d / 2 + t, h - 12);
    k.box('wall', 'metal', steel, -w / 2, d / 2 - t, h * 0.3, w / 2, d / 2, h - 12);
    k.tube('collar', 'metal', steel, v(0, 0, h * 0.3), v(0, 0, 0), Math.min(w, d) * 0.4, 16);
    k.tube(
      'crimp',
      'metal',
      shade(steel, 0.88),
      v(0, 0, h * 0.12),
      v(0, 0, h * 0.16),
      Math.min(w, d) * 0.42,
      16,
    );
    for (const s of [-1, 1])
      k.box(
        'ear',
        'metal',
        steel,
        s * (w / 2 + 10) - 10,
        -6,
        h - 12,
        s * (w / 2 + 10) + 10,
        6,
        h - 10,
      );
    return;
  }
  if (kind === 'plenum') {
    const t = 1.2;
    k.box('shell', 'metal', steel, -w / 2, -d / 2, 0, w / 2, d / 2, h);
    k.box(
      'flange',
      'metal',
      shade(steel, 0.9),
      -w / 2 - 14,
      -d / 2 - 14,
      0,
      w / 2 + 14,
      d / 2 + 14,
      4,
    );
    // the seams down the corners
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      k.box(
        'seam',
        'metal',
        shade(steel, 0.8),
        x * (w / 2) - 1,
        y * (d / 2) - 1,
        4,
        x * (w / 2) + 1,
        y * (d / 2) + 1,
        h,
      );
    const n = (a['takeoffs'] ?? '3') === '0' ? 0 : 3;
    for (let i = 0; i < n; i++) {
      const x = -w * 0.3 + i * w * 0.3;
      k.tube('takeoff', 'metal', steel, v(x, d / 2, h * 0.6), v(x, d / 2 + 60, h * 0.6), 40, 16);
      k.tube(
        'collar-flange',
        'metal',
        shade(steel, 0.9),
        v(x, d / 2, h * 0.6),
        v(x, d / 2 + 3, h * 0.6),
        50,
        16,
      );
    }
    void t;
    return;
  }
  if (kind === 'coil') {
    // the cabinet's two sides and the drain pan, the A of two slanted fin packs, and the lines
    k.box('pan', 'metal', '#8a8f94', -w / 2, -d / 2, 0, w / 2, d / 2, 40);
    k.box('pan-lip', 'metal', '#8a8f94', -w / 2, -d / 2, 40, w / 2, -d / 2 + 6, 90);
    k.box('pan-lip', 'metal', '#8a8f94', -w / 2, d / 2 - 6, 40, w / 2, d / 2, 90);
    k.box('side', 'metal', steel, -w / 2, -d / 2, 40, -w / 2 + 3, d / 2, h);
    k.box('side', 'metal', steel, w / 2 - 3, -d / 2, 40, w / 2, d / 2, h);
    for (const s of [-1, 1]) {
      k.bar(
        'fins',
        'metal',
        '#c9a24a',
        v(s * (w * 0.4), 0, 50),
        v(0, 0, h - 10),
        d * 0.9,
        60,
        v(0, 1, 0),
      );
      for (let i = 1; i < 12; i++) {
        const f = i / 12;
        k.bar(
          'fin',
          'metal',
          '#e0b84a',
          v(s * w * 0.4 * (1 - f), -d * 0.45, 50 + (h - 60) * f),
          v(s * w * 0.4 * (1 - f), d * 0.45, 50 + (h - 60) * f),
          4,
          0.6,
          v(0, 0, 1),
        );
      }
    }
    k.tube('suction', 'metal', '#b87333', v(w / 2, 0, h * 0.35), v(w / 2 + 40, 0, h * 0.35), 9, 10);
    k.tube(
      'liquid',
      'metal',
      '#b87333',
      v(w / 2, -d * 0.2, h * 0.5),
      v(w / 2 + 40, -d * 0.2, h * 0.5),
      4.5,
      8,
    );
    k.tube('drain', 'gloss', '#e8e8e4', v(0, d / 2, 20), v(0, d / 2 + 40, 20), 10, 10);
    return;
  }
  if (kind === 'pad') {
    k.box('slab', 'stone', '#b9b6ae', -w / 2, -d / 2, 0, w / 2, d / 2, h * 0.7);
    k.box('top', 'stone', '#c4c1b9', -w / 2 + 12, -d / 2 + 12, h * 0.7, w / 2 - 12, d / 2 - 12, h);
    // the bevel between: a chamfer ring of four strips
    k.box(
      'chamfer',
      'stone',
      '#bfbcb4',
      -w / 2 + 4,
      -d / 2 + 4,
      h * 0.7,
      w / 2 - 4,
      -d / 2 + 12,
      h * 0.9,
    );
    k.box(
      'chamfer',
      'stone',
      '#bfbcb4',
      -w / 2 + 4,
      d / 2 - 12,
      h * 0.7,
      w / 2 - 4,
      d / 2 - 4,
      h * 0.9,
    );
    k.box(
      'chamfer',
      'stone',
      '#bfbcb4',
      -w / 2 + 4,
      -d / 2 + 12,
      h * 0.7,
      -w / 2 + 12,
      d / 2 - 12,
      h * 0.9,
    );
    k.box(
      'chamfer',
      'stone',
      '#bfbcb4',
      w / 2 - 12,
      -d / 2 + 12,
      h * 0.7,
      w / 2 - 4,
      d / 2 - 12,
      h * 0.9,
    );
    return;
  }
  if (kind === 'pump') {
    k.box('tank', 'gloss', '#2f3235', -w * 0.42, -d * 0.4, 0, w * 0.1, d * 0.4, h * 0.55);
    k.box('lid', 'gloss', '#3a3d41', -w * 0.44, -d * 0.42, h * 0.55, w * 0.12, d * 0.42, h * 0.62);
    k.tube(
      'motor',
      'gloss',
      '#3a3d41',
      v(w * 0.2, 0, h * 0.2),
      v(w * 0.42, 0, h * 0.2),
      h * 0.18,
      14,
    );
    k.tube('discharge', 'gloss', '#e8e8e4', v(-w * 0.3, 0, h * 0.62), v(-w * 0.3, 0, h), 6, 8);
    k.tube('inlet', 'rubber', '#c8ccd0', v(-w * 0.42, 0, h * 0.4), v(-w / 2, 0, h * 0.4), 7, 8);
    k.tube('lead', 'rubber', '#3a3d41', v(0, d * 0.4, h * 0.3), v(0, d / 2, h * 0.3), 2, 6);
    return;
  }
  if (kind === 'flue') {
    const r = w / 2;
    const pvc = (a['pvc'] ?? '0') === '1';
    if (pvc) {
      k.tube('pipe', 'gloss', '#f2f2ee', v(0, 0, 0), v(0, 0, h), r, 16);
      for (const z of [h * 0.33, h * 0.66])
        k.tube('coupling', 'gloss', '#f2f2ee', v(0, 0, z - 20), v(0, 0, z + 20), r * 1.18, 16);
      return;
    }
    k.tube('outer', 'metal', '#b0b4b8', v(0, 0, 8), v(0, 0, h), r, 18);
    k.tube('inner', 'metal', '#d8dadc', v(0, 0, 0), v(0, 0, 14), r * 0.82, 18);
    for (const z of [h * 0.04, h * 0.5, h * 0.96])
      k.tube('band', 'metal', '#8e9196', v(0, 0, z - 10), v(0, 0, z + 10), r * 1.06, 18);
    k.tube('lock', 'metal', '#8e9196', v(0, 0, h * 0.5 - 3), v(0, 0, h * 0.5 + 3), r * 1.12, 18);
    return;
  }
  if (kind === 'wallcap') {
    k.box('plate', 'metal', '#e8e8e4', -w / 2, -d / 2, 0, w / 2, d / 2, 3);
    k.tube('collar', 'metal', '#e8e8e4', v(0, 0, 3), v(0, 0, h * 0.5), w * 0.28, 16);
    k.box('hood', 'metal', '#d8d8d4', -w * 0.4, -d * 0.4, h * 0.5, w * 0.4, d * 0.4, h);
    k.box('flap', 'metal', '#b9bcc0', -w * 0.3, d * 0.38, h * 0.08, w * 0.3, d * 0.38 + 2, h * 0.5);
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      k.tube(
        'screw',
        'metal',
        '#8e9196',
        v(x * (w / 2 - 8), y * (d / 2 - 8), 3),
        v(x * (w / 2 - 8), y * (d / 2 - 8), 5.6),
        2.2,
        6,
      );
    return;
  }
  // lineset: a fat insulated suction line and a thin insulated liquid line side by side, with the copper at the ends
  const r1 = Math.min(w, d) * 0.28;
  const r2 = r1 * 0.55;
  k.tube('suction', 'rubber', '#2a2b2e', v(-r1 * 0.7, 0, 30), v(-r1 * 0.7, 0, h - 30), r1, 14);
  k.tube('liquid', 'rubber', '#2a2b2e', v(r2 * 1.9, 0, 30), v(r2 * 1.9, 0, h - 30), r2, 12);
  for (const z of [0, h - 30]) {
    k.tube('copper', 'metal', '#b87333', v(-r1 * 0.7, 0, z), v(-r1 * 0.7, 0, z + 30), r1 * 0.5, 10);
    k.tube('copper', 'metal', '#b87333', v(r2 * 1.9, 0, z), v(r2 * 1.9, 0, z + 30), r2 * 0.5, 8);
  }
  k.box('tape', 'matte', '#c9c9c4', -r1 * 1.7, -1, h * 0.5, r2 * 3, 1, h * 0.5 + 30);
};
