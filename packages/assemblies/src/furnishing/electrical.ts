import type { Model } from './appliances';
import { shade } from './kit';

const T = 2.2; // wall of the plastic, mm
/** Device mounting holes are 3.281 in apart (up and down); gangs are 1.83 in apart across. */
const SCREW_SPACING = 83.3;
const GANG_PITCH = 46.5;
const NAIL = '#b9bcc0';

/**
 * A device box (1 to 4 gang) as a molded plastic shell: a back, four walls, open to the front, with a screw post at the top and bottom of
 * every gang for the device, round cable-entry knockouts in the back and the top and bottom walls, and either a nail through the side
 * (new work: `stud=left|right` says which side the stud is on) or two swing-out wings at the front (old work: `type=old`).
 * Its own frame: x across, the back at -d/2 and the open front at +d/2, z up from the bottom of the box.
 */
export const outletBox: Model = (k, { w, d, h }, c, a) => {
  const x0 = -w / 2;
  const x1 = w / 2;
  const front = d / 2;
  const back = -d / 2;
  const gangs = Math.max(1, Math.min(4, Number(a['gangs'] ?? 1)));
  const old = a['type'] === 'old';
  // a low-voltage bracket has no back: it is a ring the wall's sheet and the cable come through (orange, so it is never taken for a power box)
  const lv = a['type'] === 'lv';
  const stud = a['stud'] === 'left' || a['stud'] === 'right' ? a['stud'] : null;
  const dark = shade(c.main, 0.78);
  // the shell
  if (!lv) k.box('back', 'satin', c.main, x0, back, 0, x1, back + T, h);
  k.box('wall-left', 'satin', c.main, x0, back, 0, x0 + T, front, h);
  k.box('wall-right', 'satin', c.main, x1 - T, back, 0, x1, front, h);
  k.box('wall-bottom', 'satin', c.main, x0, back, 0, x1, front, T);
  k.box('wall-top', 'satin', c.main, x0, back, h - T, x1, front, h);
  // a stiffening rib along the inside of the back, behind the devices
  if (!lv)
    k.box('rib', 'satin', c.main, x0 + T, back + T, h / 2 - 1.5, x1 - T, back + T + 3, h / 2 + 1.5);
  // the device posts and the cable entries, one set to a gang
  for (let g = 0; g < gangs; g++) {
    const cx = (g - (gangs - 1) / 2) * GANG_PITCH;
    for (const s of [-1, 1]) {
      const cz = h / 2 + (s * SCREW_SPACING) / 2;
      // a post with a short tapped hole, standing off the top or bottom wall near the front
      k.discY('post', 'satin', shade(c.main, 0.92), cx, cz, 4.6, front - 26, front - 3, 14);
      k.discY('post-hole', 'matte', '#2f3033', cx, cz, 1.8, front - 22, front - 2.8, 8);
    }
    // cable entries in the top and bottom walls: a round flap, a shade darker
    for (const [zEdge, label] of [
      [h - T, 'top'],
      [0, 'bottom'],
    ] as const) {
      k.disc(
        `entry-${label}`,
        'matte',
        dark,
        cx,
        back + d * 0.3,
        7.5,
        zEdge - 0.3,
        zEdge + T + 0.3,
        16,
      );
    }
    // and one in the back
    if (!lv) k.discY('entry-back', 'matte', dark, cx, h / 2, 8, back - 0.3, back + T + 0.3, 16);
  }
  if (old) {
    // two wings that swing out behind the wall: a plate at the top and the bottom of the front, with a screw
    for (const s of [-1, 1]) {
      const z = s < 0 ? -9 : h + 1;
      k.box('wing', 'satin', c.main, x0 + 6, front - 20, z, x1 - 6, front - 4, z + 8);
      k.discY(
        'wing-screw',
        'metal',
        NAIL,
        0,
        s < 0 ? h * 0.06 : h * 0.94,
        3,
        front - 4,
        front + 5,
        10,
      );
    }
    // the flange that bears on the face of the drywall, round the opening
    for (const [ax, ay, bx, by] of [
      [x0 - 9, front - 2, x1 + 9, front],
      [x0 - 9, front - 2, x0, front],
      [x1, front - 2, x1 + 9, front],
    ] as const)
      k.box('flange', 'satin', c.main, ax, ay, -9, bx, by, h + 9);
    return;
  }
  // new work: a nail through the side bracket into the stud
  if (stud) {
    const sx = stud === 'right' ? 1 : -1;
    const xEdge = sx * (w / 2);
    k.box(
      'bracket',
      'satin',
      c.main,
      sx > 0 ? xEdge : xEdge - 10,
      front - 38,
      h * 0.6,
      sx > 0 ? xEdge + 10 : xEdge,
      front - 12.7,
      h * 0.6 + 16,
    );
    k.bar(
      'nail',
      'metal',
      NAIL,
      { x: xEdge - sx * 4, y: front - 25, z: h * 0.6 + 8 },
      { x: xEdge + sx * 36, y: front - 25, z: h * 0.6 + 8 },
      3.4,
      3.4,
      { x: 0, y: 1, z: 0 },
    );
  }
};

/**
 * A weatherproof in-use cover on a box: a gasket and a flat base against the wall, and a clear hinged bubble over the plug, with a hinge at
 * the top and a latch at the bottom. Its frame is the box's (back at -d/2, front at +d/2), the cover standing out from the box's front.
 */
export const inUseCover: Model = (k, { w, d, h }, c) => {
  const front = d / 2;
  const hw = w / 2 + 6;
  const hh = h / 2 + 6;
  const z0 = h / 2;
  k.box('gasket', 'rubber', '#26272a', -hw, front, z0 - hh, hw, front + 2, z0 + hh);
  k.box(
    'base',
    'gloss',
    shade(c.main, 0.9),
    -hw + 3,
    front + 2,
    z0 - hh + 3,
    hw - 3,
    front + 8,
    z0 + hh - 3,
  );
  // the bubble: a clear hood, deeper at the bottom where the cord leaves
  k.box(
    'bubble-back',
    'glass',
    '#d6e4ea',
    -hw + 6,
    front + 8,
    z0 - hh + 6,
    hw - 6,
    front + 10,
    z0 + hh - 6,
  );
  k.box(
    'bubble-top',
    'glass',
    '#d6e4ea',
    -hw + 6,
    front + 8,
    z0 + hh - 10,
    hw - 6,
    front + 58,
    z0 + hh - 6,
  );
  k.box(
    'bubble-front',
    'glass',
    '#d6e4ea',
    -hw + 6,
    front + 56,
    z0 - hh + 6,
    hw - 6,
    front + 58,
    z0 + hh - 6,
  );
  k.box(
    'bubble-left',
    'glass',
    '#d6e4ea',
    -hw + 6,
    front + 8,
    z0 - hh + 6,
    -hw + 8,
    front + 58,
    z0 + hh - 6,
  );
  k.box(
    'bubble-right',
    'glass',
    '#d6e4ea',
    hw - 8,
    front + 8,
    z0 - hh + 6,
    hw - 6,
    front + 58,
    z0 + hh - 6,
  );
  k.box('hinge', 'metal', '#8e9196', -12, front + 6, z0 + hh - 4, 12, front + 12, z0 + hh + 2);
  k.box('latch', 'gloss', '#4a4d52', -10, front + 54, z0 - hh + 2, 10, front + 62, z0 - hh + 8);
  // the plug-in tab the cord passes under
  k.box(
    'cord-slot',
    'rubber',
    '#26272a',
    -14,
    front + 30,
    z0 - hh + 6,
    14,
    front + 58,
    z0 - hh + 12,
  );
};
