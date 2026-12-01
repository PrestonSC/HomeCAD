import { TRANSFORM_IDENTITY, type Diagnostic } from '@homecad/core';
import { z } from 'zod';
import { bounds, intersect, offsetPolygons, polygonArea, type Polygon } from '@homecad/geometry';
import { pavingCells } from '../lib/paving';
import { findSurfaces, inFrame, planePoint, surfaceDependencies } from '../lib/surfaces';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

/**
 * Floor covering on floor surfaces. A plank product (a catalog unit: hardwood, laminate, vinyl plank, tile-look plank) is laid as drawn boards
 * in a pattern (random stagger, running bond, stack or herringbone), whole where they fit and cut at the walls, with an expansion gap round the
 * edge; a roll or sheet product (carpet, sheet vinyl, linoleum) is drawn as one slab and bought by the roll. Under it goes an underlayment or
 * vapor barrier by the installation (`nail`: cleat nails over rosin paper or felt; `staple`; `glue`: adhesive by the gallon; `float`: click-lock
 * over foam), and transition strips at doorways. Carpet gets a pad and tack strip.
 */
export const FlooringParams = z.object({
  surfaces: z.array(z.string()).default([]),
  product: z.string().default('flooring.lvp.oak-7x48'),
  /** Plank layout. */
  pattern: z.enum(['random', 'runningBond', 'stack', 'herringbone90']).default('random'),
  /** Boards run along the surface's x (0) or its y (90). */
  direction: z.union([z.literal(0), z.literal(90)]).default(0),
  /** Where the first board starts, from the lower left of each surface. */
  offset: z.object({ x: z.number().default(0), y: z.number().default(0) }).default({ x: 0, y: 0 }),
  /** Gap left round the edge for the floor to move (3/8 in; 3/4 in for solid hardwood). */
  expansionGap: z.number().min(0).default(9.525),
  /** How it is fixed: blank takes what the product wants. */
  installation: z.enum(['auto', 'float', 'nail', 'staple', 'glue']).default('auto'),
  /** Underlayment or paper under it: `auto` picks by the installation, `null` for none. */
  underlayment: z.string().nullable().default('auto'),
  vaporBarrier: z.string().nullable().default(null),
  /** Transition strips at doorways: one length each. */
  transitions: z
    .object({
      item: z.string().default('flooring.transition.reducer'),
      lengths: z.array(z.number().positive()).default([]),
      width: z.number().positive().default(50.8),
    })
    .default({ item: 'flooring.transition.reducer', lengths: [], width: 50.8 }),
  color: z.string().optional(),
  colorName: z.string().optional(),
});
export type FlooringParams = z.infer<typeof FlooringParams>;

/** How a product is installed unless told otherwise. */
function installationOf(
  tags: readonly string[],
  told: FlooringParams['installation'],
): Exclude<FlooringParams['installation'], 'auto'> {
  if (told !== 'auto') return told;
  if (tags.includes('solid')) return 'nail';
  if (tags.includes('glue')) return 'glue';
  return 'float';
}

const rect = (x: number, y: number, w: number, h: number): Polygon => ({
  outer: [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ],
});

/**
 * Role keys: `plank/<s>/<cell>` (whole boards), `cut/<s>/<cell>` (cut ones), `floor` (a sheet or roll product), `underlayment`, `vapor`, `adhesive`,
 * `pad`, `tack`, `transition/<i>`.
 */
