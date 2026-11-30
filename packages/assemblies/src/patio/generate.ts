import { displayLayer } from '../lib/display';
import { TRANSFORM_IDENTITY, type Diagnostic, type PartDims } from '@homecad/core';
import { bounds, intersect, offsetPolygons, polygonArea, type Polygon } from '@homecad/geometry';
import { z } from 'zod';
import { placeLinear } from '../lib/layout';
import { pavingCells, type PavingPattern } from '../lib/paving';
import { longestStock, splitRun } from '../lib/stock';
import { SlabParams } from '../slab/params';
import { generateSlab } from '../slab/generate';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;
const Pt = z.object({ x: z.number(), y: z.number() });
const Polygon2 = z.object({
  outer: z.array(Pt).min(3),
  holes: z.array(z.array(Pt).min(3)).optional(),
});

/** A patio, walkway or paved pad. Frame: z = 0 is the top of the paving; everything else lies below it. */
export const PatioParams = z.object({
  outline: Polygon2,
  surface: z
    .discriminatedUnion('kind', [
      z.object({
        kind: z.literal('pavers'),
        item: z.string().default('masonry.paver.holland-4x8'),
        pattern: z
          .enum(['runningBond', 'stack', 'herringbone90', 'herringbone45', 'basketweave', 'random'])
          .default('runningBond'),
        jointWidth: z.number().min(0).default(3.175),
        /** Turns the whole pattern. */
        patternAngle: z.number().default(0),
        patternOrigin: Pt.optional(),
        /** Rows of border pavers round a rectangular patio (laid end to end). */
        border: z
          .object({ item: z.string().optional(), rows: z.number().int().min(1).max(3) })
          .optional(),
      }),
      z.object({ kind: z.literal('slab'), slab: z.record(z.string(), z.unknown()).default({}) }),
    ])
    .default({
      kind: 'pavers',
      item: 'masonry.paver.holland-4x8',
      pattern: 'runningBond',
      jointWidth: 3.175,
      patternAngle: 0,
    }),
  /** Compacted layers, top first. */
  base: z.array(z.object({ item: z.string(), thickness: z.number().positive() })).default([
    { item: 'aggregate.sand.paver', thickness: 1 * IN },
    { item: 'aggregate.base.paver', thickness: 4 * IN },
  ]),
  /** Loose material needed per unit of compacted volume. */
  compaction: z.number().min(1).default(1.2),
  geotextile: z.string().nullable().default('aggregate.geotextile.nonwoven'),
  edgeRestraint: z
    .object({
      item: z.string().default('hardware.edge-restraint.paver'),
      spikeItem: z.string().default('hardware.paver.edge-spike-10in'),
      spikeSpacing: z
        .number()
        .positive()
        .default(12 * IN),
    })
    .nullable()
    .default({
      item: 'hardware.edge-restraint.paver',
      spikeItem: 'hardware.paver.edge-spike-10in',
      spikeSpacing: 12 * IN,
    }),
  jointSand: z.string().nullable().default('masonry.sand.polymeric'),
});
export type PatioParams = z.infer<typeof PatioParams>;

const rot = (p: { x: number; y: number }, a: number) => ({
  x: p.x * Math.cos(a) - p.y * Math.sin(a),
  y: p.x * Math.sin(a) + p.y * Math.cos(a),
});
const bulk = (mm3: number): PartDims => ({ kind: 'bulk', volume: { mode: 'explicit', mm3 } });

/**
 * Role keys: `pavers/<cell>` (whole pavers), `pavers/cut/<cell>` (clipped to the outline), `border/<row>/<edge>/<i>`, `base/<i>`,
 * `geotextile`, `edge/<edge>/<i>`, `spikes/<edge>/<k>`, `jointSand`; a slab surface gives the slab's keys under `slab/`.
 */
