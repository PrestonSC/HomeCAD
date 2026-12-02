import type { Model } from './appliances';
import { shade } from './kit';

type V = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): V => ({ x, y, z });

const BRASS = '#c8a24a';
const BLACK_IRON = '#3a3d41';
const STEEL = '#b9bcc0';

/** A pipe's colour and finish by material: DWV plastic keeps the item's colour; brass and black iron have their own. */
const finish = (mat: string, main: string): { color: string; cls: 'gloss' | 'metal' | 'satin' } =>
  mat === 'pex' || mat === 'brass'
    ? { color: BRASS, cls: 'metal' }
    : mat === 'gas'
      ? { color: BLACK_IRON, cls: 'satin' }
      : { color: main, cls: 'gloss' };

/**
 * Pipe fittings, standing on z = 0 with their centre in the middle of the box, `od` the pipe's outside diameter (mm):
 * `kind` elbow (90°), elbow45, tee, wye (a branch at 45°), coupling, stub (a drop-ear elbow with a mounting plate), clamp (a crimp ring).
 * `mat` dwv or pvc (a plastic socket at each end), pex (brass with barbs and a crimp ring), gas (black iron with threads).
 */
export const fitting: Model = (k, { w, h }, c, a) => {
  const kind = a['kind'] ?? 'elbow';
  const mat = a['mat'] ?? 'dwv';
  const od = Math.min(Number(a['od'] ?? Math.min(w, h) * 0.6), Math.min(w, h) * 0.62);
  const { color, cls } = finish(mat, c.main);
  const r = od / 2;
  // a socket (plastic) is wider than the pipe; a barb (brass) is not; a thread (iron) is a bit
  const rb = mat === 'dwv' || mat === 'pvc' ? r * 1.12 : mat === 'gas' ? r * 1.15 : r * 0.95;
  const cz = h / 2;
  const L = w / 2;
  const end = (p: V, dir: V, len: number, role: string): void => {
    const q = v(p.x + dir.x * len, p.y + dir.y * len, p.z + dir.z * len);
    k.tube(role, cls, color, p, q, rb, 16);
    // the end: a lip on a plastic socket, a barb ring on brass, thread bands on iron
    if (mat === 'dwv' || mat === 'pvc')
      k.tube(
        'lip',
        cls,
        shade(color, 0.92),
        q,
        v(q.x - dir.x * 3, q.y - dir.y * 3, q.z - dir.z * 3),
        rb * 1.08,
        16,
      );
    else if (mat === 'pex')
      for (const f of [0.55, 0.8])
        k.tube(
          'barb',
          cls,
          shade(color, 1.1),
          v(p.x + dir.x * len * f, p.y + dir.y * len * f, p.z + dir.z * len * f),
          v(
            p.x + dir.x * (len * f + 1.6),
            p.y + dir.y * (len * f + 1.6),
            p.z + dir.z * (len * f + 1.6),
          ),
          rb * 1.18,
          16,
        );
    else
      for (const f of [0.5, 0.65, 0.8])
        k.tube(
          'thread',
          cls,
          shade(color, 1.25),
          v(p.x + dir.x * len * f, p.y + dir.y * len * f, p.z + dir.z * len * f),
          v(
            p.x + dir.x * (len * f + 1.2),
            p.y + dir.y * (len * f + 1.2),
            p.z + dir.z * (len * f + 1.2),
          ),
          rb * 1.08,
          16,
        );
  };
  const centre = v(0, 0, cz);
  const ctr = (role: string): void => {
    k.disc(role, cls, color, 0, 0, rb * 1.05, Math.max(0, cz - rb * 1.05), cz + rb * 1.05, 18);
  };
  if (kind === 'clamp') {
    k.disc('ring', 'metal', STEEL, 0, 0, w / 2, 0, h, 20);
    k.disc('bore', 'matte', '#26272a', 0, 0, w / 2 - 2.4, -0.1, h + 0.1, 18);
    k.box('ear', 'metal', shade(STEEL, 0.9), -w * 0.12, w / 2 - 1, 0, w * 0.12, w / 2 + 5, h);
    return;
  }
  if (kind === 'coupling') {
    end(v(-L, 0, cz), v(1, 0, 0), L, 'half');
    end(v(L, 0, cz), v(-1, 0, 0), L, 'half');
    k.tube('ridge', cls, shade(color, 1.1), v(-2, 0, cz), v(2, 0, cz), rb * 1.12, 16);
    return;
  }
  ctr('hub');
  if (kind === 'elbow' || kind === 'stub') {
    end(v(-L, 0, cz), v(1, 0, 0), L, 'leg');
    end(v(0, 0, h), v(0, 0, -1), h - cz, 'leg');
    if (kind === 'stub') {
      // a drop-ear: a mounting plate behind the elbow with two screw holes
      k.box(
        'ear',
        cls,
        shade(color, 0.95),
        -r * 1.8,
        r * 0.9,
        cz - r * 1.4,
        r * 1.8,
        r * 0.9 + 3,
        cz + r * 1.4,
      );
      for (const s of [-1, 1])
        k.box(
          'hole',
          'matte',
          '#26272a',
          s * r * 1.2 - 1.6,
          r * 0.9 - 0.2,
          cz - 1.6,
          s * r * 1.2 + 1.6,
          r * 0.9 + 3.2,
          cz + 1.6,
        );
    }
    return;
  }
  if (kind === 'elbow45') {
    end(v(-L, 0, cz), v(1, 0, 0), L, 'leg');
    const s = Math.SQRT1_2;
    const run = Math.min(L, h - cz) / s;
    end(v(0, 0, cz), v(s, 0, s), run, 'leg');
    return;
  }
  if (kind === 'wye') {
    end(v(-L, 0, cz), v(1, 0, 0), L * 2, 'run');
    const s = Math.SQRT1_2;
    end(v(0, 0, cz), v(s, 0, s), Math.min(L, h - cz) / s, 'branch');
    return;
  }
  // tee: a run straight through and a branch up
  end(v(-L, 0, cz), v(1, 0, 0), L * 2, 'run');
  end(v(0, 0, cz), v(0, 0, 1), h - cz, 'branch');
  void centre;
};

