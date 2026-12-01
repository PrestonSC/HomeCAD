import { TRANSFORM_IDENTITY, type Diagnostic } from '@homecad/core';
import { z } from 'zod';
import { splitRun } from '../lib/stock';
import { paletteFrom } from '../furnishing/kit';
import { buildModel, hasModel } from '../furnishing/models';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;
const BASE_WIDTHS = [36, 30, 24, 18, 15, 12];
const WALL_WIDTHS = [36, 30, 24, 18, 12];

/**
 * A straight run of kitchen cabinets along +x from x = 0, backs to the wall at y = max, fronts at y = 0, standing on the floor
 * (z = 0). Leave `base` and `wall` empty and the run is filled with the widest cabinets that fit.
 */
export const CabinetRunParams = z.object({
  length: z
    .number()
    .positive()
    .default(120 * IN),
  /** Base cabinets, left to right, by catalog item. Empty: filled from `length`. */
  base: z.array(z.string()).default([]),
  /** Wall cabinets, left to right. Empty with `wallCabinets` on: filled. */
  wall: z.array(z.string()).default([]),
  wallCabinets: z.boolean().default(false),
  wallHeight: z
    .number()
    .positive()
    .default(54 * IN),
  countertop: z
    .object({
      item: z.string().default('countertop.laminate-8ft'),
      /** How far the top reaches past the cabinet fronts. */
      overhang: z
        .number()
        .min(0)
        .default(1.25 * IN),
      /** Past the ends of the run (an end cabinet beside an open side). */
      endOverhang: z.number().min(0).default(0),
    })
    .nullable()
    .default({ item: 'countertop.laminate-8ft', overhang: 1.25 * IN, endOverhang: 0 }),
  pulls: z.string().nullable().default('cabinet.hardware.pull'),
});
export type CabinetRunParams = z.infer<typeof CabinetRunParams>;

/** The widest cabinets that fill `length`: greedy by width, from the sizes the catalog has. Returns the widths used. */
export function fillWidths(
  length: number,
  widths: readonly number[],
): { used: number[]; left: number } {
  const used: number[] = [];
  let left = length;
  for (const w of widths) {
    const mm = w * IN;
    while (left >= mm - 0.5) {
      used.push(w);
      left -= mm;
    }
  }
  return { used, left: Math.max(0, left) };
}

