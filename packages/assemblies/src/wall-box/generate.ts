import type { Diagnostic } from '@homecad/core';
import { paletteFrom } from '../furnishing/kit';
import { buildModel, hasModel, parseModel } from '../furnishing/models';
import {
  DEVICE_KINDS,
  deviceItems,
  encodeDevice,
  isLowVoltage,
  plateItem,
  type DeviceSpec,
} from '../furnishing/devices';
import { z } from 'zod';
import { profileSize } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;

/**
 * An electrical box in a wall, on the wall (`host`), in the wall's frame: x along the wall, y across it (interior +y), z up from the
 * wall's base. The box sits in the stud bay with its front flush with the finished face on its side, and the wall cuts the sheets on
 * that side for it. The tool puts it beside a stud, at a working height.
 */
export const WallBoxParams = z.object({
  /** The box: a device box (1, 2 or 3 gang), a low-voltage bracket, or a weatherproof box. */
  item: z.string().default('electrical.box.new-work-1gang'),
  /** Along the wall from its start to the middle of the box. */
  offset: z.number().default(914.4),
  /** The middle of the box above the wall's base: 16 in for a receptacle, 48 in for a switch. */
  height: z.number().default(16 * IN),
  /** Which face of the wall it opens onto. */
  side: z.enum(['interior', 'exterior']).default('interior'),
  /** Which side of the box the stud is on, along the wall (the nail goes in that side). `none` for a box not against a stud. */
  studSide: z.enum(['left', 'right', 'none']).default('none'),
  /** What is in each gang, left to right as seen from the front: receptacles, GFCIs, switches, a dimmer, or a blank. Empty: an empty box. */
  devices: z
    .array(
      z.object({
        kind: z.enum(DEVICE_KINDS),
        amps: z.union([z.literal(15), z.literal(20)]).default(15),
      }),
    )
    .default([]),
  /** The devices' and plate's colour (white, ivory, light almond, black, gray…). */
  deviceColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#f2f2ee'),
  /** Flat rocker devices and a smooth plate (`decora`), or toggles and a standard plate. */
  deviceStyle: z.enum(['decora', 'standard']).default('decora'),
  /** The cover plate over the devices. */
  plate: z.boolean().default(true),
});
export type WallBoxParams = z.infer<typeof WallBoxParams>;

/** The standard heights of a box's middle, mm: where the tool lets a box land. */
export const BOX_HEIGHTS: ReadonlyArray<{ readonly mm: number; readonly label: string }> = [
  { mm: 16 * IN, label: 'Receptacle, 16 in' },
  { mm: 18 * IN, label: 'Receptacle, 18 in' },
  { mm: 44 * IN, label: 'Counter, 44 in' },
  { mm: 48 * IN, label: 'Switch, 48 in' },
];

type HostParams = {
  length?: number;
  studItem?: string;
  spacing?: number;
  layers?: Array<{ kind?: string; item?: string; side?: string }>;
};

/** How far the finished face on a side stands from the wall's centre: half the framing plus the sheets on that side. */
export function finishedFace(
  host: HostParams,
  side: 'interior' | 'exterior',
  depthOf: (id: string) => number,
): number {
  const studDepth = depthOf(host.studItem ?? 'lumber.spf.2x4');
  let face = studDepth / 2;
  for (const l of host.layers ?? []) if (l.side === side && l.item) face += sheetThickness(l);
  return face;
  function sheetThickness(l: { kind?: string; item?: string }): number {
    return l.kind === 'sheathing' || l.kind === 'drywall' ? depthOf(`sheet:${l.item}`) : 0;
  }
}

