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
 * - `tie` (`style` hurricane, l, flat): a rafter or truss tie: a strap with nail holes, bent over for the L and hurricane kinds (`style` joist: a joist on a beam, over the beam's top and down its outer face);
 * - `strap` : a twist strap, flat, with a quarter turn at its middle;
 * - `holdown`: a hold-down: a tall steel column with a seat and the anchor rod and nut through it;
 * - `stringer`: a stair stringer connector: two upright legs in an L, one on the rim's face and one on the stringer's side;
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
    // the nails the maker's table calls for: so many through the flanges into the header, so many through the walls into the joist
    const hdr = Number(a['hdr'] ?? 8);
    const jst = Number(a['jst'] ?? 4);
    // the walls come up two thirds of the joist (a face-mount), or all the way (top flange)
    const hw = style === 'top' ? h : h * 0.72;
    const fl = 27; // flange width
    const grid = (n: number, lo: number, hi: number): number[] =>
      Array.from({ length: n }, (_, i) =>
        n === 1 ? (lo + hi) / 2 : lo + (i * (hi - lo)) / (n - 1),
      );
    k.box('seat', 'metal', steel, -w / 2, -d / 2, 0, w / 2, d / 2, tt);
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -w / 2 : w / 2 - tt;
      k.box('wall', 'metal', steel, x0, -d / 2, 0, x0 + tt, d / 2, hw);
      // the joist nails go through the walls on a slant; two columns, as many rows as it takes
      const per = Math.ceil(jst / 2);
      const rows = Math.ceil(per / 2);
      grid(rows, hw * 0.35, hw * 0.78).forEach((z, r) => {
        for (const y of per - r * 2 === 1 ? [0] : [-d * 0.2, d * 0.2]) holeX(k, y, z, x0, x0 + tt);
      });
      const fx = s < 0 ? -w / 2 - fl : w / 2;
      const cx = fx + fl / 2;
      if (style === 'top') {
        // top flanges lap over the top of the header and take the header nails through the top
        k.box('flange', 'metal', steel, fx, -d / 2, h - tt, fx + fl, -d / 2 + 34, h);
        for (const y of [-d / 2 + 9, -d / 2 + 25]) holeZ(k, cx, y, h - tt, h);
        // and a face flange below, to the header's face
        k.box('face', 'metal', steel, fx, -d / 2, h * 0.45, fx + fl, -d / 2 + tt, h);
        for (const z of [h * 0.6, h * 0.8]) holeY(k, cx, z, -d / 2, -d / 2 + tt);
      } else {
        // face flanges nailed to the header's face: the header nails split between the two flanges
        k.box('face', 'metal', steel, fx, -d / 2, 0, fx + fl, -d / 2 + tt, hw);
        const each = Math.ceil(hdr / 2);
        const rowsF = Math.ceil(each / 2);
        grid(rowsF, hw * 0.18, hw * 0.85).forEach((z, r) => {
          for (const dx of each - r * 2 === 1 ? [0] : [-fl * 0.22, fl * 0.22])
            holeY(k, cx + dx, z, -d / 2, -d / 2 + tt);
        });
      }
    }
    // the stamped maker's tab on the seat
    k.box('tab', 'metal', shade(steel, 0.85), -w * 0.2, d / 2 - 12, tt, w * 0.2, d / 2, tt + 0.8);
    return;
  }
  if (kind === 'postbase' && (a['style'] ?? 'abu') === 'aba') {
    // Simpson ABA (adjustable, 1 inch standoff): a base plate on the concrete with a pressed-up pedestal at its middle that holds the post one
    // inch off it, a round hole in the pedestal for the anchor bolt (the washer is not supplied), and two straps up the sides, each a wide
    // strap with a narrower tab nested against its front half; the nails are split between the straps
    const nails = Number(a['nails'] ?? 6);
    const tp = 1.9;
    const step = 25.4;
    k.box('base', 'metal', shade(steel, 0.92), -w / 2, -d / 2, 0, w / 2, d / 2, tp);
    const px = w * 0.3;
    const py = d * 0.3;
    // the pedestal: a raised platform with sloped sides, hollow below
    for (const s of [-1, 1]) {
      k.box(
        'pedestal-wall',
        'metal',
        shade(steel, 0.9),
        s < 0 ? -px : px - tp,
        -py,
        tp,
        s < 0 ? -px + tp : px,
        py,
        step,
      );
      k.box(
        'pedestal-wall',
        'metal',
        shade(steel, 0.9),
        -px,
        s < 0 ? -py : py - tp,
        tp,
        px,
        s < 0 ? -py + tp : py,
        step,
      );
    }
    k.box('pedestal', 'metal', steel, -px, -py, step, px, py, step + tp);
    k.disc('bolt-hole', 'matte', HOLE, 0, 0, 8.4, step + tp - 0.1, step + tp + 0.35, 18);
    k.disc('washer', 'metal', '#c8ccd0', 0, 0, 19, step + tp + 0.4, step + tp + 3.4, 20);
    k.disc('washer-hole', 'matte', HOLE, 0, 0, 8.6, step + tp + 3.3, step + tp + 3.8, 16);
    const per = Math.ceil(nails / 2);
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -w / 2 : w / 2 - tp;
      // the wide strap over the back two thirds, a narrower tab nested over the front third and a little taller at its top corner
      k.box('strap', 'metal', steel, x0, -d / 2, tp, x0 + tp, d * 0.18, h);
      k.box(
        'tab',
        'metal',
        shade(steel, 1.04),
        s < 0 ? x0 - tp : x0 + tp,
        d * 0.18,
        tp,
        s < 0 ? x0 : x0 + 2 * tp,
        d / 2,
        h - 6,
      );
      const rows = Math.ceil(per / 2);
      for (let r = 0; r < rows; r++)
        for (const y of per - r * 2 === 1 ? [-d * 0.15] : [-d * 0.3, d * 0.02])
          holeX(k, y, tp + (h - tp) * (0.3 + (0.35 * r) / Math.max(1, rows - 1)), x0, x0 + tp, 3.8);
    }
    return;
  }
  if (kind === 'postbase' && (a['style'] ?? 'abu') === 'abw') {
    // Simpson ABW (standoff base): a base plate on the concrete under a raised plate, three straps up the sides and the back, and the fourth
    // side a flat flap that bends up once the post is in; nails through all four
    const nails = Number(a['nails'] ?? 8);
    const tp = 2.2;
    const step = 25.4;
    k.box('base', 'metal', shade(steel, 0.92), -w / 2, -d / 2, 0, w / 2, d / 2, tp);
    for (const s of [-1, 1])
      k.box(
        'riser',
        'metal',
        shade(steel, 0.9),
        -w / 2,
        s < 0 ? -d / 2 : d / 2 - tp,
        tp,
        w / 2,
        s < 0 ? -d / 2 + tp : d / 2,
        step,
      );
    k.box('plate', 'metal', steel, -w / 2, -d / 2, step, w / 2, d / 2, step + tp);
    k.disc('bolt-hole', 'matte', HOLE, 0, 0, 8.4, step + tp - 0.1, step + tp + 0.35, 18);
    const lo = step + tp;
    const per = Math.ceil(nails / 3);
    const wall = (x0: number, y0: number, x1: number, y1: number, along: 'x' | 'y'): void => {
      k.box('strap', 'metal', steel, x0, y0, lo, x1, y1, h);
      const len = along === 'y' ? y1 - y0 : x1 - x0;
      for (let i = 0; i < per; i++) {
        const u = (i - (per - 1) / 2) * (len / (per + 0.6));
        const z = lo + (h - lo) * (i % 2 ? 0.7 : 0.4);
        if (along === 'y') holeX(k, (y0 + y1) / 2 + u, z, x0, x1);
        else holeY(k, (x0 + x1) / 2 + u, z, y0, y1);
      }
    };
    wall(-w / 2, -d / 2, -w / 2 + tp, d / 2, 'y');
    wall(w / 2 - tp, -d / 2, w / 2, d / 2, 'y');
    wall(-w / 2, -d / 2, w / 2, -d / 2 + tp, 'x');
    // the fourth side: a flat flap lying forward of the plate, with its nails
    k.box('flap', 'metal', steel, -w / 2, d / 2, lo, w / 2, d / 2 + Math.min(30, h - lo), lo + tp);
    for (const x of [-w * 0.22, w * 0.22])
      holeZ(k, x, d / 2 + Math.min(30, h - lo) * 0.5, lo, lo + tp);
    return;
  }
  if (kind === 'postbase') {
    // Simpson ABU-type adjustable standoff base (12-gauge base, 10-gauge straps): a base plate on the concrete, a one inch riser at the front and
    // back, and the saddle's plate on top of it with an oval slot over the anchor bolt (so the post can be moved), two straps up the sides, each
    // with three large bolt holes in a column and the nail holes beside them (six a strap on the ABU66; `nails` is the total)
    const nails = Number(a['nails'] ?? 12);
    const tp = 2.7;
    const step = 25.4;
    // the base plate on the concrete, and the slot for the anchor bolt in it
    k.box('base', 'metal', shade(steel, 0.92), -w / 2, -d / 2, 0, w / 2, d / 2, tp);
    k.oval('base-slot', 'matte', HOLE, 0, 0, 17, 8.5, tp - 0.1, tp + 0.2, 20);
    // the formed risers at the front and back that hold the saddle one inch up
    for (const s of [-1, 1])
      k.box(
        'riser',
        'metal',
        shade(steel, 0.9),
        -w / 2,
        s < 0 ? -d / 2 : d / 2 - tp,
        tp,
        w / 2,
        s < 0 ? -d / 2 + tp : d / 2,
        step,
      );
    k.box('plate', 'metal', steel, -w / 2, -d / 2, step, w / 2, d / 2, step + tp);
    k.oval('slot', 'matte', HOLE, 0, 0, 17, 8.5, step + tp - 0.1, step + tp + 0.35, 20);
    k.tube('bolt', 'metal', '#8e9196', v3(0, 0, step + tp), v3(0, 0, step + tp + 22), 6.3, 10);
    k.disc('washer', 'metal', '#c8ccd0', 0, 0, 15, step + tp, step + tp + 2.4, 18);
    k.disc('nut', 'metal', '#8e9196', 0, 0, 10, step + tp + 2.4, step + tp + 12, 6);
    const lo = step + tp;
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -w / 2 : w / 2 - tp;
      k.box('strap', 'metal', steel, x0, -d / 2, lo, x0 + tp, d / 2, h);
      const span = h - lo;
      // three large holes (bolts or SDS screws) in a column down the middle of the strap
      for (const f of [0.28, 0.52, 0.76]) holeX(k, 0, lo + span * f, x0, x0 + tp, 9);
      // the nail holes in two columns either side, three rows
      const per = Math.ceil(nails / 2);
      const rows = Math.ceil(per / 2);
      for (let r = 0; r < rows; r++)
        for (const y of per - r * 2 === 1 ? [d * 0.3] : [-d * 0.3, d * 0.3])
          holeX(k, y, lo + span * (0.2 + (0.6 * r) / Math.max(1, rows - 1)), x0, x0 + tp, 4.2);
    }
    return;
  }
  if (kind === 'postcap') {
    // Simpson BC post cap, one piece of 18-gauge steel: a plate over the post's top, two flanges folded up the sides of the beam (W1 apart,
    // L1 long, H1 high) and two folded down the faces of the post (W2 apart, L2 long, H2 high), each with its nails in two columns and a
    // small oval pilot hole near the fold ("do not install bolts")
    const w1 = Number(a['w1'] ?? w);
    const w2 = Number(a['w2'] ?? d);
    const l1 = Number(a['l1'] ?? d * 0.8);
    const l2 = Number(a['l2'] ?? w * 0.8);
    const h1 = Number(a['h1'] ?? h / 2);
    const h2 = Number(a['h2'] ?? h / 2);
    const nb = Number(a['nb'] ?? 12);
    const np = Number(a['np'] ?? 12);
    const tt = 1.3;
    const zp = h2;
    k.box('plate', 'metal', steel, -w1 / 2, -w2 / 2, zp, w1 / 2, w2 / 2, zp + tt);
    const nailGrid = (
      count: number,
      along: number,
      height: number,
      z0: number,
      draw: (u: number, z: number) => void,
    ): void => {
      // `count` nails on one flange, in two columns
      const rows = Math.ceil(count / 2);
      for (let r = 0; r < rows; r++)
        for (const u of count - r * 2 === 1 ? [0] : [-along * 0.22, along * 0.22])
          draw(u, z0 + height * (0.25 + (0.5 * r) / Math.max(1, rows - 1)));
    };
    // the beam flanges: up the beam's sides (along y)
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -w1 / 2 : w1 / 2 - tt;
      k.box('beam-flange', 'metal', steel, x0, -l1 / 2, zp, x0 + tt, l1 / 2, zp + h1);
      nailGrid(nb / 2, l1, h1, zp, (u, z) => holeX(k, u, z, x0, x0 + tt));
      k.oval(
        'pilot',
        'matte',
        HOLE,
        s < 0 ? x0 : x0 + tt,
        0,
        0.6,
        3,
        zp + h1 * 0.86,
        zp + h1 * 0.86 + 0.01,
        8,
      );
    }
    // the post flanges: down the post's faces (along x)
    for (const s of [-1, 1]) {
      const y0 = s < 0 ? -w2 / 2 : w2 / 2 - tt;
      k.box('post-flange', 'metal', steel, -l2 / 2, y0, zp - h2, l2 / 2, y0 + tt, zp);
      nailGrid(np / 2, l2, h2, zp - h2, (u, z) => holeY(k, u, z, y0, y0 + tt));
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
    if (style === 'joist') {
      // a joist lying on a beam: origin at the joist's centre over the beam's centre, x along the joist. A strap on the joist's -y side:
      // an upper leg up the joist's face, a step across the beam's top, and a lower leg down the beam's outer face (+x)
      const bw = Number(a['bw'] ?? 76.2);
      const jt = Number(a['jt'] ?? 38.1);
      const sw = 38.1;
      const down = 45;
      const up = 70;
      const y0 = -jt / 2 - sw;
      const y1 = -jt / 2;
      const xo = bw / 2;
      const xs = xo - 60;
      k.box('lower', 'metal', steel, xo, y0, 0, xo + t, y1, down + t);
      k.box('step', 'metal', steel, xs, y0, down, xo + t, y1, down + t);
      k.box('upper', 'metal', steel, xs, y1 - t, down, xs + sw, y1, down + up);
      for (const [x, z] of [
        [xs + sw * 0.28, down + up * 0.3],
        [xs + sw * 0.72, down + up * 0.3],
        [xs + sw * 0.5, down + up * 0.55],
        [xs + sw * 0.28, down + up * 0.8],
        [xs + sw * 0.72, down + up * 0.8],
      ] as const)
        holeY(k, x, z, y1 - t, y1, 3.5);
      for (const [y, z] of [
        [y0 + sw * 0.28, down * 0.3],
        [y0 + sw * 0.72, down * 0.3],
      ] as const)
        holeX(k, y, z, xo, xo + t, 3.5);
      return;
    }
    if (style === 'hurricane') {
      // a Z-strap: an upper leg nailed to the rafter, a flat step over the plate's top, and a lower leg down the plate's face
      k.box('upper', 'metal', steel, -w / 2, -d / 2, h * 0.5, w / 2, -d / 2 + t, h);
      k.box('step', 'metal', steel, -w / 2, -d / 2, h * 0.5 - t, w / 2, d / 2, h * 0.5);
      k.box('lower', 'metal', steel, -w / 2, d / 2 - t, 0, w / 2, d / 2, h * 0.5);
      // five nails into the rafter and five into the plate (a 2-1-2 pattern)
      for (const [x, z] of [
        [-w * 0.22, h * 0.62],
        [w * 0.22, h * 0.62],
        [0, h * 0.77],
        [-w * 0.22, h * 0.92],
        [w * 0.22, h * 0.92],
      ] as const)
        holeY(k, x, z, -d / 2, -d / 2 + t, 3.5);
      for (const [x, z] of [
        [-w * 0.22, h * 0.08],
        [w * 0.22, h * 0.08],
        [0, h * 0.23],
        [-w * 0.22, h * 0.38],
        [w * 0.22, h * 0.38],
      ] as const)
        holeY(k, x, z, d / 2 - t, d / 2, 3.5);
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
  if (kind === 'stringer') {
    // a stair stringer connector: an L in plan with both legs standing: one flat against the face of the deck's rim, one against the
    // side of the stringer, each with nail holes. The rim leg is on the -y side, the stringer leg on the +x side.
    const tt = 2.0;
    k.box('leg-rim', 'metal', steel, -w / 2, -d / 2, 0, w / 2, -d / 2 + tt, h);
    k.box('leg-stringer', 'metal', steel, w / 2 - tt, -d / 2, 0, w / 2, d / 2, h);
    for (const x of [-w * 0.22, w * 0.05])
      for (const z of [h * 0.3, h * 0.7]) holeY(k, x, z, -d / 2, -d / 2 + tt, 4);
    for (const y of [-d * 0.15, d * 0.3])
      for (const z of [h * 0.3, h * 0.7]) holeX(k, y, z, w / 2 - tt, w / 2, 4);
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
