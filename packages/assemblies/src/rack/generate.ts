import type { Diagnostic } from '@homecad/core';
import { z } from 'zod';
import { Kit, paletteFrom, shade } from '../furnishing/kit';
import { buildModel, hasModel } from '../furnishing/models';
import { RACK_U } from '../furnishing/network';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

/** The racks there are: how many rack units they hold, and how they are built. */
export const RACK_FRAMES = {
  'network.rack.42u': { u: 42, style: 'cabinet', base: 55, label: 'Server rack 42U' },
  'network.rack.25u-open': { u: 25, style: 'open', base: 35, label: 'Open frame rack 25U' },
  'network.rack.12u-wall': { u: 12, style: 'wall', base: 25, label: 'Wall-mount rack 12U' },
  'network.rack.9u-wall': { u: 9, style: 'wall', base: 25, label: 'Wall-mount rack 9U' },
} as const;
export type RackFrameId = keyof typeof RACK_FRAMES;
export const RACK_FRAME_IDS = Object.keys(RACK_FRAMES) as [RackFrameId, ...RackFrameId[]];

/**
 * A rack with gear mounted in it by rack unit. Frame: the middle of its footprint on the floor, the front along +y. `slot` is the unit
 * the gear's bottom is in, counting from the bottom of the rack (1 is the lowest).
 */
export const RackParams = z.object({
  frame: z.enum(RACK_FRAME_IDS).default('network.rack.42u'),
  items: z.array(z.object({ item: z.string(), slot: z.number().int().min(1) })).default([]),
  /** A glass door on the front (cabinet racks). */
  door: z.boolean().default(false),
  /** Side panels (cabinet racks). */
  sides: z.boolean().default(true),
});
export type RackParams = z.infer<typeof RackParams>;

const POST = 40;
const FRAME_COLOR = '#2a2b2e';

/** Rack units a piece of gear takes, from its height. */
export const unitsOf = (heightMm: number): number => Math.max(1, Math.round(heightMm / RACK_U));

