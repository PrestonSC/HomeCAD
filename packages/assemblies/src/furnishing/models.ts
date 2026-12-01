import type { GeneratedPart } from '../types';
import {
  chestFreezer,
  cooktop,
  dishwasher,
  fridge,
  heater,
  laundry,
  microwave,
  monitor,
  pedestalFan,
  purifier,
  range,
  rangeHood,
  softener,
  soundbar,
  tower,
  tv,
  wallOven,
  type Args,
  type Model,
  type Size,
} from './appliances';
import { cabinet, countertop } from './cabinets';
import {
  bathFan,
  ceilingFan,
  ceilingLight,
  disconnect,
  fireplace,
  gasMeter,
  manifold,
  pressureReducer,
  washerBox,
  waterFilter,
  waterMeter,
  chandelier,
  flood,
  meter,
  padMount,
  pendant,
  pole,
  recessed,
  sconce,
  strip,
  track,
  condenser,
  furnace,
  kitchenSink,
  panel,
  plate,
  register,
  shower,
  smokeAlarm,
  thermostat,
  toilet,
  tub,
  vanityLight,
  waterHeater,
} from './fixtures';
import {
  bed,
  bench,
  chair,
  chest,
  coatRack,
  crib,
  filing,
  firePit,
  grill,
  lounge,
  mantel,
  mirror,
  ottoman,
  piano,
  rug,
  shelf,
  sofa,
  table,
  treadmill,
  umbrella,
  wardrobe,
} from './furniture';
import { door, window } from './openings';
import {
  baluster,
  dishRack,
  dryingRack,
  faucet,
  floorRegister,
  hamper,
  ironingBoard,
  potRack,
  wasteBin,
  bathAccessory,
  blinds,
  camera,
  closetRod,
  curtain,
  doorCloser,
  doorStop,
  extinguisher,
  gadget,
  garageOpener,
  hearthSet,
  hinge,
  houseNumbers,
  kickPlate,
  lockset,
  newelPost,
  shutter,
  trimBlock,
  tvMount,
  wallArt,
  wallPenetration,
  wallShelf,
  wireShelf,
} from './house';
import {
  energyBox,
  evCharger,
  generator,
  lamp,
  miniSplit,
  smallAppliance,
  solarPanel,
  ventBox,
} from './equipment';
import { Kit, paletteFrom, type Palette } from './kit';
import { bikeRack, hotTub, ladder, pergola, playset, shed, toolChest } from './outdoor';

/** The models there are, by name. An item's `unit.model` is `name` or `name:key=value,key=value`. */
export const MODELS: Readonly<Record<string, Model>> = {
  fridge,
  'freezer-chest': chestFreezer,
  dishwasher,
  range,
  cooktop,
  oven: wallOven,
  microwave,
  laundry,
  tv,
  soundbar,
  monitor,
  tower,
  hood: rangeHood,
  softener,
  heater,
  purifier,
  'fan-pedestal': pedestalFan,
  cabinet,
  countertop,
  bed,
  crib,
  chest,
  wardrobe,
  sofa,
  ottoman,
  table,
  chair,
  shelf,
  filing,
  piano,
  treadmill,
  mirror,
  rug,
  bench,
  mantel,
  coatrack: coatRack,
  lounge,
  umbrella,
  grill,
  firepit: firePit,
  toilet,
  tub,
  shower,
  ksink: kitchenSink,
  waterheater: waterHeater,
  furnace,
  condenser,
  panel,
  register,
  fan: ceilingFan,
  light: ceilingLight,
  'vanity-light': vanityLight,
  smoke: smokeAlarm,
  thermostat,
  plate,
  window,
  door,
  pole,
  meter,
  padmount: padMount,
  recessed,
  pendant,
  chandelier,
  sconce,
  flood,
  track,
  strip,
  washerbox: washerBox,
  gasmeter: gasMeter,
  bathfan: bathFan,
  disconnect,
  fireplace,
  watermeter: waterMeter,
  prv: pressureReducer,
  filter: waterFilter,
  manifold,
  lockset,
  hinge,
  closer: doorCloser,
  kickplate: kickPlate,
  doorstop: doorStop,
  blinds,
  curtain,
  shutter,
  bath: bathAccessory,
  wallart: wallArt,
  wallshelf: wallShelf,
  tvmount: tvMount,
  newel: newelPost,
  baluster,
  closetrod: closetRod,
  wireshelf: wireShelf,
  camera,
  gadget,
  extinguisher,
  housenumbers: houseNumbers,
  wallpen: wallPenetration,
  opener: garageOpener,
  trimblock: trimBlock,
  hearth: hearthSet,
  faucet,
  bin: wasteBin,
  potrack: potRack,
  dryrack: dryingRack,
  ironing: ironingBoard,
  hamper,
  dishrack: dishRack,
  floorreg: floorRegister,
  lamp,
  small: smallAppliance,
  evcharger: evCharger,
  generator,
  solar: solarPanel,
  energy: energyBox,
  minisplit: miniSplit,
  ventbox: ventBox,
  toolchest: toolChest,
  ladder,
  bikerack: bikeRack,
  shed,
  pergola,
  playset,
  hottub: hotTub,
};

/** `fridge:style=french` → the model's name and its options. */
export function parseModel(spec: string): { name: string; args: Args } {
  const [name = '', rest = ''] = spec.split(':', 2) as [string, string?];
  const args: Record<string, string> = {};
  for (const pair of rest.split(',')) {
    const [k, v] = pair.split('=');
    if (k) args[k.trim()] = (v ?? '1').trim();
  }
  return { name: name.trim(), args };
}

export const hasModel = (spec: string | undefined): boolean =>
  spec !== undefined && parseModel(spec).name in MODELS;

/**
 * The pieces of a model of the given size in its own frame (the middle of the footprint on the floor, the front along +y). `offset` moves
 * and turns them into the caller's frame.
 */
export function buildModel(
  spec: string,
  size: Size,
  palette: Palette,
  extra: Args = {},
  at: { x: number; y: number; z: number; yaw?: number } = { x: 0, y: 0, z: 0 },
): GeneratedPart[] {
  const { name, args } = parseModel(spec);
  const model = MODELS[name];
  if (!model) return [];
  const k = new Kit();
  model(k, size, palette, { ...args, ...extra });
  if (!at.x && !at.y && !at.z && !at.yaw) return k.parts;
  const yaw = at.yaw ?? 0;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const q = { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) };
  return k.parts.map((p) => {
    const px = p.transform.position.x;
    const py = p.transform.position.y;
    const pr = p.transform.rotation;
    // compose: the piece's own rotation, then the yaw; the position turns with it
    const rot = {
      x: q.w * pr.x + q.x * pr.w + q.y * pr.z - q.z * pr.y,
      y: q.w * pr.y - q.x * pr.z + q.y * pr.w + q.z * pr.x,
      z: q.w * pr.z + q.x * pr.y - q.y * pr.x + q.z * pr.w,
      w: q.w * pr.w - q.x * pr.x - q.y * pr.y - q.z * pr.z,
    };
    return {
      ...p,
      transform: {
        position: {
          x: at.x + c * px - s * py,
          y: at.y + s * px + c * py,
          z: at.z + p.transform.position.z,
        },
        rotation: rot,
      },
    };
  });
}

export { paletteFrom };