export function generatePatio(p: PatioParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const region: Polygon = p.outline;
  const area = polygonArea(region);
  const pavers = p.surface.kind === 'pavers' ? p.surface : undefined;
  const unitItem = pavers ? ctx.catalog.get(pavers.item) : undefined;
  const size = unitItem?.unit?.size;
  const thick = pavers ? (size?.z ?? 60) : 0;

  let field: Polygon[] = [region];
  if (pavers) {
    if (!size) {
      diagnostics.push({
        severity: 'error',
        code: 'PATIO_NO_UNIT',
        message: `${pavers.item} is not a paver with a size`,
      });
    } else {
      const L = Math.max(size.x, size.y);
      const W = Math.min(size.x, size.y);
      const j = pavers.jointWidth;
      if (
        (pavers.pattern.startsWith('herringbone') || pavers.pattern === 'basketweave') &&
        Math.abs(L - (2 * W + j)) > 2
      )
        diagnostics.push({
          severity: 'warning',
          code: 'PATIO_PATTERN_RATIO',
          message: `This pattern needs pavers twice as long as wide (plus a joint); ${pavers.item} is not, so the pattern will have gaps`,
        });
      const b = bounds(region.outer);
      const rect =
        region.outer.length === 4 &&
        region.outer.every(
          (q) =>
            (Math.abs(q.x - b.x0) < 1 || Math.abs(q.x - b.x1) < 1) &&
            (Math.abs(q.y - b.y0) < 1 || Math.abs(q.y - b.y1) < 1),
        );
      if (pavers.border) {
        if (!rect)
          diagnostics.push({
            severity: 'warning',
            code: 'PATIO_BORDER_RECT',
            message: 'A border course needs a rectangular patio: it was left out',
          });
        else {
          const bItem = pavers.border.item ?? pavers.item;
          const bs = ctx.catalog.get(bItem)?.unit?.size ?? size;
          const bl = Math.max(bs.x, bs.y);
          const bw = Math.min(bs.x, bs.y);
          const edges: Array<[number, 'h' | 'v', number, number, number]> = [];
          for (let row = 0; row < pavers.border.rows; row++) {
            const inset = row * (bw + j) + bw / 2;
            edges.push([row, 'h', b.y0 + inset, b.x0, b.x1], [row, 'h', b.y1 - inset, b.x0, b.x1]);
            edges.push(
              [row, 'v', b.x0 + inset, b.y0 + (row + 1) * (bw + j), b.y1 - (row + 1) * (bw + j)],
              [row, 'v', b.x1 - inset, b.y0 + (row + 1) * (bw + j), b.y1 - (row + 1) * (bw + j)],
            );
          }
          edges.forEach(([row, dir, pos, from, to], e) => {
            const n = Math.max(0, Math.floor((to - from + j) / (bl + j)));
            const used = n * (bl + j) - j;
            const start = from + (to - from - used) / 2;
            for (let i = 0; i < n; i++) {
              const c = start + bl / 2 + i * (bl + j);
              const x = dir === 'h' ? c : pos;
              const y = dir === 'h' ? pos : c;
              parts.push({
                roleKey: `border/${row}/${e}/${i}`,
                catalogItemId: bItem,
                transform: {
                  position: { x, y, z: -thick },
                  rotation:
                    dir === 'h'
                      ? TRANSFORM_IDENTITY.rotation
                      : placeLinear({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }).transform.rotation,
                },
                dims: { kind: 'unit' },
                layer: 'finish',
              });
            }
          });
          const inset = pavers.border.rows * (bw + j);
          field = offsetPolygons([region], -inset);
        }
      }

      // the field: pavers in the pattern's frame, turned to the patio's
      const angle = pavers.patternAngle + (pavers.pattern === 'herringbone45' ? Math.PI / 4 : 0);
      const origin = pavers.patternOrigin ?? { x: b.x0, y: b.y0 };
      const local = (pt: { x: number; y: number }) =>
        rot({ x: pt.x - origin.x, y: pt.y - origin.y }, -angle);
      const world = (pt: { x: number; y: number }) => {
        const r = rot(pt, angle);
        return { x: r.x + origin.x, y: r.y + origin.y };
      };
      const lb = bounds(region.outer.map(local));
      const cells = pavingCells(pavers.pattern as PavingPattern, { length: L, width: W }, j, lb);
      const unitArea = L * W;
      const rotation = placeLinear(
        { x: 0, y: 0, z: 0 },
        { x: Math.cos(angle), y: Math.sin(angle), z: 0 },
      ).transform.rotation;
      let whole = 0;
      for (const cell of cells) {
        const ring = [
          { x: cell.x, y: cell.y },
          { x: cell.x + cell.w, y: cell.y },
          { x: cell.x + cell.w, y: cell.y + cell.h },
          { x: cell.x, y: cell.y + cell.h },
        ].map(world);
        const poly: Polygon = { outer: ring };
        const hits = intersect([poly], field);
        if (hits.length === 0) continue;
        const inside = hits.reduce((s, h) => s + polygonArea(h), 0);
        if (inside < unitArea * 0.02) continue;
        if (Math.abs(inside - unitArea) < 1) {
          const c = world({ x: cell.x + cell.w / 2, y: cell.y + cell.h / 2 });
          // a unit's long side lies along x in its own frame: turn it to match the cell
          const turn = cell.w >= cell.h ? angle : angle + Math.PI / 2;
          parts.push({
            roleKey: `pavers/${cell.key}`,
            catalogItemId: pavers.item,
            transform: {
              position: { x: c.x, y: c.y, z: -thick },
              rotation: zRotation(turn, size.x >= size.y),
            },
            dims: { kind: 'unit' },
            layer: 'finish',
          });
          whole++;
        } else
          hits.forEach((h, i) => {
            if (polygonArea(h) < unitArea * 0.02) return;
            parts.push({
              roleKey: `pavers/cut/${cell.key}${hits.length > 1 ? `.${i}` : ''}`,
              catalogItemId: pavers.item,
              transform: {
                position: { x: 0, y: 0, z: -thick },
                rotation: TRANSFORM_IDENTITY.rotation,
              },
              dims: {
                kind: 'cutUnit',
                outline: { outer: h.outer.map((q) => ({ x: q.x, y: q.y })) },
              },
              layer: 'finish',
            });
          });
      }
      void rotation;
      if (whole === 0 && cells.length > 0)
        diagnostics.push({
          severity: 'info',
          code: 'PATIO_ALL_CUT',
          message: 'Every paver is cut: the patio is smaller than one paver',
        });
      if (p.jointSand) {
        const frac = 1 - unitArea / ((L + j) * (W + j));
        parts.push({
          roleKey: 'jointSand',
          catalogItemId: p.jointSand,
          transform: { position: { x: 0, y: 0, z: -thick }, rotation: TRANSFORM_IDENTITY.rotation },
          dims: bulk(area * thick * Math.max(0, frac)),
          layer: 'finish',
        });
      }
    }
  } else if (p.surface.kind === 'slab') {
    const slab = SlabParams.parse({ ...p.surface.slab, outline: p.outline });
    for (const sp of generateSlab(slab, ctx).parts)
      parts.push({ ...sp, roleKey: `slab/${sp.roleKey}` });
  }

  // base layers under the surface (a slab brings its own)
  if (pavers) {
    let z = -thick;
    p.base.forEach((layer, i) => {
      z -= layer.thickness;
      parts.push({
        roleKey: `base/${i}`,
        catalogItemId: layer.item,
        transform: { position: { x: 0, y: 0, z }, rotation: TRANSFORM_IDENTITY.rotation },
        dims: bulk(area * layer.thickness * p.compaction),
        layer: 'base',
      });
      parts.push(displayLayer(`base/${i}`, 'gravel', p.outline, z, layer.thickness, 'base'));
    });
    if (p.geotextile)
      parts.push({
        roleKey: 'geotextile',
        catalogItemId: p.geotextile,
        transform: { position: { x: 0, y: 0, z }, rotation: TRANSFORM_IDENTITY.rotation },
        dims: { kind: 'coverage', area },
        layer: 'base',
      });
  }

  if (p.edgeRestraint && pavers && ctx.lod !== 'massing') {
    const ring = p.outline.outer;
    const max = longestStock(ctx.catalog.get(p.edgeRestraint.item));
    const sign =
      ring.reduce(
        (s, a, i) =>
          s + (a.x * ring[(i + 1) % ring.length]!.y - ring[(i + 1) % ring.length]!.x * a.y),
        0,
      ) >= 0
        ? 1
        : -1;
    ring.forEach((a, e) => {
      const b = ring[(e + 1) % ring.length]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1) return;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      const nx = uy * sign;
      const ny = -ux * sign;
      const off = 25.4;
      splitRun(len, max, 0).forEach(([s, t], i) => {
        const z = -thick / 2;
        parts.push({
          roleKey: `edge/${e}/${i}`,
          catalogItemId: p.edgeRestraint!.item,
          transform: placeLinear(
            { x: a.x + ux * s + nx * off, y: a.y + uy * s + ny * off, z },
            { x: a.x + ux * t + nx * off, y: a.y + uy * t + ny * off, z },
            { roll: Math.PI / 2 },
          ).transform,
          dims: { kind: 'linear', length: t - s },
          layer: 'base',
        });
      });
      const spikes = Math.max(2, Math.ceil(len / p.edgeRestraint!.spikeSpacing) + 1);
      for (let k = 0; k < spikes; k++) {
        const t = (len * k) / (spikes - 1);
        parts.push({
          roleKey: `spikes/${e}/${k}`,
          catalogItemId: p.edgeRestraint!.spikeItem,
          transform: {
            position: { x: a.x + ux * t + nx * off, y: a.y + uy * t + ny * off, z: -thick - 50 },
            rotation: TRANSFORM_IDENTITY.rotation,
          },
          dims: { kind: 'unit' },
          layer: 'base',
        });
      }
    });
  }
  return { parts, diagnostics };
}

/** A rotation about z by `angle`; `lengthAlongX` says whether the unit's long side already lies along x in its own frame. */
function zRotation(
  angle: number,
  lengthAlongX: boolean,
): { x: number; y: number; z: number; w: number } {
  const a = lengthAlongX ? angle : angle - Math.PI / 2;
  return { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) };
}

export const patioDefinition: AssemblyDefinition<PatioParams> = {
  type: 'patio',
  version: 1,
  paramsSchema: PatioParams as z.ZodType<PatioParams, unknown>,
  migrations: [],
  defaults: () =>
    PatioParams.parse({
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 3657.6, y: 0 },
          { x: 3657.6, y: 3657.6 },
          { x: 0, y: 3657.6 },
        ],
      },
    }),
  generate: generatePatio,
  footprint: (p) => p.outline,
};
