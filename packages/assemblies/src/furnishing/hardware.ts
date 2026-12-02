import type { Model } from './appliances';
import { shade, type Kit } from './kit';

/** Sheet steel for connectors: 18 to 12 gauge, about this thick (mm). */
const T = 1.9;
const HOLE = '#26272a';
const v3 = (x: number, y: number, z: number) => ({ x, y, z });

/** A nail hole in a flat face looking along y: a small dark square a little proud of the plate. */
const holeY = (k: Kit, x: number, z: number, y0: number, y1: number, s = 4): void => {
  k.box('hole', 'matte', HOLE, x - s / 2, y0 - 0.2, z - s / 2, x + s / 2, y1 + 0.2, z + s / 2);
};
/** A nail hole in a face looking along x. */
const holeX = (k: Kit, y: number, z: number, x0: number, x1: number, s = 4): void => {
  k.box('hole', 'matte', HOLE, x0 - 0.2, y - s / 2, z - s / 2, x1 + 0.2, y + s / 2, z + s / 2);
};
/** A hole in a flat plate looking along z. */
const holeZ = (k: Kit, x: number, y: number, z0: number, z1: number, s = 4): void => {
  k.box('hole', 'matte', HOLE, x - s / 2, y - s / 2, z0 - 0.2, x + s / 2, y + s / 2, z1 + 0.2);
};

/**
 * Framing connectors, in the frame of the catalog item (x across, y deep, z up from the bottom, centred in x and y):
 * - `hanger` (`style` face, top, double): a joist hanger: a seat, two side walls round the joist, and either face flanges nailed to the
 *   header's face or top flanges lapped over its top, with nail holes in the flanges and the walls;
 * - `postbase` (`style` adjustable, fixed): a standoff post base: a base plate with an anchor bolt, a standoff, and a saddle of two straps;
 * - `postcap`: a cap that holds a beam on a post: two straps down the post and a saddle up round the beam;
 * - `tie` (`style` hurricane, l, flat): a rafter or truss tie: a strap with nail holes, bent over for the L and hurricane kinds;
 * - `strap` : a twist strap, flat, with a quarter turn at its middle;
 * - `holdown`: a hold-down: a tall steel column with a seat and the anchor rod and nut through it;
 * - `angle`: an angle bracket (stringer connector, 2x2 angle): two legs with holes.
 */
