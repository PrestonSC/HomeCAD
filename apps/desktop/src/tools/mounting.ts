import { parseModel } from '@homecad/assemblies';
import {
  parseGeneratedPartId,
  type CatalogItem,
  quatRotationZ,
  type ProjectDocument,
  type Transform,
  type Vec3,
} from '@homecad/core';
import { levelOf } from '../app/rooms';
import type { PointerInput } from './tool';

/** How a catalog item fixes to the building: onto a wall face at a usual height, or up against a ceiling. */
export type Mount = { readonly mode: 'wall' } | { readonly mode: 'ceiling' };

const CEILING_MODELS = new Set([
  'light',
  'semiflush',
  'pendant',
  'chandelier',
  'recessed',
  'fan',
  'smoke',
  'exhaustfan',
  'bathfan',
  'track',
]);
const WALL_MODELS = new Set([
  'sconce',
  'sconceware',
  'mirrorware',
  'vanity-light',
  'bath',
  'wallart',
  'wallshelf',
  'tvmount',
]);

/** Which way an item is fixed, from its model and options; `null` for what simply stands on the floor. */
export function mountOf(item: CatalogItem | undefined): Mount | null {
  const spec = item?.unit?.model;
  if (!item || !spec) return null;
  const { name, args } = parseModel(spec);
  const kind = args['kind'] ?? '';
  if (CEILING_MODELS.has(name)) return { mode: 'ceiling' };
  if (name === 'lightware')
    return kind === 'chandelier' || kind === 'pendant' || kind === 'flush' || kind === 'semiflush'
      ? { mode: 'ceiling' }
      : null;
  if (name === 'alarmware')
    return args['mount'] === 'plug' ? { mode: 'wall' } : { mode: 'ceiling' };
  if (name === 'speakerware') {
    if (kind === 'inceiling' || kind === 'pendant') return { mode: 'ceiling' };
    if (kind === 'inwall' || kind === 'wall' || kind === 'satellite') return { mode: 'wall' };
    return kind === 'outdoor' && args['style'] !== 'rock' ? { mode: 'wall' } : null;
  }
  if (name === 'videoware') {
    if (kind === 'screen') return { mode: 'wall' };
    return args['mount'] === 'ceiling' ? { mode: 'ceiling' } : null;
  }
  if (name === 'tv') return args['mount'] === 'wall' ? { mode: 'wall' } : null;
  if (name === 'towelware')
    return kind === 'stand' || kind === 'overdoor' ? null : { mode: 'wall' };
  if (name === 'yardlight')
    return ['step', 'wash', 'flood'].includes(kind) ? { mode: 'wall' } : null;
  if (WALL_MODELS.has(name)) return { mode: 'wall' };
  return null;
}

/** How high above the floor the bottom of a wall-mounted item goes, mm: where people usually put it. */
export function wallHeightOf(item: CatalogItem): number {
  const spec = item.unit?.model ?? '';
  const { name, args } = parseModel(spec);
  const kind = args['kind'] ?? '';
  const style = args['style'] ?? '';
  const h = item.unit?.size.z ?? 300;
  const centred = (z: number): number => Math.max(150, z - h / 2);
  switch (name) {
    case 'sconceware':
      return style === 'bar'
        ? 1850
        : style === 'picture'
          ? 1750
          : style === 'lantern'
            ? 1650
            : style === 'uplight'
              ? 2000
              : 1500;
    case 'sconce':
      return 1500;
    case 'vanity-light':
      return 1800;
    case 'mirrorware':
      return kind === 'medicine' ? 1050 : 1000;
    case 'towelware':
      return kind === 'ladder' ? 250 : kind === 'warmer' ? 300 : kind === 'hookrail' ? 1650 : 1200;
    case 'bath':
      return 1200;
    case 'wallart':
      return centred(1450);
    case 'wallshelf':
      return 1500;
    case 'tvmount':
    case 'tv':
      return Math.max(450, centred(1450));
    case 'speakerware':
      return kind === 'inwall' ? centred(1100) : kind === 'outdoor' ? 2300 : 1850;
    case 'videoware':
      return style === 'roll' ? Math.max(0, 2400 - h) : 600;
    case 'alarmware':
      return 300;
    case 'yardlight':
      return kind === 'flood' ? 2400 : kind === 'step' ? 400 : 300;
    default:
      return 1500;
  }
}