/**
 * Valves, pipe axis along x, standing on z = 0:
 * `ball` (a body, two ends and a lever handle), `gas` (the same with a yellow handle), `stop` (an angle stop: in from below, out to the
 * front, a knob on the side), `check` (a vertical check valve with two rubber couplings), `vacuum` (a vacuum breaker cap),
 * `bypass` (three ball valves on a loop of pipe), `rpz` (a reduced-pressure backflow assembly), `aav` (an air admittance valve).
 */
export const valve: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'ball';
  const brass = c.main.length === 7 ? c.main : BRASS;
  const handle = (cx: number, cz0: number, len: number, color: string, wide = 6): void => {
    k.tube('stem', 'metal', STEEL, v(cx, 0, cz0), v(cx, 0, cz0 + 9), 3.2, 8);
    k.box(
      'lever',
      'gloss',
      color,
      cx - len / 2,
      -wide / 2,
      cz0 + 9,
      cx + len / 2,
      wide / 2,
      cz0 + 12.5,
    );
    k.box(
      'grip',
      'rubber',
      shade(color, 0.7),
      cx + len / 2 - 14,
      -wide / 2 - 0.5,
      cz0 + 8.5,
      cx + len / 2,
      wide / 2 + 0.5,
      cz0 + 13,
    );
  };
  if (kind === 'ball' || kind === 'gas') {
    const cz = Math.min(d, h) / 2;
    const r = Math.min(d, h) * 0.34;
    k.tube('pipe', 'metal', brass, v(-w / 2, 0, cz), v(w / 2, 0, cz), r * 0.75, 14);
    k.disc('body', 'metal', brass, 0, 0, r * 1.25, cz - r * 1.1, cz + r * 1.1, 14);
    for (const s of [-1, 1])
      k.tube(
        'nut',
        'metal',
        shade(brass, 1.1),
        v(s * w * 0.3, 0, cz),
        v(s * w * 0.38, 0, cz),
        r * 1.05,
        6,
      );
    handle(0, cz + r * 1.1, w * 0.78, kind === 'gas' ? '#e0b020' : '#c0392b');
    return;
  }
  if (kind === 'stop') {
    // in from below, out to the front, a knob out to the side
    k.tube('inlet', 'metal', brass, v(0, 0, 0), v(0, 0, h * 0.5), w * 0.12, 12);
    k.disc('body', 'metal', brass, 0, 0, w * 0.2, h * 0.38, h * 0.62, 12);
    k.tube('outlet', 'metal', brass, v(0, 0, h * 0.5), v(0, d / 2, h * 0.5), w * 0.1, 12);
    k.tube(
      'nut',
      'metal',
      shade(brass, 1.15),
      v(0, d * 0.32, h * 0.5),
      v(0, d * 0.4, h * 0.5),
      w * 0.15,
      6,
    );
    k.tube('stem', 'metal', STEEL, v(0, 0, h * 0.5), v(w * 0.4, 0, h * 0.5), w * 0.05, 8);
    k.disc('knob', 'metal', '#d8dadc', w * 0.42, 0, w * 0.1, h * 0.38, h * 0.62, 10);
    return;
  }
  if (kind === 'check') {
    k.tube('body', 'gloss', c.main, v(0, 0, h * 0.1), v(0, 0, h * 0.9), w * 0.28, 16);
    for (const z of [h * 0.05, h * 0.82]) {
      k.tube('coupling', 'rubber', '#26272a', v(0, 0, z), v(0, 0, z + h * 0.13), w * 0.4, 16);
      k.tube('band', 'metal', STEEL, v(0, 0, z + h * 0.02), v(0, 0, z + h * 0.05), w * 0.43, 16);
    }
    k.box('arrow', 'matte', '#26272a', -2, -w * 0.28 - 0.3, h * 0.35, 2, -w * 0.28 + 0.3, h * 0.6);
    return;
  }
  if (kind === 'vacuum') {
    k.tube('body', 'metal', brass, v(0, 0, 0), v(0, 0, h * 0.62), w * 0.28, 14);
    k.tube('cap', 'metal', shade(brass, 1.1), v(0, 0, h * 0.62), v(0, 0, h), w * 0.42, 14);
    k.box(
      'vent',
      'matte',
      '#26272a',
      -w * 0.22,
      -w * 0.43,
      h * 0.78,
      w * 0.22,
      -w * 0.38,
      h * 0.88,
    );
    return;
  }
  if (kind === 'bypass') {
    // the main line, a loop above it, and three valves: in, out and bypass
    const z1 = h * 0.28;
    const z2 = h * 0.72;
    k.tube('main', 'metal', brass, v(-w / 2, 0, z1), v(w / 2, 0, z1), 11, 12);
    k.tube('loop', 'metal', brass, v(-w * 0.22, 0, z2), v(w * 0.22, 0, z2), 11, 12);
    k.tube('riser', 'metal', brass, v(-w * 0.22, 0, z1), v(-w * 0.22, 0, z2), 11, 12);
    k.tube('riser', 'metal', brass, v(w * 0.22, 0, z1), v(w * 0.22, 0, z2), 11, 12);
    for (const [x, z] of [
      [-w * 0.36, z1],
      [w * 0.36, z1],
      [0, z2],
    ] as const) {
      k.disc('valve', 'metal', brass, x, 0, 18, z - 16, z + 16, 12);
      k.box('lever', 'gloss', '#c0392b', x - 24, -4, z + 16, x + 24, 4, z + 20);
    }
    return;
  }
  if (kind === 'rpz') {
    const cz = h * 0.35;
    k.tube('body', 'metal', '#a05a28', v(-w * 0.42, 0, cz), v(w * 0.42, 0, cz), h * 0.2, 16);
    for (const x of [-w * 0.16, w * 0.16])
      k.disc('bonnet', 'metal', '#a05a28', x, 0, h * 0.17, cz, cz + h * 0.38, 14);
    k.disc('relief', 'metal', '#8e5a2a', 0, 0, h * 0.13, cz - h * 0.3, cz, 12);
    for (const s of [-1, 1]) {
      k.tube('ball', 'metal', brass, v(s * w * 0.42, 0, cz), v(s * w * 0.5, 0, cz), h * 0.14, 12);
      k.box(
        'lever',
        'gloss',
        '#2f6fd6',
        s * w * 0.46 - 22,
        -4,
        cz + h * 0.16,
        s * w * 0.46 + 22,
        4,
        cz + h * 0.19,
      );
    }
    return;
  }
  // air admittance valve: a body on the vent, with a cap with slots
  k.tube('body', 'gloss', c.main, v(0, 0, 0), v(0, 0, h * 0.62), w * 0.28, 16);
  k.tube('cap', 'gloss', shade(c.main, 1.05), v(0, 0, h * 0.62), v(0, 0, h), w * 0.42, 18);
  for (let i = 0; i < 8; i++) {
    const t = (i / 8) * Math.PI * 2;
    k.box(
      'slot',
      'matte',
      '#26272a',
      Math.cos(t) * w * 0.4 - 1.5,
      Math.sin(t) * w * 0.4 - 1.5,
      h * 0.7,
      Math.cos(t) * w * 0.4 + 1.5,
      Math.sin(t) * w * 0.4 + 1.5,
      h * 0.88,
    );
  }
};