export const connector: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'hanger';
  const steel = c.main;
  const t = T;
  if (kind === 'hanger') {
    const style = a['style'] ?? 'face';
    const heavy = (a['heavy'] ?? '0') === '1';
    const tt = heavy ? 2.7 : t;
    // the walls come up two thirds of the joist (a face-mount), or all the way (top flange)
    const hw = style === 'top' ? h : h * 0.72;
    const fl = 28; // flange width
    k.box('seat', 'metal', steel, -w / 2, -d / 2, 0, w / 2, d / 2, tt);
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -w / 2 : w / 2 - tt;
      k.box('wall', 'metal', steel, x0, -d / 2, 0, x0 + tt, d / 2, hw);
      // the joist nails: two columns of two holes through each wall
      for (const z of [hw * 0.35, hw * 0.7])
        for (const y of [-d * 0.18, d * 0.18]) holeX(k, y, z, x0, x0 + tt);
      if (style === 'top') {
        // top flanges lap over the top of the header
        const x1 = s < 0 ? -w / 2 - fl : w / 2;
        k.box('flange', 'metal', steel, x1, -d / 2, h - tt, x1 + fl, -d / 2 + 34, h);
        holeZ(k, s < 0 ? -w / 2 - fl / 2 : w / 2 + fl / 2, -d / 2 + 17, h - tt, h);
        // the face flange below, to the header's face
        k.box('face', 'metal', steel, x1, -d / 2, h * 0.45, x1 + fl, -d / 2 + tt, h);
        for (const z of [h * 0.6, h * 0.8])
          holeY(k, s < 0 ? -w / 2 - fl / 2 : w / 2 + fl / 2, z, -d / 2, -d / 2 + tt);
        holeZ(k, (s < 0 ? -w / 2 - fl / 2 : w / 2 + fl / 2) + 0, -d / 2 + 25, h - tt, h);
      } else {
        // face flanges nailed to the header's face
        const x1 = s < 0 ? -w / 2 - fl : w / 2;
        k.box('face', 'metal', steel, x1, -d / 2, 0, x1 + fl, -d / 2 + tt, hw);
        // the header nails: two columns across the flange, four rows up it
        for (const z of [hw * 0.2, hw * 0.4, hw * 0.6, hw * 0.8])
          for (const dx of [-fl * 0.22, fl * 0.22])
            holeY(k, (s < 0 ? -w / 2 - fl / 2 : w / 2 + fl / 2) + dx, z, -d / 2, -d / 2 + tt);
      }
    }
    // a dimple at the seat for the joist's end, and the stamped maker's tab
    k.box('tab', 'metal', shade(steel, 0.85), -w * 0.2, d / 2 - 12, tt, w * 0.2, d / 2, tt + 0.8);
    return;
  }
  if (kind === 'postbase') {
    // a standoff post base (Simpson ABU/CB type): the saddle's plate stands one inch off the concrete on four formed corner legs, with an
    // oval slot at its middle for the anchor bolt (so the base can be shifted), a nut and washer on the bolt, and two straps up the sides of
    // the post with four nail holes in each
    const fixed = (a['style'] ?? 'adjustable') === 'fixed';
    const plateT = fixed ? 4.8 : 3.4;
    const step = 25.4;
    const sw = w;
    const sd = d;
    const leg = 12;
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      k.box(
        'standoff',
        'metal',
        shade(steel, 0.9),
        sx < 0 ? -sw / 2 : sw / 2 - leg,
        sy < 0 ? -sd / 2 : sd / 2 - leg,
        0,
        sx < 0 ? -sw / 2 + leg : sw / 2,
        sy < 0 ? -sd / 2 + leg : sd / 2,
        step,
      );
    k.box('plate', 'metal', steel, -sw / 2, -sd / 2, step, sw / 2, sd / 2, step + plateT);
    // the oval anchor slot, longer across the plate than along it
    k.oval('slot', 'matte', HOLE, 0, 0, 17, 8.5, step + plateT - 0.1, step + plateT + 0.35, 20);
    // the anchor bolt rising through it, a washer and a nut
    k.tube(
      'bolt',
      'metal',
      '#8e9196',
      v3(0, 0, step + plateT),
      v3(0, 0, step + plateT + 20),
      6,
      10,
    );
    k.disc('washer', 'metal', '#c8ccd0', 0, 0, 14, step + plateT, step + plateT + 2.4, 18);
    k.disc('nut', 'metal', '#8e9196', 0, 0, 10, step + plateT + 2.4, step + plateT + 12, 6);
    // the two straps up the sides of the post, four holes each (two columns of two)
    const top = h;
    const lo = step + plateT;
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -sw / 2 : sw / 2 - t;
      k.box('strap', 'metal', steel, x0, -sd / 2, lo, x0 + t, sd / 2, top);
      for (const z of [lo + (top - lo) * 0.35, lo + (top - lo) * 0.7])
        for (const y of [-sd * 0.2, sd * 0.2]) holeX(k, y, z, x0, x0 + t, 5);
    }
    return;
  }
  if (kind === 'postcap') {
    const beam = Number(a['beam'] ?? 76.2);
    const plateZ = h * 0.45;
    // two straps down the post, a plate on its top, a saddle round the beam
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -w / 2 - t : w / 2;
      k.box('post-strap', 'metal', steel, x0, -d * 0.3, 0, x0 + t, d * 0.3, plateZ);
      for (const z of [plateZ * 0.3, plateZ * 0.65]) holeX(k, 0, z, x0, x0 + t);
    }
    k.box('plate', 'metal', steel, -w / 2 - t, -d * 0.3, plateZ, w / 2 + t, d * 0.3, plateZ + t);
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -beam / 2 - t : beam / 2;
      k.box('saddle', 'metal', steel, x0, -d * 0.3, plateZ, x0 + t, d * 0.3, h);
      for (const z of [plateZ + (h - plateZ) * 0.35, plateZ + (h - plateZ) * 0.7])
        for (const y of [-d * 0.15, d * 0.15]) holeX(k, y, z, x0, x0 + t);
    }
    return;
  }
  if (kind === 'tie') {
    const style = a['style'] ?? 'hurricane';
    if (style === 'flat') {
      k.box('strap', 'metal', steel, -w / 2, -t / 2, 0, w / 2, t / 2, h);
      for (let i = 0; i < 6; i++)
        holeY(k, ((i % 2) - 0.5) * (w * 0.4), 8 + i * ((h - 16) / 5), -t / 2, t / 2, 3.5);
      return;
    }
    if (style === 'hurricane') {
      // a Z-strap: an upper leg nailed to the rafter, a flat step over the plate's top, and a lower leg down the plate's face
      k.box('upper', 'metal', steel, -w / 2, -d / 2, h * 0.5, w / 2, -d / 2 + t, h);
      k.box('step', 'metal', steel, -w / 2, -d / 2, h * 0.5 - t, w / 2, d / 2, h * 0.5);
      k.box('lower', 'metal', steel, -w / 2, d / 2 - t, 0, w / 2, d / 2, h * 0.5);
      for (const z of [h * 0.62, h * 0.78, h * 0.92]) holeY(k, 0, z, -d / 2, -d / 2 + t, 3.5);
      for (const z of [h * 0.12, h * 0.28, h * 0.42]) holeY(k, 0, z, d / 2 - t, d / 2, 3.5);
      holeZ(k, 0, 0, h * 0.5 - t, h * 0.5, 3.5);
      return;
    }
    // an L: a leg up the rafter and a foot lying flat across the plate
    k.box('leg', 'metal', steel, -w / 2, -d / 2, 0, w / 2, -d / 2 + t, h);
    for (const z of [h * 0.2, h * 0.4, h * 0.6, h * 0.8]) holeY(k, 0, z, -d / 2, -d / 2 + t, 3.5);
    k.box('foot', 'metal', steel, -w / 2, -d / 2, 0, w / 2, d / 2, t);
    holeZ(k, 0, 0, 0, t, 4);
    return;
  }
  if (kind === 'strap') {
    // a twist strap: flat at one end, a quarter turn in the middle, on edge at the other
    const len = d;
    k.box('flat', 'metal', steel, -w / 2, -len / 2, 0, w / 2, -len * 0.12, h);
    k.bar(
      'twist',
      'metal',
      steel,
      { x: 0, y: -len * 0.12, z: h / 2 },
      { x: 0, y: len * 0.12, z: h / 2 },
      w,
      h,
      { x: 0, y: 0, z: 1 },
    );
    k.box('edge', 'metal', steel, -h / 2, len * 0.12, 0, h / 2, len / 2, w);
    for (let i = 0; i < 8; i++) {
      holeZ(k, 0, -len / 2 + 12 + i * 8, 0, h, 3);
      holeX(k, len / 2 - 12 - i * 8, w / 2, -h / 2, h / 2, 3);
    }
    return;
  }
  if (kind === 'holdown') {
    const seatZ = h * 0.33;
    k.box('back', 'metal', steel, -w / 2, -d / 2, 0, w / 2, -d / 2 + 3, h);
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -w / 2 : w / 2 - 3;
      k.box('side', 'metal', steel, x0, -d / 2, 0, x0 + 3, d / 2, h);
    }
    k.box('seat', 'metal', steel, -w / 2, -d / 2, seatZ, w / 2, d / 2, seatZ + 6);
    // the anchor rod up through the seat, a washer and nut on it
    k.disc('rod', 'metal', '#8e9196', 0, 0, 7, 0, seatZ + 26, 8);
    k.disc('washer', 'metal', '#b9bcc0', 0, 0, 16, seatZ + 6, seatZ + 8, 12);
    k.disc('nut', 'metal', '#8e9196', 0, 0, 12, seatZ + 8, seatZ + 20, 6);
    // the screw holes down the sides
    for (let i = 0; i < 6; i++)
      for (const s of [-1, 1])
        holeX(
          k,
          (i % 2 ? 1 : -1) * d * 0.15,
          20 + i * ((h - 40) / 5),
          s < 0 ? -w / 2 : w / 2 - 3,
          s < 0 ? -w / 2 + 3 : w / 2,
          5,
        );
    return;
  }
  // angle: an angle bracket with a hole in each leg
  k.box('leg-v', 'metal', steel, -w / 2, -d / 2, 0, w / 2, -d / 2 + t * 1.3, h);
  k.box('leg-h', 'metal', steel, -w / 2, -d / 2, 0, w / 2, d / 2, t * 1.3);
  for (const x of w > 60 ? [-w * 0.25, w * 0.25] : [0]) {
    holeY(k, x, h * 0.65, -d / 2, -d / 2 + t * 1.3, 4);
    holeZ(k, x, d * 0.15, 0, t * 1.3, 4);
  }
  // a stiffening rib in the corner
  k.bar(
    'rib',
    'metal',
    shade(steel, 0.9),
    { x: 0, y: -d / 2, z: h * 0.45 },
    { x: 0, y: d * 0.1, z: 0 },
    6,
    2,
    { x: 1, y: 0, z: 0 },
  );
};