export function generateFlooring(p: FlooringParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const { found, missing } = findSurfaces(p.surfaces, ctx);
  for (const m of missing)
    diagnostics.push({
      severity: 'warning',
      code: 'FINISH_SURFACE_MISSING',
      message: `The surface “${m}” is gone: it is not floored`,
    });
  const notFloor = found.filter((f) => f.surface.kind !== 'floor');
  if (notFloor.length > 0)
    diagnostics.push({
      severity: 'warning',
      code: 'FLOORING_NOT_A_FLOOR',
      message: `${notFloor.length} of the surfaces is not a floor (flooring goes on floor tops)`,
    });
  const area = found.reduce((s, f) => s + f.area, 0);
  if (area <= 0) return { parts, diagnostics };
  const item = ctx.catalog.get(p.product);
  if (!item) {
    diagnostics.push({
      severity: 'error',
      code: 'FLOORING_NO_ITEM',
      message: `“${p.product}” is not in the catalog`,
    });
    return { parts, diagnostics };
  }
  const tags = item.tags ?? [];
  const how = installationOf(tags, p.installation);
  const tint = p.color
    ? [
        {
          catalogItemId: p.product,
          color: p.color,
          ...(p.colorName ? { colorName: p.colorName } : {}),
        },
      ]
    : undefined;
  const cover = (
    key: string,
    itemId: string,
    a: number,
    extra: Partial<GeneratedPart> = {},
  ): void => {
    parts.push({
      roleKey: key,
      catalogItemId: itemId,
      transform: TRANSFORM_IDENTITY,
      dims: { kind: 'coverage', area: a },
      layer: 'finish',
      ...extra,
    });
  };

  const plank = item.kind === 'unit' ? item.unit?.size : undefined;
  if (plank) {
    const fix =
      how === 'nail'
        ? {
            catalogItemId: 'fastener.nail.flooring-cleat-2in',
            pattern: 'perSqFt' as const,
            value: 1.3,
          }
        : how === 'staple'
          ? {
              catalogItemId: 'fastener.staple.flooring-1_5in',
              pattern: 'perSqFt' as const,
              value: 1.3,
            }
          : null;
    found.forEach((f, si) => {
      const frame = inFrame(ctx.world, f.world);
      const region0: Polygon = f.surface.outline;
      const shrunk = p.expansionGap > 0 ? offsetPolygons([region0], -p.expansionGap)[0] : region0;
      const region: Polygon = shrunk ?? region0;
      const b = bounds(region0.outer);
      const origin = { x: b.x0 + p.offset.x, y: b.y0 + p.offset.y };
      const swap = p.direction === 90;
      const view = {
        x0: b.x0 - origin.x,
        y0: b.y0 - origin.y,
        x1: b.x1 - origin.x,
        y1: b.y1 - origin.y,
      };
      const cells = pavingCells(
        p.pattern,
        { length: plank.x, width: plank.y },
        0,
        swap ? { x0: view.y0, y0: view.x0, x1: view.y1, y1: view.x1 } : view,
      );
      for (const c0 of cells) {
        const c = swap ? { ...c0, x: c0.y, y: c0.x, w: c0.h, h: c0.w } : c0;
        const x = origin.x + c.x;
        const y = origin.y + c.y;
        const pieces = intersect([rect(x, y, c.w, c.h)], [region]);
        pieces.forEach((piece, k) => {
          const a = polygonArea(piece);
          if (a < 100) return;
          const key = `${c0.key}${pieces.length > 1 ? `.${k}` : ''}`;
          if (Math.abs(a - c.w * c.h) < 1) {
            const turned = c.w < c.h - 1e-6 !== plank.x < plank.y - 1e-6;
            parts.push({
              roleKey: `plank/${si}/${key}`,
              catalogItemId: p.product,
              transform: {
                position: planePoint(frame, x + c.w / 2, y + c.h / 2),
                rotation: turned ? composeTurn(frame.rotation, Math.SQRT1_2) : frame.rotation,
              },
              dims: { kind: 'unit' },
              layer: 'finish',
              ...(tint ? { finish: tint } : {}),
              ...(fix ? { fastening: { rules: [fix] } as never } : {}),
            });
          } else {
            parts.push({
              roleKey: `cut/${si}/${key}`,
              catalogItemId: p.product,
              transform: frame,
              dims: {
                kind: 'cutUnit',
                outline: { outer: piece.outer.map((q) => ({ x: q.x, y: q.y })) },
              },
              layer: 'finish',
              ...(tint ? { finish: tint } : {}),
              ...(fix ? { fastening: { rules: [fix] } as never } : {}),
            });
          }
        });
      }
    });
  } else {
    // a roll or sheet: drawn as one slab, bought by the roll
    let edge = 0;
    found.forEach((f, si) => {
      const frame = inFrame(ctx.world, f.world);
      f.surface.outline.outer.forEach((q, i, ring) => {
        const n = ring[(i + 1) % ring.length]!;
        edge += Math.hypot(n.x - q.x, n.y - q.y);
      });
      parts.push({
        roleKey: `display/slab/${si}`,
        catalogItemId: tags.includes('carpet') ? 'display.mat.fabric' : 'display.mat.satin',
        transform: frame,
        dims: {
          kind: 'sheet',
          outline: {
            outer: f.surface.outline.outer.map((q) => ({ x: q.x, y: q.y })),
            ...(f.surface.outline.holes
              ? { holes: f.surface.outline.holes.map((h) => h.map((q) => ({ x: q.x, y: q.y }))) }
              : {}),
          },
          thicknessOverride: tags.includes('carpet') ? 14 : 3,
        },
        layer: 'finish',
        finish: [
          { catalogItemId: p.product, color: p.color ?? item.appearance?.color ?? '#a89f91' },
        ],
      });
    });
    cover(
      'floor',
      p.product,
      area,
      tags.includes('carpet')
        ? {
            // tack strip round the walls, in 4 ft strips
            fastening: {
              rules: [
                {
                  catalogItemId: 'flooring.tack-strip',
                  pattern: 'count' as const,
                  value: Math.ceil(edge / 1219.2),
                },
                {
                  catalogItemId: 'flooring.seam-tape',
                  pattern: 'count' as const,
                  value: Math.ceil(area / 13.9e6),
                },
              ],
            } as never,
          }
        : {},
    );
    if (tags.includes('carpet')) cover('pad', 'flooring.carpet.pad-8lb', area);
  }

  // what goes under it
  const under =
    p.underlayment === 'auto'
      ? how === 'nail' || how === 'staple'
        ? 'flooring.underlayment.rosin-paper'
        : how === 'float' && !tags.includes('carpet') && !tags.includes('spc')
          ? 'flooring.underlayment.foam-3mm'
          : null
      : p.underlayment;
  if (under && !tags.includes('carpet')) cover('underlayment', under, area);
  if (p.vaporBarrier) cover('vapor', p.vaporBarrier, area);
  if (how === 'glue')
    cover(
      'adhesive',
      tags.includes('solid') || tags.includes('engineered')
        ? 'flooring.adhesive.urethane'
        : 'flooring.adhesive.vinyl',
      area,
    );
  if (tags.includes('solid') && how === 'float')
    diagnostics.push({
      severity: 'warning',
      code: 'FLOORING_SOLID_FLOATING',
      message: 'Solid hardwood is nailed or stapled down: it cannot float',
    });
  if (p.expansionGap < 9 && plank)
    diagnostics.push({
      severity: 'info',
      code: 'FLOORING_GAP',
      message:
        'Leave 3/8 in (3/4 in for solid hardwood) between the floor and the walls so it can move',
    });
  p.transitions.lengths.forEach((len, i) =>
    cover(`transition/${i}`, p.transitions.item, len * p.transitions.width),
  );
  return { parts, diagnostics };
}

/** The frame's turn followed by a quarter turn about its own normal. */
type Quat = { x: number; y: number; z: number; w: number };
function composeTurn(q: Quat, s: number): Quat {
  const r = { x: 0, y: 0, z: s, w: s };
  return {
    x: q.w * r.x + q.x * r.w + q.y * r.z - q.z * r.y,
    y: q.w * r.y - q.x * r.z + q.y * r.w + q.z * r.x,
    z: q.w * r.z + q.x * r.y - q.y * r.x + q.z * r.w,
    w: q.w * r.w - q.x * r.x - q.y * r.y - q.z * r.z,
  };
}

export const flooringDefinition: AssemblyDefinition<FlooringParams> = {
  type: 'flooring',
  version: 1,
  paramsSchema: FlooringParams as z.ZodType<FlooringParams, unknown>,
  migrations: [],
  defaults: () => FlooringParams.parse({}),
  dependencies: surfaceDependencies,
  generate: generateFlooring,
};
