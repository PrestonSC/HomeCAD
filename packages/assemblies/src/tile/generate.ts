import { TRANSFORM_IDENTITY, type Diagnostic, type PartDims } from '@homecad/core';
import { bounds, intersect, polygonArea, type Polygon } from '@homecad/geometry';
import { z } from 'zod';
import { fillSheets } from '../lib/fill';
import { pavingCells } from '../lib/paving';
import { findSurfaces, inFrame, planePoint, surfaceDependencies } from '../lib/surfaces';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

/**
 * Tile on surfaces (a floor, a shower wall): the tiles laid in a pattern from the bottom left corner of each surface, whole where
 * they fit and cut at the edges and round openings, with thinset under, grout between, and an optional cement-board backer behind.
 */
export const TileParams = z.object({
  surfaces: z.array(z.string()).default([]),
  tileItem: z.string().default('tile.12x12-porcelain'),
  pattern: z.enum(['stack', 'runningBond', 'herringbone90']).default('stack'),
  joint: z.number().min(0).default(3.175),
  /** Where the first tile starts, from the lower left corner of each surface (its own frame). */
  offset: z.object({ x: z.number().default(0), y: z.number().default(0) }).default({ x: 0, y: 0 }),
  thinsetItem: z.string().default('masonry.thinset.mortar'),
  /** Notched trowel: the thinset a square foot takes. Blank picks by tile size (1/2 x 1/2 for 15 in and over, 1/4 x 3/8 for 12 in, else 1/4 x 1/4). */
  trowel: z.enum(['auto', '1/4x1/4', '1/4x3/8', '3/8x3/8', '1/2x1/2']).default('auto'),
  /** Overrides the trowel: the average thickness of the thinset, mm. */
  thinsetThickness: z.number().positive().nullable().default(null),
  /** A barrier between the tile and what is under it: an uncoupling sheet (lets the tile and the floor move apart), a crack-isolation sheet, or none. */
  membrane: z.string().nullable().default(null),
  /** Caulk the edge where the tile meets the wall or tub (a movement joint) instead of grout. */
  movementJoint: z.boolean().default(true),
  /** Seal the grout. */
  sealer: z.boolean().default(false),
  groutItem: z.string().default('tile.grout.sanded'),
  /** A sheet of cement board behind the tile (walls and wet floors), or none. */
  backerItem: z.string().nullable().default(null),
  color: z.string().optional(),
  colorName: z.string().optional(),
});
export type TileParams = z.infer<typeof TileParams>;

const bulk = (mm3: number): PartDims => ({ kind: 'bulk', volume: { mode: 'explicit', mm3 } });
const rect = (x: number, y: number, w: number, h: number): Polygon => ({
  outer: [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ],
});

/**
 * Role keys: `tile/<s>/<cell>` (whole tiles), `cut/<s>/<cell>[.<k>]` (cut tiles), `backer/<s>/<row>/<col>`, `thinset`, `grout`;
 * `<s>` counts the surfaces in the order given.
 */
