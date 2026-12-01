import type { Model } from './appliances';
import { shade } from './kit';

/** One rack unit, 1.75 in. */
export const RACK_U = 44.45;
/** The face of rackmount gear is 19 in wide; the chassis behind it is a little narrower. */
export const RACK_FACE = 482.6;
const BODY_W = 442;
const PORT = '#1d1e21';
const GOLD = '#c9a24a';

/**
 * A rackmount unit: a front panel with ears and screw slots, a chassis behind it, and what is on the front depends on `kind`:
 * `switch48` (two rows of 24 RJ45 ports and four SFP+ cages), `switch24`, `gateway` (a router such as the Dream Machine Pro: ports, SFP+, a
 * display), `patch24` and `patch48` (a patch panel), `pdu` (outlets), `ups` (a display and outlets), `server` (drive bays), `shelf` (a vented
 * shelf with a tray), `cable` (a horizontal cable manager), `blank`. Its own frame: x across, the back at -d/2 and the front at +d/2, z up from
 * the bottom of the unit. `u` is its height in rack units.
 */
export const rackUnit: Model = (k, { d, h }, c, a) => {
  const kind = a['kind'] ?? 'blank';
  const front = d / 2;
  const face = c.main;
  const dark = shade(face, 0.82);
  const x0 = -RACK_FACE / 2;
  const x1 = RACK_FACE / 2;
  // the panel and the chassis behind it
  const shelf = kind === 'shelf';
  if (!shelf) {
    k.box('face', 'satin', face, x0, front - 2.4, 0.4, x1, front, h - 0.4);
    k.box('chassis', 'metal', dark, -BODY_W / 2, -d / 2, 1, BODY_W / 2, front - 2.4, h - 1);
  }
  // the mounting slots in the ears, two to a unit
  for (const sx of [-1, 1])
    for (const dz of [0.17, 0.83])
      k.box(
        'ear-slot',
        'matte',
        PORT,
        sx * 233 - 3.5,
        front - 0.1,
        h * dz - 3,
        sx * 233 + 3.5,
        front + 0.5,
        h * dz + 3,
      );
  const row = (
    n: number,
    xStart: number,
    pitch: number,
    z: number,
    w: number,
    hh: number,
    role: string,
    colour = PORT,
  ): void => {
    for (let i = 0; i < n; i++)
      k.box(
        role,
        'matte',
        colour,
        xStart + i * pitch - w / 2,
        front - 0.1,
        z - hh / 2,
        xStart + i * pitch + w / 2,
        front + 0.6,
        z + hh / 2,
      );
  };
  switch (kind) {
    case 'switch48':
    case 'switch24': {
      const n = kind === 'switch48' ? 24 : 12;
      const rows = [h * 0.7, h * 0.3];
      const x = kind === 'switch48' ? -178 : -150;
      for (const z of rows) {
        row(n, x, 14.4, z, 11.6, 8.4, 'rj45');
        // the gold contacts inside each port
        row(n, x, 14.4, z, 7.6, 1, 'rj45-contacts', GOLD);
      }
      // four SFP+ cages and the status LEDs
      row(4, 183, 14.6, h * 0.3, 13, 8, 'sfp', '#3a3d42');
      row(4, 183, 14.6, h * 0.7, 13, 8, 'sfp', '#3a3d42');
      row(1, -207, 0, h * 0.5, 5, 5, 'led', '#2f9e44');
      break;
    }
    case 'gateway': {
      // 8 gigabit ports in two rows, 2 SFP+, a small display, and a brand mark
      for (const z of [h * 0.7, h * 0.3]) row(4, -150, 14.6, z, 11.6, 8.4, 'rj45');
      row(2, -75, 14.6, h * 0.5, 13, 8, 'sfp', '#3a3d42');
      k.box('display', 'gloss', '#0f1a2a', 100, front - 0.1, h * 0.2, 175, front + 0.6, h * 0.8);
      k.box(
        'display-glow',
        'gloss',
        '#3b82f6',
        106,
        front + 0.5,
        h * 0.45,
        169,
        front + 0.9,
        h * 0.58,
      );
      k.disc('mark', 'metal', '#c8ccd0', -205, 0, 0, 0, 0, 3);
      break;
    }
    case 'patch24':
    case 'patch48': {
      const n = kind === 'patch24' ? 24 : 24;
      const rows = kind === 'patch24' ? [h * 0.5] : [h * 0.7, h * 0.3];
      for (const z of rows) {
        row(n, -165, 14.4, z, 13.4, 14, 'jack');
        row(n, -165, 14.4, z, 11, 8, 'jack-port');
      }
      break;
    }
    case 'pdu': {
      row(8, -150, 36, h * 0.5, 18, 20, 'outlet');
      row(8, -150, 36, h * 0.5, 4, 8, 'outlet-slot', '#6b6e72');
      k.box('switch', 'gloss', '#a82b2b', 190, front - 0.1, h * 0.3, 205, front + 1.2, h * 0.7);
      break;
    }
    case 'ups': {
      k.box('display', 'gloss', '#0f1a2a', -200, front - 0.1, h * 0.35, -120, front + 0.6, h * 0.8);
      k.box(
        'display-glow',
        'gloss',
        '#2f9e44',
        -194,
        front + 0.5,
        h * 0.5,
        -126,
        front + 0.9,
        h * 0.65,
      );
      row(3, 40, 40, h * 0.5, 16, 30, 'button', '#3a3d42');
      break;
    }
    case 'server': {
      // drive bays across the face
      const n = h > RACK_U * 1.5 ? 12 : 8;
      for (let i = 0; i < n; i++) {
        const cols = n / 2;
        const bx = -170 + (i % cols) * 70;
        const bz = h * (i < cols ? 0.72 : 0.28);
        k.box(
          'bay',
          'satin',
          shade(face, 0.7),
          bx - 30,
          front - 0.1,
          bz - 9,
          bx + 30,
          front + 0.6,
          bz + 9,
        );
        k.box(
          'bay-led',
          'gloss',
          '#3fbf5a',
          bx + 24,
          front + 0.5,
          bz - 1,
          bx + 27,
          front + 0.9,
          bz + 1,
        );
      }
      break;
    }
    case 'cable': {
      // a row of fingers the cables run between
      for (let i = 0; i < 12; i++)
        k.box(
          'finger',
          'satin',
          shade(face, 0.7),
          -200 + i * 36,
          front - 0.1,
          3,
          -200 + i * 36 + 12,
          front + 22,
          h - 3,
        );
      break;
    }
    case 'shelf': {
      // a vented tray: a plate that runs out in front of the rack rails and back to the rear rails
      k.box('tray', 'satin', face, -BODY_W / 2, -d / 2, 1, BODY_W / 2, front, 3);
      for (let i = 0; i < 9; i++)
        k.box(
          'vent',
          'matte',
          PORT,
          -180 + i * 45,
          -d / 2 + 40,
          3,
          -180 + i * 45 + 22,
          front - 40,
          3.4,
        );
      k.box('lip', 'satin', face, -BODY_W / 2, front - 3, 1, BODY_W / 2, front, 12);
      k.box('ear-plate', 'satin', face, x0, front - 2.4, 0.4, x1, front, h - 0.4);
      break;
    }
    default:
      break;
  }
};

/**
 * A wireless access point, the round ceiling kind: a smooth disc with a ring of light, hung from its mounting plate on the ceiling. Its
 * frame: z up from the lowest point, the top (against the ceiling) at `h`.
 */
export const accessPoint: Model = (k, { w, h }, c) => {
  const body = c.main;
  k.disc('plate', 'satin', shade(body, 0.85), 0, 0, w * 0.34, h - 3, h, 24);
  k.disc('body', 'gloss', body, 0, 0, w / 2, h * 0.25, h - 3, 32);
  k.disc('ring', 'gloss', '#4aa3ff', 0, 0, w * 0.4, 0, h * 0.25, 32);
  k.disc('face', 'gloss', shade(body, 1.05), 0, 0, w * 0.34, 0, h * 0.25 + 0.4, 28);
  k.disc('logo', 'metal', '#c8ccd0', 0, 0, w * 0.07, 0, h * 0.25 + 0.9, 12);
};
