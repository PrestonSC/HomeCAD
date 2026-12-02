import type { GeneratedPart } from '../types';
import type { Model } from './appliances';
import { shade } from './kit';

/** What a gang of a box can hold. */
export const DEVICE_KINDS = [
  'duplex',
  'gfci',
  'switch',
  'switch3way',
  'switch4way',
  'dimmer',
  'rj45',
  'rj45x2',
  'coax',
  'blank',
] as const;
export type DeviceKind = (typeof DEVICE_KINDS)[number];
export type DeviceAmps = 15 | 20;

export interface DeviceSpec {
  readonly kind: DeviceKind;
  readonly amps: DeviceAmps;
}

/** Data and video jacks go on low-voltage cable; the rest are power devices. */
export const isLowVoltage = (k: DeviceKind): boolean =>
  k === 'rj45' || k === 'rj45x2' || k === 'coax';

/** Every catalog item a device is: one jack, or two for a dual RJ45 insert (counted on the material list). */
export function deviceItems(d: DeviceSpec): string[] {
  if (d.kind === 'rj45x2')
    return ['electrical.low-voltage.jack-cat6', 'electrical.low-voltage.jack-cat6'];
  const one = deviceItem(d);
  return one ? [one] : [];
}

/** The catalog item for a device (counted on the material list), or `null` for a blank. */
export function deviceItem(d: DeviceSpec): string | null {
  switch (d.kind) {
    case 'rj45':
      return 'electrical.low-voltage.jack-cat6';
    case 'rj45x2':
      return 'electrical.low-voltage.jack-cat6';
    case 'coax':
      return 'electrical.low-voltage.jack-coax-f';
    case 'duplex':
      return d.amps === 20 ? 'electrical.outlet.duplex-20a' : 'electrical.outlet.duplex-15a';
    case 'gfci':
      return d.amps === 20 ? 'electrical.outlet.gfci-20a' : 'electrical.outlet.gfci-15a';
    case 'switch':
      return d.amps === 20 ? 'electrical.switch.single-pole-20a' : 'electrical.switch.single-pole';
    case 'switch3way':
      return 'electrical.switch.three-way';
    case 'switch4way':
      return 'electrical.switch.four-way';
    case 'dimmer':
      return 'electrical.switch.dimmer';
    default:
      return null;
  }
}

/** A receptacle's rating is the breaker it may be on (and a 20 A one has the T-shaped slot); a switch carries only the lights, so it has none. */
export const isReceptacle = (k: DeviceKind): boolean => k === 'duplex' || k === 'gfci';

/** The cover plate for a number of gangs. */
export const plateItem = (gangs: number): string =>
  gangs <= 1 ? 'electrical.cover-plate' : `electrical.cover-plate-${Math.min(4, gangs)}gang`;

/** `duplex15`, `gfci20`, `switch15`, `switch3way`, `dimmer`, `blank` ↔ a spec. */
export const encodeDevice = (d: DeviceSpec): string =>
  isReceptacle(d.kind) || d.kind === 'switch' ? `${d.kind}${d.amps}` : d.kind;
export function decodeDevice(s: string): DeviceSpec {
  const m = /^(duplex|gfci|switch)(15|20)$/.exec(s);
  if (m) return { kind: m[1] as DeviceKind, amps: Number(m[2]) as DeviceAmps };
  const k = (DEVICE_KINDS as readonly string[]).includes(s) ? (s as DeviceKind) : 'blank';
  return { kind: k, amps: 15 };
}

/**
 * The choice id of gang `g` of a box, from the devices saved on it (`duplex15`, `rj45x2`, `switch3way`, `blank`). Reading it back must
 * not lose anything: a jack or a 3-way has no amps in its id, so the id is made from the spec and not by gluing the amps on.
 */
export function deviceIdAt(
  devices: ReadonlyArray<{ kind: string; amps?: number | undefined }> | undefined,
  g: number,
): string {
  const d = devices?.[g];
  if (!d) return 'blank';
  const kind = (DEVICE_KINDS as readonly string[]).includes(d.kind)
    ? (d.kind as DeviceKind)
    : 'blank';
  return encodeDevice({ kind, amps: d.amps === 20 ? 20 : 15 });
}