export function generateTile(p: TileParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const { found, missing } = findSurfaces(p.surfaces, ctx);
  for (const m of missing)
    diagnostics.push({
      severity: 'warning',
      code: 'FINISH_SURFACE_MISSING',
      message: `The surface “${m}” is gone: it is not tiled`,
    });
  const tileItem = ctx.catalog.get(p.tileItem);
  const tile = tileItem?.unit?.size;
  if (!tile) {
    diagnostics.push({
      severity: 'error',
      code: 'TILE_NO_ITEM',
      message: `“${p.tileItem}” is not a tile in the catalog`,
    });
    return { parts, diagnostics };
  }
  let covered = 0;
  found.forEach((f, si) => {
    const frame = inFrame(ctx.world, f.world);
    const region: Polygon = f.surface.outline;
    const b = bounds(region.outer);
    const origin = { x: b.x0 + p.offset.x, y: b.y0 + p.offset.y };
    const cells = pavingCells(p.pattern, { length: tile.x, width: tile.y }, p.joint, {
      x0: b.x0 - origin.x,
      y0: b.y0 - origin.y,
      x1: b.x1 - origin.x,
      y1: b.y1 - origin.y,
    });
    for (const c of cells) {
      const x = origin.x + c.x;
      const y = origin.y + c.y;
      const pieces = intersect([rect(x, y, c.w, c.h)], [region]);
      pieces.forEach((piece, k) => {
        const a = polygonArea(piece);
        if (a < 25) return;
        covered += a;
        if (Math.abs(a - c.w * c.h) < 1) {
          // a whole tile: turned a quarter if the pattern laid it on its end
          const turned = c.w < c.h - 1e-6 !== tile.x < tile.y - 1e-6;
          const centre = { x: x + c.w / 2, y: y + c.h / 2 };
          const half = Math.SQRT1_2;
          parts.push({
            roleKey: `tile/${si}/${c.key}`,
            catalogItemId: p.tileItem,
            transform: {
              position: planePoint(frame, centre.x, centre.y),
              rotation: turned ? composeTurn(frame.rotation, half) : frame.rotation,
            },
            dims: { kind: 'unit' },
            layer: 'finish',
            ...(p.color
              ? {
                  finish: [
                    {
                      catalogItemId: p.tileItem,
                      color: p.color,
                      ...(p.colorName ? { colorName: p.colorName } : {}),
                    },
                  ],
                }
              : {}),
          });
        } else {
          parts.push({
            roleKey: `cut/${si}/${c.key}${pieces.length > 1 ? `.${k}` : ''}`,
            catalogItemId: p.tileItem,
            transform: frame,
            dims: {
              kind: 'cutUnit',
              outline: { outer: piece.outer.map((q) => ({ x: q.x, y: q.y })) },
            },
            layer: 'finish',
          });
        }
      });
    }
    if (p.backerItem) {
      const sheet = ctx.catalog.get(p.backerItem)?.sheet;
      if (sheet)
        for (const c of fillSheets(
          region,
          { width: sheet.width, length: sheet.length },
          { stagger: true, origin: { x: b.x0, y: b.y0 } },
        )) {
          parts.push({
            roleKey: `backer/${si}/${c.row}/${c.col}`,
            catalogItemId: p.backerItem,
            transform: { ...frame, position: planePoint(frame, 0, 0, -sheet.thickness) },
            dims: {
              kind: 'sheet',
              outline: {
                outer: c.outline.outer.map((q) => ({ x: q.x, y: q.y })),
                ...(c.outline.holes
                  ? { holes: c.outline.holes.map((h) => h.map((q) => ({ x: q.x, y: q.y }))) }
                  : {}),
              },
            },
            layer: 'backer',
            // screws every 8 in and mesh tape along the seams (about half each sheet's edge)
            fastening: {
              rules: [
                {
                  catalogItemId: 'fastener.screw.cement-board-1_25in',
                  pattern: 'perSqFt',
                  value: 1.1,
                },
                { catalogItemId: 'tile.mesh-tape', pattern: 'perInch', value: 0.5 / 12 },
              ],
            } as never,
          });
        }
    }
  });
  if (covered > 0) {
    const surfaceArea = found.reduce((s, f) => s + f.area, 0);
    const big = Math.max(tile.x, tile.y) >= 14.5 * 25.4;
    const trowel =
      p.trowel !== 'auto'
        ? p.trowel
        : big
          ? '1/2x1/2'
          : Math.max(tile.x, tile.y) >= 11.5 * 25.4
            ? '1/4x3/8'
            : '1/4x1/4';
    // square feet a 50 lb bag covers, by trowel (manufacturers: 95, 80, 60, 40); large tile is back-buttered, which takes about a third more
    const perBag = ({ '1/4x1/4': 95, '1/4x3/8': 80, '3/8x3/8': 60, '1/2x1/2': 40 } as const)[
      trowel
    ];
    const thinsetItem = ctx.catalog.get(p.thinsetItem);
    const bagVolume = thinsetItem?.variants?.[0]?.yield?.volume ?? 15_574_265;
    const thickness = p.thinsetThickness ?? bagVolume / (perBag * 92_903.04);
    const back = big ? 1.3 : 1;
    // thinset is spread over the whole surface (and once more under a membrane that is bonded to the floor)
    const layers = p.membrane && p.membrane.includes('uncoupling') ? 2 : 1;
    parts.push({
      roleKey: 'thinset',
      catalogItemId: p.thinsetItem,
      transform: TRANSFORM_IDENTITY,
      dims: bulk(surfaceArea * thickness * back * layers),
      layer: 'finish',
    });
    if (p.membrane) {
      parts.push({
        roleKey: 'membrane',
        catalogItemId: p.membrane,
        transform: TRANSFORM_IDENTITY,
        dims: { kind: 'coverage', area: surfaceArea },
        layer: 'finish',
      });
    }
    const jointArea = Math.max(0, surfaceArea - covered);
    if (jointArea > 0 && p.joint > 0) {
      parts.push({
        roleKey: 'grout',
        catalogItemId: p.groutItem,
        transform: TRANSFORM_IDENTITY,
        dims: bulk(jointArea * tile.z),
        layer: 'finish',
      });
      const sanded = p.groutItem.includes('sanded') && !p.groutItem.includes('unsanded');
      if (sanded && p.joint < 3.175)
        diagnostics.push({
          severity: 'warning',
          code: 'TILE_GROUT_SANDED_NARROW',
          message:
            'Sanded grout is for joints 1/8 in and wider: use unsanded grout in a joint this narrow',
        });
      if (!sanded && p.joint >= 6.35)
        diagnostics.push({
          severity: 'warning',
          code: 'TILE_GROUT_UNSANDED_WIDE',
          message: 'Unsanded grout shrinks and cracks in joints 1/4 in and wider: use sanded grout',
        });
    }
    // what holds the tile apart and level, and the movement joint round the edge
    const tiles = parts.filter(
      (q) => q.roleKey.startsWith('tile/') || q.roleKey.startsWith('cut/'),
    ).length;
    const spacer =
      p.joint >= 4.7 ? 'tile.spacer.3_16' : p.joint >= 2.4 ? 'tile.spacer.1_8' : 'tile.spacer.1_16';
    const extra: Array<{ catalogItemId: string; pattern: 'count'; value: number }> = [
      { catalogItemId: spacer, pattern: 'count', value: tiles * 2 },
    ];
    if (big)
      extra.push({ catalogItemId: 'tile.leveling-clips', pattern: 'count', value: tiles * 3 });
    if (p.movementJoint) {
      let edge = 0;
      for (const f of found)
        f.surface.outline.outer.forEach((q, i, ring) => {
          const n = ring[(i + 1) % ring.length]!;
          edge += Math.hypot(n.x - q.x, n.y - q.y);
        });
      // a 10 oz tube fills about 25 ft of a 1/4 in joint
      extra.push({ catalogItemId: 'tile.caulk.silicone', pattern: 'count', value: edge / 7620 });
      extra.push({ catalogItemId: 'tile.backer-rod', pattern: 'count', value: edge / 6096 });
    }
    if (p.sealer)
      extra.push({
        catalogItemId: 'tile.sealer',
        pattern: 'count',
        value: surfaceArea / (92_903 * 100),
      });
    parts[parts.findIndex((q) => q.roleKey === 'thinset')] = {
      ...parts.find((q) => q.roleKey === 'thinset')!,
      fastening: { rules: extra } as never,
    };
  }
  return { parts, diagnostics };
}

/** The frame's turn followed by a quarter turn about its own normal. */
type Quat = { x: number; y: number; z: number; w: number };
function composeTurn(q: Quat, s: number): Quat {
  // (q) · (rotation about z by 90°): w = s, z = s
  const r = { x: 0, y: 0, z: s, w: s };
  return {
    x: q.w * r.x + q.x * r.w + q.y * r.z - q.z * r.y,
    y: q.w * r.y - q.x * r.z + q.y * r.w + q.z * r.x,
    z: q.w * r.z + q.x * r.y - q.y * r.x + q.z * r.w,
    w: q.w * r.w - q.x * r.x - q.y * r.y - q.z * r.z,
  };
}

export const tileDefinition: AssemblyDefinition<TileParams> = {
  type: 'tile',
  version: 1,
  paramsSchema: TileParams as z.ZodType<TileParams, unknown>,
  migrations: [],
  defaults: () => TileParams.parse({}),
  dependencies: surfaceDependencies,
  generate: generateTile,
};