/**
 * Drain parts: `ptrap` (a P-trap: down, a U bend and out to the wall, with slip nuts), `flange` (a closet flange: a ring with the bolt
 * slots and a neck), `wax` (a wax ring with the horn), `cleanout` (a cleanout body with a square-headed plug).
 */
export const drainPart: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'ptrap';
  const col = c.main;
  const nut = (x: number, y: number, z: number, dir: V, r: number): void => {
    k.tube(
      'nut',
      'gloss',
      shade(col, 0.9),
      v(x, y, z),
      v(x + dir.x * 12, y + dir.y * 12, z + dir.z * 12),
      r * 1.35,
      10,
    );
  };
  if (kind === 'ptrap') {
    const r = w * 0.17;
    const a1 = -w * 0.26;
    const a2 = w * 0.18;
    const zb = h * 0.22;
    // the inlet comes down from the top, the U turns at the bottom and rises to the outlet arm that goes out to the wall
    k.tube('inlet', 'gloss', col, v(a1, 0, h), v(a1, 0, zb), r, 16);
    k.disc('bend', 'gloss', col, (a1 + a2) / 2, 0, (a2 - a1) / 2 + r, 0, 2 * r, 20);
    k.tube('up', 'gloss', col, v(a2, 0, zb), v(a2, 0, h * 0.58), r, 16);
    k.tube('arm', 'gloss', col, v(a2, 0, h * 0.58), v(w / 2, 0, h * 0.58), r, 16);
    nut(a1, 0, h - 14, v(0, 0, -1), r);
    nut(a2, 0, h * 0.58 + 0.01, v(1, 0, 0), r);
    k.tube(
      'cleanout',
      'gloss',
      shade(col, 1.1),
      v((a1 + a2) / 2, 0, 0),
      v((a1 + a2) / 2, 0, -0.01),
      r,
      4,
    );
    return;
  }
  if (kind === 'flange') {
    k.disc('ring', 'gloss', col, 0, 0, w / 2, 0, 5, 24);
    k.disc('neck', 'gloss', col, 0, 0, w * 0.3, 5, h, 20);
    k.disc('bore', 'matte', '#26272a', 0, 0, w * 0.24, h - 0.1, h + 0.3, 18);
    for (const s of [-1, 1]) {
      k.box('slot', 'matte', '#26272a', s * w * 0.4 - 4, -2.5, 4.8, s * w * 0.4 + 4, 2.5, 5.4);
      k.tube('bolt', 'metal', '#d8dadc', v(s * w * 0.4, 0, 5), v(s * w * 0.4, 0, 5 + 28), 3.2, 8);
      k.disc('nut', 'metal', '#b9bcc0', s * w * 0.4, 0, 6.4, 10, 15, 6);
    }
    return;
  }
  if (kind === 'wax') {
    k.disc('wax', 'matte', '#d8c89a', 0, 0, w / 2, 0, h * 0.6, 22);
    k.disc('hole', 'matte', '#26272a', 0, 0, w * 0.34, 0, h * 0.6 + 0.2, 20);
    k.disc('horn', 'matte', '#f2f2ee', 0, 0, w * 0.4, h * 0.6, h * 0.65, 20);
    k.disc('horn-hole', 'matte', '#26272a', 0, 0, w * 0.31, h * 0.6, h * 0.65 + 0.2, 18);
    for (const s of [-1, 1])
      k.tube('bolt', 'metal', '#d8dadc', v(s * w * 0.55, 0, 0), v(s * w * 0.55, 0, h), 3, 8);
    return;
  }
  // cleanout: a body with a threaded boss and a square-headed plug
  k.tube('body', 'gloss', col, v(0, 0, 0), v(0, 0, h * 0.55), w * 0.32, 18);
  k.tube('boss', 'gloss', shade(col, 1.05), v(0, 0, h * 0.55), v(0, 0, h * 0.72), w * 0.4, 18);
  k.tube('plug', 'gloss', shade(col, 0.9), v(0, 0, h * 0.72), v(0, 0, h * 0.86), w * 0.3, 14);
  k.box('key', 'gloss', shade(col, 0.85), -w * 0.1, -w * 0.1, h * 0.86, w * 0.1, w * 0.1, h);
  void d;
};