const GANG_PITCH = 46.5;
const BRASS = '#c9a24a';
const SILVER = '#c8ccd0';
const STEEL = '#b9bcc0';
const SLOT = '#26272a';
/** Where the plate lies against the wall, over the face of the box. */
const PLATE_T = 3.2;

/** A plate for `gangs`, as wide as the gangs make it. */
export const plateSize = (gangs: number): { w: number; h: number } => ({
  w: 70 + (gangs - 1) * GANG_PITCH,
  h: 114.3,
});

/**
 * The devices of a box and the plate over them, drawn in the box's own frame (x across, the open front at +d/2, z up from the bottom of the
 * box). Args: `gangs`, `devs` (`|` between gangs: `duplex15|switch|blank`), `style` (`decora` flat or `standard` round-cornered with a toggle),
 * `plate` (`0` for none). The colour is the palette's. A receptacle has two outlets with their blade slots and ground holes (a 20 A one the
 * T-shaped neutral slot); a GFCI has TEST and RESET buttons between them; a switch has a rocker or a toggle; a dimmer a rocker and a slide.
 * Yokes, side screw terminals (brass hot, silver neutral, green ground) are behind the plate.
 */
export const deviceGroup: Model = (k, { d, h }, c, a) => {
  const gangs = Math.max(1, Math.min(4, Number(a['gangs'] ?? 1)));
  const devs = (a['devs'] ?? '').split('|').filter((x) => x !== '');
  const decora = (a['style'] ?? 'decora') === 'decora';
  const front = d / 2;
  const cz = h / 2;
  const face = c.main;
  const edge = shade(face, 0.88);
  for (let g = 0; g < gangs; g++) {
    const dev = decodeDevice(devs[g] ?? 'blank');
    if (dev.kind === 'blank') continue;
    // seen from the room the wall's x runs right to left, so the first gang (the left one) is at the most +x
    const cx = -(g - (gangs - 1) / 2) * GANG_PITCH;
    // the yoke: a steel strap, 1.7 in x 4.2 in, behind the plate, with the mounting screws in its ears
    k.box('yoke', 'metal', STEEL, cx - 21.6, front - 1.2, cz - 53.3, cx + 21.6, front, cz + 53.3);
    for (const s of [-1, 1]) {
      k.discY(
        'yoke-screw',
        'metal',
        '#8e9196',
        cx,
        cz + s * 41.65,
        2.6,
        front - 1.2,
        front + 0.4,
        10,
      );
      k.box(
        'yoke-slot',
        'matte',
        SLOT,
        cx - 1.4,
        front - 1.3,
        cz + s * 41.65 - 0.4,
        cx + 1.4,
        front - 0.8,
        cz + s * 41.65 + 0.4,
      );
    }
    // the body behind it, and the screw terminals down its sides
    const bodyH = isReceptacle(dev.kind) ? 66 : 62;
    const lv = isLowVoltage(dev.kind);
    k.box(
      'body',
      'satin',
      face,
      cx - 19,
      front - 38,
      cz - bodyH / 2,
      cx + 19,
      front - 1.2,
      cz + bodyH / 2,
    );
    const terminals = isReceptacle(dev.kind) ? 2 : 2;
    for (let t = 0; t < terminals; t++) {
      const zt = cz + (t === 0 ? 14 : -14);
      k.box(
        'terminal',
        'metal',
        (dev.kind === 'switch3way' || dev.kind === 'switch4way') && t === 1 ? '#232427' : BRASS,
        cx - 22.8,
        front - 22,
        zt - 3,
        cx - 19,
        front - 14,
        zt + 3,
      );
      k.box(
        'terminal',
        'metal',
        SILVER,
        cx + 19,
        front - 22,
        zt - 3,
        cx + 22.8,
        front - 14,
        zt + 3,
      );
    }
    // the green ground screw at the foot of the yoke
    if (!lv)
      k.discY('ground-screw', 'metal', '#2e8b3d', cx, cz - 49, 2.3, front - 4, front - 1.2, 10);
    // the face
    const fw = decora ? 33.3 : 31.8;
    const fh = isReceptacle(dev.kind) ? 67.5 : decora ? 67.5 : 60;
    const top = front + (decora ? 4.2 : 5.6);
    if (isLowVoltage(dev.kind)) {
      // a decora insert holding keystone jacks: a flat frame, and a port (or two, stacked) in it
      k.box(
        'frame',
        'satin',
        face,
        cx - fw / 2,
        front - 0.2,
        cz - 35,
        cx + fw / 2,
        front + 3,
        cz + 35,
      );
      const ports = dev.kind === 'rj45x2' ? [13.5, -13.5] : [0];
      for (const dz of ports) {
        const pz = cz + dz;
        if (dev.kind === 'coax') {
          k.discY('coax-ring', 'metal', BRASS, cx, pz, 5.2, front + 2.4, front + 5.6, 16);
          k.discY('coax-core', 'matte', SLOT, cx, pz, 1.9, front + 5.4, front + 6.2, 10);
          continue;
        }
        // the keystone module and its RJ45 opening with the eight contacts
        k.box(
          'keystone',
          'satin',
          shade(face, 0.93),
          cx - 7.4,
          front + 2.6,
          pz - 9.6,
          cx + 7.4,
          front + 4.4,
          pz + 9.6,
        );
        k.box(
          'port',
          'matte',
          SLOT,
          cx - 5.9,
          front + 4.2,
          pz - 3.9,
          cx + 5.9,
          front + 4.9,
          pz + 3.9,
        );
        k.box(
          'contacts',
          'metal',
          BRASS,
          cx - 4.2,
          front + 4.8,
          pz - 0.6,
          cx + 4.2,
          front + 5.2,
          pz + 0.6,
        );
        // behind the plate: the jack's body and its punch-down block
        k.box(
          'jack-body',
          'satin',
          shade(face, 0.9),
          cx - 7.4,
          front - 30,
          pz - 9.6,
          cx + 7.4,
          front + 2.6,
          pz + 9.6,
        );
        k.box(
          'punch-down',
          'satin',
          '#3d6fd0',
          cx - 6,
          front - 34,
          pz - 7,
          cx + 6,
          front - 30,
          pz + 7,
        );
      }
    } else if (isReceptacle(dev.kind)) {
      k.box(
        'face',
        'satin',
        face,
        cx - fw / 2,
        front - 0.2,
        cz - fh / 2,
        cx + fw / 2,
        top,
        cz + fh / 2,
      );
      // two outlets, one above the other; GFCI: pushed apart to make room for the buttons
      const off = dev.kind === 'gfci' ? 22.5 : 17.5;
      for (const s of [-1, 1]) {
        const oz = cz + s * off;
        const y = top;
        // seen from the room (its right is this frame's -x): the short (hot) slot on the right, the long (neutral) slot on the left,
        // the round ground hole below
        k.box('slot', 'matte', SLOT, cx - 6.4, y - 0.1, oz - 3.6, cx - 4.6, y + 0.5, oz + 3.6);
        k.box('slot', 'matte', SLOT, cx + 4.6, y - 0.1, oz - 4.6, cx + 6.4, y + 0.5, oz + 4.6);
        if (dev.amps === 20) {
          // the T: the neutral slot has a bar across its middle, toward the hot side's opposite edge
          k.box('slot-t', 'matte', SLOT, cx + 4.6, y - 0.1, oz - 0.9, cx + 11.2, y + 0.5, oz + 0.9);
        }
        k.discY('ground', 'matte', SLOT, cx, oz - 8.6, 2.2, y - 0.1, y + 0.5, 10);
      }
      if (dev.kind === 'gfci') {
        // TEST and RESET between the outlets, and the light
        k.box(
          'test',
          'gloss',
          '#202124',
          cx - 12.5,
          top - 0.1,
          cz - 3.2,
          cx - 1.5,
          top + 1.5,
          cz + 3.2,
        );
        k.box(
          'reset',
          'gloss',
          '#a82b2b',
          cx + 1.5,
          top - 0.1,
          cz - 3.2,
          cx + 12.5,
          top + 1.5,
          cz + 3.2,
        );
        k.discY('led', 'gloss', '#3fbf5a', cx, cz - 6.2, 0.9, top, top + 0.6, 8);
      }
    } else if (decora) {
      // a rocker: a flat paddle in a frame, tipped so the top half stands higher
      k.box(
        'frame',
        'satin',
        face,
        cx - fw / 2,
        front - 0.2,
        cz - 35,
        cx + fw / 2,
        front + 3,
        cz + 35,
      );
      k.box(
        'paddle-top',
        'satin',
        edge,
        cx - 13,
        front + 2.4,
        cz + 0.6,
        cx + 13,
        top + 0.9,
        cz + 30,
      );
      k.box(
        'paddle-bottom',
        'satin',
        face,
        cx - 13,
        front + 2.4,
        cz - 30,
        cx + 13,
        top - 1.1,
        cz - 0.6,
      );
      if (dev.kind === 'dimmer') {
        k.box(
          'slide-groove',
          'matte',
          SLOT,
          cx + 9.2,
          top - 1.2,
          cz - 22,
          cx + 11.2,
          top - 0.6,
          cz + 14,
        );
        k.box('slide', 'satin', edge, cx + 7.8, top - 1.4, cz - 4, cx + 12.6, top + 0.8, cz + 2);
      }
    } else {
      // a toggle: a round collar and a lever tipped up
      k.discY('collar', 'satin', face, cx, cz, 9, front - 0.2, front + 3.2, 16);
      k.box('lever', 'satin', edge, cx - 4.2, front + 3, cz + 1, cx + 4.2, front + 12, cz + 26);
    }
  }
  if ((a['plate'] ?? '1') !== '0') {
    const p = plateSize(gangs);
    const holes: Array<Array<{ x: number; y: number }>> = [];
    for (let g = 0; g < gangs; g++) {
      const dev = decodeDevice(devs[g] ?? 'blank');
      if (dev.kind === 'blank') continue;
      const cx = -(g - (gangs - 1) / 2) * GANG_PITCH;
      const ow = decora || isReceptacle(dev.kind) || isLowVoltage(dev.kind) ? 33.8 : 10;
      const oh = isReceptacle(dev.kind) || decora || isLowVoltage(dev.kind) ? 68 : 24;
      // outline y is up (the plate is turned a quarter about x to lie across the box front)
      holes.push([
        { x: cx - ow / 2, y: cz - oh / 2 },
        { x: cx - ow / 2, y: cz + oh / 2 },
        { x: cx + ow / 2, y: cz + oh / 2 },
        { x: cx + ow / 2, y: cz - oh / 2 },
      ]);
    }
    const part: GeneratedPart = {
      roleKey: 'display/plate',
      catalogItemId: 'display.mat.satin',
      transform: {
        position: { x: 0, y: front + PLATE_T, z: 0 },
        rotation: { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 },
      },
      dims: {
        kind: 'sheet',
        outline: {
          outer: [
            { x: -p.w / 2, y: cz - p.h / 2 },
            { x: p.w / 2, y: cz - p.h / 2 },
            { x: p.w / 2, y: cz + p.h / 2 },
            { x: -p.w / 2, y: cz + p.h / 2 },
          ],
          ...(holes.length > 0 ? { holes } : {}),
        },
        thicknessOverride: PLATE_T,
      },
      layer: 'furnishing',
      finish: [{ catalogItemId: 'display.mat.satin', color: face }],
    };
    k.parts.push(part);
    // the plate's screws, top and bottom of its first opening
    for (const s of [-1, 1])
      k.discY(
        'plate-screw',
        'metal',
        shade(face, 0.8),
        0,
        cz + s * 47.6,
        2.4,
        front + PLATE_T,
        front + PLATE_T + 0.9,
        10,
      );
  }
};
