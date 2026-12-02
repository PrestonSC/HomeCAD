import type { Model } from './appliances';
import { shade } from './kit';

/** A UniFi Dream Machine: a white cylinder with a dark top cap, a ring of light and the ports along the back, standing on a small foot. */
export const dreamMachine: Model = (k, { w, d, h }) => {
  const white = '#f1f2f3';
  const r = Math.min(w, d) / 2;
  k.disc('foot', 'matte', '#2b2d30', 0, 0, r * 0.7, 0, 8, 24);
  k.oval('body', 'gloss', white, 0, 0, r, r, 8, h - 14, 32);
  k.oval('cap', 'gloss', '#202225', 0, 0, r * 0.97, r * 0.97, h - 14, h, 32);
  k.disc('led', 'gloss', '#2a7fff', 0, 0, r * 0.55, h, h + 1, 28);
  k.disc('led-inner', 'gloss', '#202225', 0, 0, r * 0.45, h, h + 1.2, 28);
  // the ports on the back, a row of small sockets
  for (let i = 0; i < 5; i++)
    k.box(
      'port',
      'matte',
      '#101113',
      -r * 0.5 + i * r * 0.25,
      -r - 1,
      h * 0.2,
      -r * 0.5 + i * r * 0.25 + 14,
      -r + 4,
      h * 0.2 + 12,
    );
};

/** A folding attic ladder: the hatch panel in its frame, a hinge side, and the folded ladder legs and rungs seen from below. */
export const atticLadder: Model = (k, { w, d, h }, c) => {
  const wood = c.main;
  const x0 = -w / 2;
  const x1 = w / 2;
  const y0 = -d / 2;
  const y1 = d / 2;
  const f = 38;
  // the frame round the opening, and the hatch door in it
  k.box('frame', 'wood', wood, x0, y0, 0, x1, y0 + f, h);
  k.box('frame', 'wood', wood, x0, y1 - f, 0, x1, y1, h);
  k.box('frame', 'wood', wood, x0, y0, 0, x0 + f, y1, h);
  k.box('frame', 'wood', wood, x1 - f, y0, 0, x1, y1, h);
  k.box(
    'hatch',
    'satin',
    shade('#e8e6e0', 0.98),
    x0 + f + 4,
    y0 + f + 4,
    0,
    x1 - f - 4,
    y1 - f - 4,
    14,
  );
  k.box('pull', 'metal', '#b9bcc0', -40, y1 - f - 34, -10, 40, y1 - f - 20, 0);
  // the springs and the folded legs, stacked in the box above
  for (const sx of [-1, 1]) {
    k.box(
      'leg',
      'wood',
      shade(wood, 0.9),
      sx * (w / 2 - f - 30) - 18,
      y0 + f + 20,
      h - 40,
      sx * (w / 2 - f - 30) + 18,
      y1 - f - 20,
      h,
    );
    k.tube(
      'spring',
      'metal',
      '#8e9196',
      { x: sx * (w / 2 - f - 70), y: y0 + f + 30, z: h - 20 },
      { x: sx * (w / 2 - f - 70), y: y0 + f + 140, z: h - 20 },
      6,
      8,
    );
  }
  for (let i = 0; i < 5; i++)
    k.box(
      'rung',
      'wood',
      shade(wood, 1.05),
      -(w / 2 - f - 48),
      y0 + f + 40 + i * ((d - 2 * f - 100) / 5),
      h - 30,
      w / 2 - f - 48,
      y0 + f + 40 + i * ((d - 2 * f - 100) / 5) + 24,
      h - 14,
    );
};

/** A server or network rack frame: four posts with rack holes, a base, a top and the front rails, open or with side panels. */
export const rackFrame: Model = (k, { w, d, h }, c, a) => {
  const x0 = -w / 2;
  const x1 = w / 2;
  const y0 = -d / 2;
  const y1 = d / 2;
  const steel = '#2b2d30';
  const wall = (a['kind'] ?? 'open') === 'wall';
  const post = 24;
  const base = wall ? 20 : 55;
  k.box('base', 'metal', steel, x0, y0, 0, x1, y1, base);
  k.box('top', 'metal', steel, x0, y0, h - 20, x1, y1, h);
  for (const [px, py] of [
    [x0, y0],
    [x1 - post, y0],
    [x0, y1 - post],
    [x1 - post, y1 - post],
  ] as const)
    k.box('post', 'metal', steel, px, py, base, px + post, py + post, h - 20);
  // the front rails with the numbered rack holes, in rack units
  const units = Math.max(1, Math.floor((h - base - 40) / 44.45));
  for (const px of [x0 + 12, x1 - 36])
    for (let u = 0; u < units; u++)
      for (const hz of [6, 22, 38])
        k.box(
          'hole',
          'matte',
          '#0d0e10',
          px,
          y1 - post - 1,
          base + 10 + u * 44.45 + hz - 4,
          px + 12,
          y1 - post + 0.5,
          base + 10 + u * 44.45 + hz + 4,
        );
  if (!wall && (a['sides'] ?? '0') === '1') {
    k.box('side', 'satin', '#1c1d20', x0 - 2, y0 + 20, base, x0, y1 - 20, h - 20);
    k.box('side', 'satin', '#1c1d20', x1, y0 + 20, base, x1 + 2, y1 - 20, h - 20);
  }
  void c;
};

/** A termite shield: a flat galvanized strip with its edge bent down, shown at its length. */
export const termiteShield: Model = (k, { w, d }) => {
  k.box('strip', 'metal', '#b0b4b8', -w / 2, -d / 2, 0, w / 2, d / 2 - 28, 1.6);
  k.box('drip', 'metal', '#a6aaae', -w / 2, d / 2 - 28, -30, w / 2, d / 2 - 26, 1.6);
};

/** An insulation support wire: a springy wire bowed between two hooked ends. */
export const supportWire: Model = (k, { w }) => {
  const z = 2;
  k.tube('wire', 'metal', '#b9bcc0', { x: -w / 2, y: 0, z }, { x: w / 2, y: 0, z }, 1.6, 6);
  for (const s of [-1, 1]) {
    k.tube(
      'hook',
      'metal',
      '#b9bcc0',
      { x: (s * w) / 2, y: 0, z },
      { x: s * (w / 2 - 14), y: 0, z: z + 12 },
      1.6,
      6,
    );
  }
};