export interface Mounted {
  readonly position: Vec3;
  readonly rotation: Transform['rotation'];
  readonly label: string;
}

/** The turn about z that points an item's front (+y) along the horizontal direction (x, y). */
export function yawToward(x: number, y: number): Transform['rotation'] {
  return quatRotationZ(Math.atan2(-x, y));
}

/** The elevation of the floor under whatever the cursor is on: its level's, else the level being drawn on. */
function floorUnder(doc: ProjectDocument, input: PointerInput, fallback: number): number {
  const g = input.hit ? parseGeneratedPartId(input.hit.part.id) : null;
  const a = g ? doc.assemblies[g.assemblyId] : undefined;
  const lv = a ? levelOf(doc, a) : null;
  const level = lv ? doc.levels[lv] : undefined;
  return level ? level.elevation : fallback;
}

/**
 * Where a wall or ceiling item goes for the pointer: on the wall face under the cursor at its usual height, facing out of the wall;
 * or up against the underside of a ceiling. Hold Alt to put a wall item at exactly the height you click. `null` when the pointer is
 * not on a surface it can take (the caller then says what to click).
 */
export function planMount(
  doc: ProjectDocument,
  item: CatalogItem,
  mount: Mount,
  input: PointerInput,
  floorZ: number,
): Mounted | null {
  const hit = input.hit;
  const size = item.unit?.size;
  if (!hit || !size) return null;
  const n = hit.normal;
  if (mount.mode === 'ceiling') {
    if (n.z > -0.6) return null;
    return {
      position: { x: hit.point.x, y: hit.point.y, z: hit.point.z - size.z },
      rotation: quatRotationZ(0),
      label: 'on the ceiling',
    };
  }
  if (Math.abs(n.z) > 0.5) return null;
  const len = Math.hypot(n.x, n.y) || 1;
  const nx = n.x / len;
  const ny = n.y / len;
  const base = floorUnder(doc, input, floorZ);
  const z = input.alt ? hit.point.z : base + wallHeightOf(item);
  return {
    position: {
      x: hit.point.x + (nx * size.y) / 2,
      y: hit.point.y + (ny * size.y) / 2,
      z,
    },
    rotation: yawToward(nx, ny),
    label: `on the wall, ${Math.round((z - base) / 25.4)} in up`,
  };
}

// ── speaker layouts ──

export type LayoutName = '5.1' | '7.1' | '5.1.2' | '7.1.4';
export type SpeakerRole = 'left' | 'center' | 'right' | 'sub' | 'side' | 'rear' | 'top';

export interface SpeakerSpot {
  readonly role: SpeakerRole;
  /** Degrees from straight ahead, clockwise seen from above (+ is to the listener's right). */
  readonly azimuth: number;
  readonly mount: 'floor' | 'wall' | 'ceiling';
}

/** Where the speakers of a surround layout go, by the usual guide (ITU and Dolby): fronts at 0 and ±30, sides at ±90 to ±110, rears at ±135 to ±150, tops at ±45 to ±135. */
export function layoutSpots(layout: LayoutName): SpeakerSpot[] {
  const [bed, , tops] = layout.split('.').map(Number) as [number, number, number | undefined];
  const out: SpeakerSpot[] = [
    { role: 'left', azimuth: -30, mount: 'floor' },
    { role: 'center', azimuth: 0, mount: 'floor' },
    { role: 'right', azimuth: 30, mount: 'floor' },
    { role: 'sub', azimuth: -12, mount: 'floor' },
  ];
  const sideAz = bed >= 7 ? 90 : 110;
  out.push(
    { role: 'side', azimuth: -sideAz, mount: 'wall' },
    { role: 'side', azimuth: sideAz, mount: 'wall' },
  );
  if (bed >= 7)
    out.push(
      { role: 'rear', azimuth: -145, mount: 'wall' },
      { role: 'rear', azimuth: 145, mount: 'wall' },
    );
  if (tops === 2)
    out.push(
      { role: 'top', azimuth: -90, mount: 'ceiling' },
      { role: 'top', azimuth: 90, mount: 'ceiling' },
    );
  if (tops === 4)
    out.push(
      { role: 'top', azimuth: -45, mount: 'ceiling' },
      { role: 'top', azimuth: 45, mount: 'ceiling' },
      { role: 'top', azimuth: -135, mount: 'ceiling' },
      { role: 'top', azimuth: 135, mount: 'ceiling' },
    );
  return out;
}