/** Role keys: `base/<i>`, `wall/<i>`, `countertop/<i>`, `pulls/<i>` (one pull on each base cabinet). */
export function generateCabinetRun(p: CabinetRunParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const row = (
    key: 'base' | 'wall',
    items: readonly string[],
    z: number,
    back?: number,
  ): { length: number; depth: number; count: number; xs: number[] } => {
    let x = 0;
    let depth = 0;
    const xs: number[] = [];
    items.forEach((id, i) => {
      const size = ctx.catalog.get(id)?.unit?.size;
      if (!size) {
        diagnostics.push({
          severity: 'error',
          code: 'CABINET_NO_ITEM',
          message: `“${id}” is not a cabinet in the catalog`,
        });
        return;
      }
      depth = Math.max(depth, size.y);
      parts.push({
        roleKey: `${key}/${i}`,
        catalogItemId: id,
        transform: {
          position: {
            x: x + size.x / 2,
            y: back === undefined ? size.y / 2 : back - size.y / 2,
            z,
          },
          rotation: TRANSFORM_IDENTITY.rotation,
        },
        dims: { kind: 'unit' },
        layer: 'cabinets',
      });
      // drawn in detail, facing the front of the run (-y)
      const model = ctx.catalog.get(id)?.unit?.model;
      if (model && hasModel(model)) {
        const it = ctx.catalog.get(id)!;
        parts.push(
          ...buildModel(
            model,
            { w: size.x, d: size.y, h: size.z },
            paletteFrom(it.appearance?.color ?? '#d9c7a5', false),
            {},
            {
              x: x + size.x / 2,
              y: back === undefined ? size.y / 2 : back - size.y / 2,
              z,
              yaw: Math.PI,
            },
          ).map((q) => ({ ...q, roleKey: `${key}/${i}/${q.roleKey}` })),
        );
      }
      xs.push(x + size.x / 2);
      x += size.x;
    });
    return { length: x, depth, count: items.length, xs };
  };

  let baseItems = p.base;
  if (baseItems.length === 0) {
    const { used, left } = fillWidths(p.length, BASE_WIDTHS);
    baseItems = used.map((w) => `cabinet.base-${w}`);
    if (left > 1)
      diagnostics.push({
        severity: 'info',
        code: 'CABINET_GAP',
        message: `${(left / IN).toFixed(1)}" is left over in the run: a filler strip or a wider end panel closes it`,
      });
  }
  const base = row('base', baseItems, 0);
  const baseTop = 34.5 * IN;

  if (p.wallCabinets || p.wall.length > 0) {
    const wallItems =
      p.wall.length > 0
        ? p.wall
        : fillWidths(p.length, WALL_WIDTHS).used.map((w) => `cabinet.wall-${w}`);
    // wall cabinets hang against the wall: their backs are in line with the base cabinets' backs
    row('wall', wallItems, p.wallHeight, base.depth);
  }

  if (p.countertop && base.depth > 0) {
    const top = ctx.catalog.get(p.countertop.item)?.sheet;
    if (!top)
      diagnostics.push({
        severity: 'error',
        code: 'CABINET_NO_COUNTERTOP',
        message: `“${p.countertop.item}” is not a sheet in the catalog`,
      });
    else {
      const total = base.length + 2 * p.countertop.endOverhang;
      const depth = Math.min(top.width, base.depth + p.countertop.overhang);
      if (base.depth + p.countertop.overhang > top.width + 0.5)
        diagnostics.push({
          severity: 'warning',
          code: 'CABINET_COUNTERTOP_DEEP',
          message: `The top is ${((base.depth + p.countertop.overhang) / IN).toFixed(1)}" deep but the blank is ${(top.width / IN).toFixed(1)}": it will be short at the front`,
        });
      splitRun(total, top.length, 0).forEach(([a, b], i) => {
        const x0 = a - p.countertop!.endOverhang;
        const x1 = b - p.countertop!.endOverhang;
        parts.push({
          roleKey: `countertop/${i}`,
          catalogItemId: p.countertop!.item,
          transform: {
            position: { x: 0, y: 0, z: baseTop },
            rotation: TRANSFORM_IDENTITY.rotation,
          },
          dims: {
            kind: 'sheet',
            outline: {
              outer: [
                { x: x0, y: -p.countertop!.overhang },
                { x: x1, y: -p.countertop!.overhang },
                { x: x1, y: -p.countertop!.overhang + depth },
                { x: x0, y: -p.countertop!.overhang + depth },
              ],
            },
          },
          layer: 'countertop',
        });
      });
    }
  }
  if (p.pulls)
    base.xs.forEach((x, i) =>
      parts.push({
        roleKey: `pulls/${i}`,
        catalogItemId: p.pulls!,
        transform: { position: { x, y: -6, z: 31 * IN }, rotation: TRANSFORM_IDENTITY.rotation },
        dims: { kind: 'unit' },
        layer: 'cabinets',
      }),
    );
  return { parts, diagnostics };
}

export const cabinetRunDefinition: AssemblyDefinition<CabinetRunParams> = {
  type: 'cabinetRun',
  version: 1,
  paramsSchema: CabinetRunParams as z.ZodType<CabinetRunParams, unknown>,
  migrations: [],
  defaults: () => CabinetRunParams.parse({}),
  generate: generateCabinetRun,
  footprint: (p) => ({
    outer: [
      { x: 0, y: 0 },
      { x: p.length, y: 0 },
      { x: p.length, y: 24 * IN },
      { x: 0, y: 24 * IN },
    ],
  }),
};
