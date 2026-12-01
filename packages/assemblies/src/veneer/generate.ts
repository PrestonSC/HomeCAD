import { TRANSFORM_IDENTITY, type Diagnostic, type PartDims } from '@homecad/core';
import { bounds, intersect, polygonArea, type Polygon } from '@homecad/geometry';
import { z } from 'zod';
import { pavingCells } from '../lib/paving';
import { findSurfaces, inFrame, planePoint, surfaceDependencies } from '../lib/surfaces';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;

/**
 * Brick, block or stone faced onto surfaces (an outside wall, a block basement wall): the units laid in courses from the bottom of
 * each surface, with mortar between. Brick and other full-depth units stand off the wall on an air gap and are held by corrosion-
 * resistant ties (IRC R703.8: one per 2.67 sq ft, at most 32 in apart across and 24 in up) over flashing with weep holes at the
 * bottom (R703.8.6: 33 in apart at most). Thin stone and manufactured stone are adhered over metal lath and a scratch coat instead.
 */
export const VeneerParams = z.object({
  surfaces: z.array(z.string()).default([]),
  unitItem: z.string().default('masonry.brick.modular'),
  pattern: z.enum(['runningBond', 'stack']).default('runningBond'),
  /** Mortar joint, mm. Blank is 3/8 in for brick and 1/2 in for stone. */
  joint: z.number().min(0).nullable().default(null),
  mortarItem: z.string().default('masonry.mortar.type-n'),
  /** `anchored` (brick: ties, air gap, flashing, weeps) or `adhered` (thin stone: lath and scratch coat). Blank picks by unit thickness. */
  mode: z.enum(['auto', 'anchored', 'adhered']).default('auto'),
  /** The air space behind anchored veneer, mm (1 in at least when it is not against sheathing, R703.8.4). */
  airGap: z
    .number()
    .min(0)
    .default(1 * IN),
  tieItem: z.string().default('masonry.tie.corrugated'),
  weepItem: z.string().default('masonry.weep.vent'),
  flashingItem: z.string().default('masonry.flashing.through-wall'),
  lathItem: z.string().default('masonry.lath.metal-2_5lb'),
  color: z.string().optional(),
  colorName: z.string().optional(),
});
export type VeneerParams = z.infer<typeof VeneerParams>;

const bulk = (mm3: number): PartDims => ({ kind: 'bulk', volume: { mode: 'explicit', mm3 } });
const rect = (x: number, y: number, w: number, h: number): Polygon => ({
  outer: [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ],
});
type Quat = { x: number; y: number; z: number; w: number };
const mul = (q: Quat, r: Quat): Quat => ({
  x: q.w * r.x + q.x * r.w + q.y * r.z - q.z * r.y,
  y: q.w * r.y - q.x * r.z + q.y * r.w + q.z * r.x,
  z: q.w * r.z + q.x * r.y - q.y * r.x + q.z * r.w,
  w: q.w * r.w - q.x * r.x - q.y * r.y - q.z * r.z,
});