/** Role key: `box`. */
export function generateWallBox(p: WallBoxParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const item = ctx.catalog.get(p.item);
  const size = item?.unit?.size;
  if (!size) {
    diagnostics.push({
      severity: 'error',
      code: 'BOX_NO_ITEM',
      message: `“${p.item}” is not a box in the catalog`,
    });
    return { parts, diagnostics };
  }
  const host = (Object.values(ctx.deps)[0]?.params ?? {}) as HostParams;
  const depthOf = (id: string): number =>
    id.startsWith('sheet:')
      ? (ctx.catalog.get(id.slice(6))?.sheet?.thickness ?? 0)
      : profileSize(ctx.catalog.get(id))[0];
  const face = finishedFace(host, p.side, depthOf);
  const sign = p.side === 'interior' ? 1 : -1;
  // a box's frame: x across (its width), y out from its back (its depth), z up (its height). The wall's frame has +y on the room side,
  // so on that side the box needs no turn at all; on the outside it is turned half way round. Its front is flush with the finished face.
  const yaw = p.side === 'interior' ? 0 : Math.PI;
  const at = { x: p.offset, y: sign * (face - size.y / 2), z: p.height - size.z / 2 };
  const isLow = p.devices.length > 0 && p.devices.every((d) => isLowVoltage(d.kind));
  parts.push({
    roleKey: 'box',
    catalogItemId: p.item,
    transform: {
      position: at,
      rotation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
    },
    dims: { kind: 'unit' },
    layer: 'electrical',
    // the connectors that join the conductors in the box: hot, neutral and ground for each cable, and a pigtail for each device
    ...(ctx.catalog.get('electrical.connector.wire-nut-pack') && !isLow
      ? {
          fastening: {
            rules: [
              {
                catalogItemId: 'electrical.connector.wire-nut-pack',
                pattern: 'count' as const,
                value: (4 + 2 * p.devices.length) / 100,
              },
            ],
          } as never,
        }
      : {}),
  });
  // the item is counted and not drawn when a model draws it
  const model = item?.unit?.model;
  if (model && hasModel(model) && ctx.lod !== 'massing') {
    // seen from outside the box is turned about, so the stud is on the other side of it
    const studSide =
      p.studSide === 'none'
        ? undefined
        : p.side === 'interior'
          ? p.studSide
          : p.studSide === 'left'
            ? 'right'
            : 'left';
    parts.push(
      ...buildModel(
        model,
        { w: size.x, d: size.y, h: size.z },
        paletteFrom(item?.appearance?.color ?? '#9a9ea3', false),
        studSide ? { stud: studSide } : {},
        { ...at, yaw },
      ),
    );
  }
  // the devices in the gangs and the plate over them
  const gangs = Math.max(1, Math.min(4, Number(parseModel(model ?? '').args['gangs'] ?? 1)));
  const devices: DeviceSpec[] = p.devices
    .slice(0, gangs)
    .map((d) => ({ kind: d.kind, amps: d.amps }));
  if (p.devices.length > gangs)
    diagnostics.push({
      severity: 'warning',
      code: 'BOX_TOO_MANY_DEVICES',
      message: `This box has ${gangs} gang${gangs > 1 ? 's' : ''} and ${p.devices.length} devices are set: the extra ones are not drawn`,
    });
  if (devices.some((d) => d.kind !== 'blank') && ctx.lod !== 'massing') {
    // each device and the plate are counted once, at the box (they are not drawn as blocks: the model below draws them)
    devices.forEach((d, g) => {
      // a dual jack insert is two jacks
      deviceItems(d).forEach((id, j) =>
        parts.push({
          roleKey: j === 0 ? `device/${g}` : `device/${g}.${j}`,
          catalogItemId: id,
          transform: {
            position: at,
            rotation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
          },
          dims: { kind: 'unit' },
          layer: 'electrical',
        }),
      );
    });
    if (p.plate)
      parts.push({
        roleKey: 'plate',
        catalogItemId: plateItem(gangs),
        transform: {
          position: at,
          rotation: { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
        },
        dims: { kind: 'unit' },
        layer: 'electrical',
      });
    parts.push(
      ...buildModel(
        `devicegroup:gangs=${gangs},devs=${devices.map(encodeDevice).join('|')},style=${p.deviceStyle},plate=${p.plate ? 1 : 0}`,
        { w: size.x, d: size.y, h: size.z },
        paletteFrom(p.deviceColor, false),
        {},
        { ...at, yaw },
      ),
    );
  }
  // a weatherproof box outside has an in-use cover: a clear bubble over the plug, in place of the flat plate
  if (p.item.includes('weatherproof') && ctx.lod !== 'massing')
    parts.push(
      ...buildModel(
        'inusecover',
        { w: size.x, d: size.y, h: size.z },
        paletteFrom(p.deviceColor, false),
        {},
        { ...at, yaw },
      ),
    );
  const length = host.length;
  if (length !== undefined && (p.offset - size.x / 2 < 0 || p.offset + size.x / 2 > length))
    diagnostics.push({
      severity: 'warning',
      code: 'BOX_OUTSIDE_WALL',
      message: 'This box is past the end of the wall',
    });
  const spacing = host.spacing ?? 406.4;
  if (spacing && spacing > 0) {
    const nearest = Math.round(p.offset / spacing) * spacing;
    if (Math.abs(p.offset - nearest) < size.x / 2 + 19.05 && nearest >= 0)
      diagnostics.push({
        severity: 'info',
        code: 'BOX_ON_STUD',
        message: 'This box lands on a stud position: slide it beside the stud',
      });
  }
  return { parts, diagnostics };
}

export const wallBoxDefinition: AssemblyDefinition<WallBoxParams> = {
  type: 'wallBox',
  version: 1,
  paramsSchema: WallBoxParams as z.ZodType<WallBoxParams, unknown>,
  migrations: [],
  defaults: () => WallBoxParams.parse({}),
  generate: generateWallBox,
};