/** The distance along a ray from `from` (direction unit vector `dir`) to the first edge of a ring of points; `null` when it never leaves. */
export function rayToRing(
  ring: ReadonlyArray<{ x: number; y: number }>,
  from: { x: number; y: number },
  dir: { x: number; y: number },
): number | null {
  let best: number | null = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const den = dir.x * ey - dir.y * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((a.x - from.x) * ey - (a.y - from.y) * ex) / den;
    const u = ((a.x - from.x) * dir.y - (a.y - from.y) * dir.x) / den;
    if (t > 1 && u >= 0 && u <= 1 && (best === null || t < best)) best = t;
  }
  return best;
}

export interface SpeakerPlan {
  readonly role: SpeakerRole;
  readonly item: string;
  readonly position: Vec3;
  readonly rotation: Transform['rotation'];
  readonly azimuth: number;
}

/** The catalog item used for each role in a layout. */
export const LAYOUT_ITEMS: Readonly<Record<SpeakerRole, string>> = {
  left: 'audio.tower-black',
  right: 'audio.tower-black',
  center: 'audio.center-black',
  sub: 'audio.sub-12',
  side: 'audio.wall-surround',
  rear: 'audio.satellite-pair',
  top: 'audio.inceiling-atmos',
};

/**
 * Lays out a surround system round a listener who faces `front` (a horizontal unit vector) in a room whose walls are `ring`: each
 * speaker goes where its ray from the listener meets the wall, floor-standing fronts pulled off the wall, side and rear speakers
 * on the wall at ear height plus, ceiling ones overhead, every one turned to face the listener.
 * `size(id)` gives an item's size; `ceilingZ` is the ceiling height and `floorZ` the floor.
 */
export function planSpeakers(
  layout: LayoutName,
  listener: { x: number; y: number },
  front: { x: number; y: number },
  ring: ReadonlyArray<{ x: number; y: number }>,
  size: (id: string) => { x: number; y: number; z: number } | undefined,
  floorZ: number,
  ceilingZ: number,
): SpeakerPlan[] {
  const out: SpeakerPlan[] = [];
  for (const spot of layoutSpots(layout)) {
    const a = (spot.azimuth * Math.PI) / 180;
    // clockwise from front seen from above: rotate `front` by -a
    const dir = {
      x: front.x * Math.cos(a) + front.y * Math.sin(a),
      y: -front.x * Math.sin(a) + front.y * Math.cos(a),
    };
    // the ring runs along the walls' centre lines: the finished face is about half a wall (70 mm) in from it
    const hit = rayToRing(ring, listener, dir);
    if (hit === null) continue;
    const edge = hit - 70;
    const id = LAYOUT_ITEMS[spot.role];
    const sz = size(id);
    if (!sz) continue;
    const toward = { x: -dir.x, y: -dir.y };
    let along = edge;
    let z = floorZ;
    if (spot.mount === 'floor') along = Math.max(edge - sz.y / 2 - 150, edge * 0.5);
    else if (spot.mount === 'wall') {
      along = edge - sz.y / 2;
      z = floorZ + 1850;
    } else {
      along = Math.min(edge * 0.6, 2400);
      z = ceilingZ - sz.z;
    }
    let pos = { x: listener.x + dir.x * along, y: listener.y + dir.y * along };
    if (spot.role === 'sub') {
      // beside the left speaker's wall run, close to the front wall
      const near = Math.max(edge - sz.y / 2 - 100, edge * 0.5);
      pos = { x: listener.x + dir.x * near, y: listener.y + dir.y * near };
    }
    // a top speaker looks straight down: no facing; the rest face the listener
    const rotation = spot.mount === 'ceiling' ? quatRotationZ(0) : yawToward(toward.x, toward.y);
    out.push({
      role: spot.role,
      item: id,
      position: { x: pos.x, y: pos.y, z },
      rotation,
      azimuth: spot.azimuth,
    });
  }
  return out;
}