/**
 * Small site hardware:
 * - `spike` (paver edge restraint spike): a long nail with a head;
 * - `roll` (sill seal, flashing tape): a roll of material on edge, with its core;
 * - `gatehinge`: a heavy strap hinge with a barrel and holes;
 * - `gatelatch`: a gravity latch: a base plate, a bar and a catch;
 * - `postbracket`: a bracket that holds a railing post: a plate with a post cup;
 * - `railconn`: a rail-to-post connector: a small plate with two ears.
 */
export const siteHardware: Model = (k, { w, d, h }, c, a) => {
  const kind = a['kind'] ?? 'spike';
  const steel = c.main;
  if (kind === 'spike') {
    k.disc('shaft', 'metal', '#6c7076', 0, 0, 2.6, 0, h - 2, 8);
    k.disc('head', 'metal', '#8e9196', 0, 0, w / 2, h - 2.5, h, 10);
    return;
  }
  if (kind === 'roll') {
    // a roll lying on its side: axis along y
    k.discY('roll', 'matte', steel, 0, h / 2, Math.min(w, h) / 2, -d / 2, d / 2, 24);
    k.discY(
      'core',
      'matte',
      '#c9b48a',
      0,
      h / 2,
      Math.min(w, h) * 0.18,
      -d / 2 - 0.5,
      d / 2 + 0.5,
      14,
    );
    return;
  }
  if (kind === 'stepflash') {
    // step flashing: two legs, one lying under the shingles and one up the wall, a hem on the exposed edge
    const th = 1.27;
    k.box('under', 'metal', steel, -w / 2, -d / 2, 0, 0, d / 2, th);
    k.box('wall', 'metal', steel, -th, -d / 2, 0, 0, d / 2, w / 2);
    k.box('hem', 'metal', shade(steel, 0.9), -w / 2, -d / 2, th, -w / 2 + 3, d / 2, th + 3);
    return;
  }
  if (kind === 'valley') {
    // W valley metal: two flat wings and a raised centre rib that turns the water down the middle
    const th = 1.27;
    k.box('wing', 'metal', steel, -w / 2, -d / 2, 0, -w * 0.06, d / 2, th);
    k.box('wing', 'metal', steel, w * 0.06, -d / 2, 0, w / 2, d / 2, th);
    k.box('rib', 'metal', shade(steel, 1.1), -w * 0.06, -d / 2, 0, w * 0.06, d / 2, 19);
    k.box('hem', 'metal', shade(steel, 0.9), -w / 2, -d / 2, th, -w / 2 + 5, d / 2, th + 4);
    k.box('hem', 'metal', shade(steel, 0.9), w / 2 - 5, -d / 2, th, w / 2, d / 2, th + 4);
    return;
  }
  if (kind === 'channel') {
    // a trench drain: a channel body with a slotted grate along its top (length along y)
    const wall = 4;
    k.box('body-l', 'metal', '#8a8f94', -w / 2, -d / 2, 0, -w / 2 + wall, d / 2, h);
    k.box('body-r', 'metal', '#8a8f94', w / 2 - wall, -d / 2, 0, w / 2, d / 2, h);
    k.box('floor', 'metal', '#6c7076', -w / 2, -d / 2, 0, w / 2, d / 2, wall);
    const n = Math.floor(d / 18);
    for (let i = 0; i < n; i++) {
      const y = -d / 2 + (i + 0.5) * (d / n);
      k.box('grate', 'metal', '#3a3d41', -w / 2 + wall, y - 5, h - 8, w / 2 - wall, y + 5, h);
    }
    k.box('rail', 'metal', '#3a3d41', -w / 2 + wall, -d / 2, h - 8, -w / 2 + wall + 4, d / 2, h);
    k.box('rail', 'metal', '#3a3d41', w / 2 - wall - 4, -d / 2, h - 8, w / 2 - wall, d / 2, h);
    return;
  }
  if (kind === 'gatehinge') {
    k.box('strap', 'metal', steel, -w / 2, -d / 2, 0, w / 2 - 14, d / 2, h);
    k.disc('barrel', 'metal', shade(steel, 0.9), w / 2 - 12, 0, 12, 0, h, 14);
    for (const x of [-w * 0.35, -w * 0.12, w * 0.1]) holeZ(k, x, 0, 0, h, 6);
    return;
  }
  if (kind === 'gatelatch') {
    k.box('plate', 'metal', steel, -w / 2, -d / 2, 0, -w / 6, d / 2, h * 0.35);
    k.box(
      'bar',
      'metal',
      shade(steel, 0.9),
      -w / 2 + 8,
      -d * 0.2,
      h * 0.35,
      w / 2 - 8,
      d * 0.2,
      h * 0.7,
    );
    k.box('catch', 'metal', steel, w / 3, -d / 2, 0, w / 2, d / 2, h * 0.6);
    k.disc('pivot', 'metal', '#8e9196', -w / 2 + 14, 0, 6, h * 0.35, h * 0.8, 8);
    return;
  }
  if (kind === 'postbracket') {
    k.box('plate', 'metal', steel, -w / 2, -d / 2, 0, w / 2, d / 2, 4);
    const cw = Math.min(w, d) * 0.5;
    for (const s of [-1, 1]) {
      k.box('cup-x', 'metal', steel, s * (cw / 2) - 1.5, -cw / 2, 4, s * (cw / 2) + 1.5, cw / 2, h);
      k.box('cup-y', 'metal', steel, -cw / 2, s * (cw / 2) - 1.5, 4, cw / 2, s * (cw / 2) + 1.5, h);
    }
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      holeZ(k, sx * (w / 2 - 8), sy * (d / 2 - 8), 0, 4, 5);
    return;
  }
  // a rail connector: a flat bracket with two ears that take screws
  k.box('plate', 'metal', steel, -w / 2, -d / 2, 0, w / 2, d / 2, 2.5);
  for (const s of [-1, 1]) {
    k.box('ear', 'metal', steel, s * (w / 2 - 2.5), -d / 2, 0, s * (w / 2), d / 2, h);
    holeX(k, 0, h * 0.5, s * (w / 2 - 2.5), s * (w / 2), 4);
  }
  holeZ(k, 0, 0, 0, 2.5, 5);
};