/** Role keys: `frame` (the counted rack), `slot/<n>` (the counted gear at unit n) and `display/…` (the frame and the gear's faces). */
export function generateRack(p: RackParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const spec = RACK_FRAMES[p.frame];
  const frameItem = ctx.catalog.get(p.frame);
  const fs = frameItem?.unit?.size;
  if (!fs) {
    diagnostics.push({
      severity: 'error',
      code: 'RACK_NO_FRAME',
      message: `“${p.frame}” is not in the catalog`,
    });
    return { parts, diagnostics };
  }
  const w = fs.x;
  const d = fs.y;
  const H = fs.z;
  const rot0 = { x: 0, y: 0, z: 0, w: 1 };
  parts.push({
    roleKey: 'frame',
    catalogItemId: p.frame,
    transform: { position: { x: 0, y: 0, z: 0 }, rotation: rot0 },
    dims: { kind: 'unit' },
    layer: 'electrical',
  });
  // where the gear sits front to back: the mounting rails are set back from the front, to clear a door
  const railY = d / 2 - (spec.style === 'cabinet' ? 90 : 40);
  const base = spec.base;

  if (ctx.lod !== 'massing') {
    const k = new Kit();
    const color = FRAME_COLOR;
    const metal = shade(color, 1.25);
    const hx = w / 2 - POST / 2;
    const hy = d / 2 - POST / 2;
    if (spec.style === 'open') {
      // a two-post rack: two tall channels at the front with a base and a top, the gear bolted across them
      for (const sx of [-1, 1])
        k.box(
          'post',
          'metal',
          metal,
          sx * (RACK_U * 5.2) - POST / 2,
          railY - POST / 2,
          0,
          sx * (RACK_U * 5.2) + POST / 2,
          railY + POST / 2,
          H,
        );
      k.box('base', 'metal', color, -w / 2, -d / 2, 0, w / 2, d / 2, 30);
      k.box('top', 'metal', color, -w / 2, -d / 2, H - 25, w / 2, d / 2, H);
    } else {
      for (const sx of [-1, 1])
        for (const sy of [-1, 1])
          k.box(
            'post',
            'metal',
            metal,
            sx * hx - POST / 2,
            sy * hy - POST / 2,
            0,
            sx * hx + POST / 2,
            sy * hy + POST / 2,
            H,
          );
      k.box(
        'base',
        'metal',
        color,
        -w / 2,
        -d / 2,
        spec.style === 'cabinet' ? 25 : 0,
        w / 2,
        d / 2,
        spec.style === 'cabinet' ? 50 : 25,
      );
      k.box('top', 'metal', color, -w / 2, -d / 2, H - 25, w / 2, d / 2, H);
      if (spec.style === 'cabinet') {
        // feet
        for (const sx of [-1, 1])
          for (const sy of [-1, 1])
            k.box(
              'foot',
              'rubber',
              '#111111',
              sx * hx - 25,
              sy * hy - 25,
              0,
              sx * hx + 25,
              sy * hy + 25,
              25,
            );
      }
      // the mounting rails: two vertical strips at the front, the gear's ears bolt to them
      for (const sx of [-1, 1])
        k.box('rail', 'metal', metal, sx * 243 - 8, railY - 12, base, sx * 243 + 8, railY, H - 25);
      // rails at the back too
      for (const sx of [-1, 1])
        k.box(
          'rail-back',
          'metal',
          metal,
          sx * 243 - 8,
          -railY,
          base,
          sx * 243 + 8,
          -railY + 12,
          H - 25,
        );
      if (p.sides && spec.style === 'cabinet')
        for (const sx of [-1, 1])
          k.box(
            'side',
            'satin',
            shade(color, 1.05),
            sx * (w / 2) - 1,
            -d / 2 + POST,
            55,
            sx * (w / 2) + 1,
            d / 2 - POST,
            H - 25,
          );
      if (p.door && spec.style === 'cabinet') {
        k.box('door-frame-l', 'metal', color, -w / 2, d / 2 - 12, 55, -w / 2 + 30, d / 2, H - 25);
        k.box('door-frame-r', 'metal', color, w / 2 - 30, d / 2 - 12, 55, w / 2, d / 2, H - 25);
        k.box(
          'door-glass',
          'glass',
          '#cfe6f2',
          -w / 2 + 30,
          d / 2 - 8,
          55,
          w / 2 - 30,
          d / 2 - 6,
          H - 25,
        );
      }
    }
    parts.push(...k.parts);
  }

  // the gear, each in its units
  const used = new Map<number, string>();
  p.items.forEach((m, i) => {
    const item = ctx.catalog.get(m.item);
    const s = item?.unit?.size;
    if (!item || !s) {
      diagnostics.push({
        severity: 'error',
        code: 'RACK_ITEM_UNKNOWN',
        message: `“${m.item}” is not in the catalog`,
      });
      return;
    }
    const u = unitsOf(s.z);
    if (m.slot + u - 1 > spec.u)
      diagnostics.push({
        severity: 'error',
        code: 'RACK_TOO_TALL',
        message: `${item.name} is ${u}U and starts in unit ${m.slot}: it reaches unit ${m.slot + u - 1}, and this rack has ${spec.u}`,
      });
    for (let n = m.slot; n < m.slot + u; n++) {
      const prev = used.get(n);
      if (prev && prev !== `${i}`)
        diagnostics.push({
          severity: 'error',
          code: 'RACK_OVERLAP',
          message: `Unit ${n} of the rack has two things in it: ${item.name} and ${ctx.catalog.get(p.items[Number(prev)]!.item)?.name ?? 'something'}`,
        });
      used.set(n, `${i}`);
    }
    // gear deeper than the rack, from the rails back to the rear panel
    const room = railY + d / 2 - 30;
    if (s.y > room + 1)
      diagnostics.push({
        severity: 'warning',
        code: 'RACK_ITEM_TOO_DEEP',
        message: `${item.name} is ${Math.round(s.y)} mm deep and the rack has about ${Math.round(room)} mm behind its rails`,
      });
    const z = base + (m.slot - 1) * RACK_U;
    parts.push({
      roleKey: `slot/${m.slot}`,
      catalogItemId: m.item,
      transform: { position: { x: 0, y: railY - s.y / 2, z }, rotation: rot0 },
      dims: { kind: 'unit' },
      layer: 'electrical',
    });
    const model = item.unit?.model;
    if (model && hasModel(model) && ctx.lod !== 'massing')
      parts.push(
        ...buildModel(
          model,
          { w: s.x, d: s.y, h: s.z },
          paletteFrom(item.appearance?.color ?? '#e9ecef', false),
          {},
          { x: 0, y: railY - s.y / 2, z },
        ).map((g) => ({ ...g, roleKey: g.roleKey.replace(/^display\//, `display/s${m.slot}-`) })),
      );
  });
  const usedU = used.size;
  if (usedU > 0 && p.items.length > 0)
    diagnostics.push({
      severity: 'info',
      code: 'RACK_FILL',
      message: `${usedU} of ${spec.u} rack units used${spec.u - usedU < 3 ? ': nearly full, leave room to grow' : ''}`,
    });
  return { parts, diagnostics };
}

export const rackDefinition: AssemblyDefinition<RackParams> = {
  type: 'rack',
  version: 1,
  paramsSchema: RackParams as z.ZodType<RackParams, unknown>,
  migrations: [],
  defaults: () => RackParams.parse({}),
  generate: generateRack,
};