/** Role keys: `unit/<s>/<cell>`, `cut/<s>/<cell>[.<k>]`, `mortar`, `scratch`, `lath`, `flashing`, with ties and weeps as fastening of the mortar. */
export function generateVeneer(p: VeneerParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const { found, missing } = findSurfaces(p.surfaces, ctx);
  for (const m of missing)
    diagnostics.push({
      severity: 'warning',
      code: 'FINISH_SURFACE_MISSING',
      message: `The surface “${m}” is gone: it has no veneer`,
    });
  const item = ctx.catalog.get(p.unitItem);
  const size = item?.unit?.size;
  if (!size) {
    diagnostics.push({
      severity: 'error',
      code: 'VENEER_NO_ITEM',
      message: `“${p.unitItem}” is not a unit in the catalog`,
    });
    return { parts, diagnostics };
  }
  // flat units (stone veneer) lie like tile: face x by y, thickness z. Brick and block lie on their long side: face x by z, depth y.
  const flat = (item.tags ?? []).includes('veneer') || p.unitItem.includes('stone');
  const faceW = size.x;
  const faceH = flat ? size.y : size.z;
  const depth = flat ? size.z : size.y;
  const adhered = p.mode === 'auto' ? flat || depth <= 2.5 * IN : p.mode === 'adhered';
  const joint = p.joint ?? (flat ? 0.5 * IN : 0.375 * IN);
  let covered = 0;
  let area = 0;
  let baseLength = 0;
  const full = (c: { w: number; h: number }, a: number) => Math.abs(a - c.w * c.h) < 1;
  found.forEach((f, si) => {
    const frame = inFrame(ctx.world, f.world);
    const region = f.surface.outline;
    const b = bounds(region.outer);
    area += f.area;
    baseLength += b.x1 - b.x0;
    const standoff = adhered ? 0 : p.airGap;
    const cells = pavingCells(p.pattern, { length: faceW, width: faceH }, joint, {
      x0: 0,
      y0: 0,
      x1: b.x1 - b.x0,
      y1: b.y1 - b.y0,
    });
    for (const c of cells) {
      const x = b.x0 + c.x;
      const y = b.y0 + c.y;
      const pieces = intersect([rect(x, y, c.w, c.h)], [region]);
      pieces.forEach((piece, k) => {
        const a = polygonArea(piece);
        if (a < 25) return;
        covered += a;
        if (full(c, a)) {
          const centre = { x: x + c.w / 2, y: y + c.h / 2 };
          // brick: stood up so its height is the face's y and its depth the surface normal
          const rotation = flat
            ? frame.rotation
            : mul(frame.rotation, { x: -Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 });
          parts.push({
            roleKey: `unit/${si}/${c.key}`,
            catalogItemId: p.unitItem,
            transform: {
              position: planePoint(frame, centre.x, centre.y, standoff + depth / 2),
              rotation,
            },
            dims: { kind: 'unit' },
            layer: 'finish',
            ...(p.color
              ? {
                  finish: [
                    {
                      catalogItemId: p.unitItem,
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
            catalogItemId: p.unitItem,
            transform: { ...frame, position: planePoint(frame, 0, 0, standoff) },
            dims: {
              kind: 'cutUnit',
              outline: { outer: piece.outer.map((q) => ({ x: q.x, y: q.y })) },
            },
            layer: 'finish',
          });
        }
      });
    }
  });
  if (covered <= 0) return { parts, diagnostics };
  const jointArea = Math.max(0, area - covered);
  const extra: Array<{ catalogItemId: string; pattern: 'count'; value: number }> = [];
  if (adhered) {
    // lath over the wall, a 3/8 in scratch coat, then the stone set in mortar (a bed 1/2 in thick behind each stone)
    parts.push({
      roleKey: 'lath',
      catalogItemId: p.lathItem,
      transform: TRANSFORM_IDENTITY,
      dims: { kind: 'coverage', area },
      layer: 'finish',
    });
    parts.push({
      roleKey: 'scratch',
      catalogItemId: p.mortarItem,
      transform: TRANSFORM_IDENTITY,
      dims: bulk(area * 0.375 * IN + covered * 0.5 * IN + jointArea * depth),
      layer: 'finish',
    });
    // staples or screws hold the lath every 6 in on the studs
    extra.push({
      catalogItemId: 'fastener.nail.common-8d',
      pattern: 'count',
      value: (area / 92_903) * 4,
    });
  } else {
    parts.push({
      roleKey: 'mortar',
      catalogItemId: p.mortarItem,
      transform: TRANSFORM_IDENTITY,
      dims: bulk(jointArea * depth),
      layer: 'finish',
    });
    // IRC R703.8.4: a tie for each 2.67 sq ft (3.5 sq ft with a closer-spaced wire tie), none over 32 in across or 24 in up
    extra.push({
      catalogItemId: p.tieItem,
      pattern: 'count',
      value: Math.ceil(area / (2.67 * 92_903.04)),
    });
    // weep holes at the bottom, no more than 33 in apart (R703.8.6)
    extra.push({
      catalogItemId: p.weepItem,
      pattern: 'count',
      value: Math.ceil(baseLength / (33 * IN)) + 1,
    });
    parts.push({
      roleKey: 'flashing',
      catalogItemId: p.flashingItem,
      transform: TRANSFORM_IDENTITY,
      dims: { kind: 'coverage', area: baseLength * 8 * IN },
      layer: 'finish',
    });
    if (p.airGap < 1 * IN - 1)
      diagnostics.push({
        severity: 'warning',
        code: 'VENEER_AIR_GAP',
        message:
          'Anchored veneer needs an air space of at least 1 in behind it (IRC R703.8.4), or 5/8 in with the space filled with mortar as it is laid',
      });
  }
  const host = parts.find((q) => q.roleKey === 'mortar' || q.roleKey === 'scratch');
  if (host && extra.length)
    parts[parts.indexOf(host)] = { ...host, fastening: { rules: extra } as never };
  return { parts, diagnostics };
}

export const veneerDefinition: AssemblyDefinition<VeneerParams> = {
  type: 'veneer',
  version: 1,
  paramsSchema: VeneerParams as z.ZodType<VeneerParams, unknown>,
  migrations: [],
  defaults: () => VeneerParams.parse({}),
  dependencies: surfaceDependencies,
  generate: generateVeneer,
};