/** Supply and hanging parts: `braided` (a braided supply line with a nut at each end), `strap` (a pipe strap), `clip` (a J-hook), `riser` (a riser clamp). */
export const pipeSupport: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'braided';
  if (kind === 'braided') {
    k.tube('hose', 'fabric', '#c8ccd0', v(0, 0, 14), v(0, 0, h - 14), w * 0.34, 10);
    for (const z of [0, h - 14]) {
      k.tube('nut', 'metal', BRASS, v(0, 0, z), v(0, 0, z + 14), w * 0.5, 6);
      k.tube(
        'ferrule',
        'metal',
        STEEL,
        v(0, 0, z === 0 ? 14 : h - 18),
        v(0, 0, z === 0 ? 20 : h - 14),
        w * 0.4,
        10,
      );
    }
    return;
  }
  if (kind === 'strap') {
    k.tube('band', 'metal', STEEL, v(0, -d / 2, h / 2), v(0, d / 2, h / 2), h * 0.4, 16);
    k.tube(
      'hole',
      'matte',
      '#26272a',
      v(0, -d / 2 - 0.1, h / 2),
      v(0, d / 2 + 0.1, h / 2),
      h * 0.34,
      16,
    );
    for (const s of [-1, 1]) {
      k.box(
        'ear',
        'metal',
        STEEL,
        s * (w / 2) - (s < 0 ? 0 : 10),
        -d / 2,
        h * 0.52,
        s * (w / 2) + (s < 0 ? 10 : 0),
        d / 2,
        h * 0.58,
      );
      k.tube(
        'screw',
        'metal',
        '#8e9196',
        v(s * w * 0.42, 0, h * 0.52),
        v(s * w * 0.42, 0, h * 0.58 + 3),
        2.4,
        6,
      );
    }
    return;
  }
  if (kind === 'clip') {
    k.box('back', 'rubber', '#26272a', -w / 2, -d / 2, 0, w / 2, -d / 2 + 3, h);
    k.box('hook-l', 'rubber', '#26272a', -w / 2, -d / 2, 0, -w / 2 + 3, d / 2, h * 0.5);
    k.box('hook-r', 'rubber', '#26272a', w / 2 - 3, -d / 2, 0, w / 2, d / 2, h * 0.5);
    k.box('bottom', 'rubber', '#26272a', -w / 2, -d / 2, 0, w / 2, d / 2, 3);
    return;
  }
  // riser clamp: two bars round a pipe, bolted at both ends
  k.box('bar', 'metal', STEEL, -w / 2, -d / 2, h * 0.35, w / 2, d / 2, h * 0.43);
  k.box('bar', 'metal', STEEL, -w / 2, -d / 2, h * 0.57, w / 2, d / 2, h * 0.65);
  for (const s of [-1, 1])
    k.tube(
      'bolt',
      'metal',
      '#8e9196',
      v(s * (w / 2 - 6), 0, h * 0.3),
      v(s * (w / 2 - 6), 0, h * 0.7),
      3,
      8,
    );
  k.tube('pipe', 'gloss', '#d8d8d4', v(0, 0, 0), v(0, 0, h), Math.min(w, d) * 0.25, 14);
};
