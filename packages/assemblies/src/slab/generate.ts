import { displayLayer } from '../lib/display';
import { TRANSFORM_IDENTITY, type PartDims } from '@homecad/core';
import { offsetPolygons, polygonArea, type Polygon } from '@homecad/geometry';
import type { z } from 'zod';
import { boardRuns, fillSheets } from '../lib/fill';
import { placeLinear } from '../lib/layout';
import { longestStock, profileSize, splitRun } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';
import { SlabParams } from './params';

const at = (x: number, y: number, z: number) => ({
  position: { x, y, z },
  rotation: TRANSFORM_IDENTITY.rotation,
});
const bulk = (mm3: number): PartDims => ({ kind: 'bulk', volume: { mode: 'explicit', mm3 } });

/**
 * Role keys: `concrete`, `base/<i>`, `vapor`, `mesh/sheet/<r>/<c>`, `rebar/<x|y>/<row>/<piece>`, `chairs/<ix>/<iy>`,
 * `forms/<edge>/<piece>`, `stakes/<edge>/<k>`.
 */
export function generateSlab(p: SlabParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const region: Polygon = p.outline;
  const area = polygonArea(region);
  const ring = p.outline.outer;
  const perimeter = ring.reduce((s, a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    return s + Math.hypot(b.x - a.x, b.y - a.y);
  }, 0);

  let volume = area * p.thickness;
  if (p.thickenedEdge)
    volume += perimeter * p.thickenedEdge.width * Math.max(0, p.thickenedEdge.depth - p.thickness);
  parts.push({
    roleKey: 'concrete',
    catalogItemId: p.concreteItem,
    transform: at(0, 0, -p.thickness),
    dims: bulk(volume),
    layer: 'concrete',
  });
  parts.push(
    displayLayer('concrete', 'concrete', p.outline, -p.thickness, p.thickness, 'concrete'),
  );

  let z = -p.thickness;
  p.base.forEach((layer, i) => {
    z -= layer.thickness;
    parts.push({
      roleKey: `base/${i}`,
      catalogItemId: layer.item,
      transform: at(0, 0, z),
      dims: bulk(area * layer.thickness),
      layer: 'base',
    });
    parts.push(displayLayer(`base/${i}`, 'gravel', p.outline, z, layer.thickness, 'base'));
  });
  if (p.vaporBarrier)
    parts.push({
      roleKey: 'vapor',
      catalogItemId: p.vaporBarrier,
      transform: at(0, 0, -p.thickness),
      dims: { kind: 'coverage', area },
      layer: 'base',
    });

  const detail = ctx.lod !== 'massing' && ctx.mode === 'full';
  const rein = p.reinforcement;
  if (detail && rein.kind !== 'none') {
    const inner = offsetPolygons([region], -rein.cover)[0];
    const reinZ = -p.thickness / 2;
    if (inner && rein.kind === 'mesh') {
      const item = rein.item ?? 'sheet.wiremesh.6x6-w1_4';
      const size = ctx.catalog.get(item)?.sheet;
      if (size)
        for (const c of fillSheets(inner, { width: size.width, length: size.length })) {
          parts.push({
            roleKey: `mesh/sheet/${c.row}/${c.col}`,
            catalogItemId: item,
            transform: at(0, 0, reinZ),
            dims: {
              kind: 'sheet',
              outline: { outer: c.outline.outer.map((q) => ({ x: q.x, y: q.y })) },
            },
            layer: 'reinforcement',
          });
        }
    } else if (inner && rein.kind === 'rebarGrid') {
      const item = rein.item ?? 'concrete.rebar.4';
      const max = longestStock(ctx.catalog.get(item), 6096);
      const dia = profileSize(ctx.catalog.get(item))[0];
      for (const [dir, angle] of [
        ['x', 0],
        ['y', Math.PI / 2],
      ] as const)
        for (const run of boardRuns(inner, { width: rein.spacing, gap: 0, angle })) {
          const len = Math.hypot(run.b.x - run.a.x, run.b.y - run.a.y);
          const ux = (run.b.x - run.a.x) / len;
          const uy = (run.b.y - run.a.y) / len;
          // the second layer sits on the first
          const zz = reinZ + (dir === 'y' ? dia : 0);
          splitRun(len, max, dia * 40).forEach(([s, e], k) => {
            const a = { x: run.a.x + ux * s, y: run.a.y + uy * s, z: zz };
            const b = { x: run.a.x + ux * e, y: run.a.y + uy * e, z: zz };
            parts.push({
              roleKey: `rebar/${dir}/${run.row}${run.seg ? `.${run.seg}` : ''}/${k}`,
              catalogItemId: item,
              transform: placeLinear(a, b).transform,
              dims: { kind: 'linear', length: e - s },
              layer: 'reinforcement',
            });
          });
        }
    }
    if (inner && rein.chairs) {
      const b = bounds(inner.outer);
      const step = rein.spacing * 2.5;
      for (let ix = 0, x = b.x0 + step / 2; x < b.x1; ix++, x += step)
        for (let iy = 0, y = b.y0 + step / 2; y < b.y1; iy++, y += step)
          if (inside(inner, x, y))
            parts.push({
              roleKey: `chairs/${ix}/${iy}`,
              catalogItemId: rein.chairs,
              transform: at(x, y, -p.thickness + 12),
              dims: { kind: 'unit' },
              layer: 'reinforcement',
            });
    }
  }

  if (detail && p.forms) {
    const formItem = ctx.catalog.get(p.forms.item);
    const [wide, thin] = profileSize(formItem);
    const max = longestStock(formItem);
    const sign = signedArea(ring) >= 0 ? 1 : -1;
    for (let e = 0; e < ring.length; e++) {
      const a = ring[e]!;
      const b = ring[(e + 1) % ring.length]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1) continue;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      // outward normal: to the right of the edge for a counter-clockwise ring
      const nx = uy * sign;
      const ny = -ux * sign;
      const off = thin / 2;
      const zc = -p.thickness / 2;
      splitRun(len, max, 0).forEach(([s, t], k) => {
        const from = { x: a.x + ux * s + nx * off, y: a.y + uy * s + ny * off, z: zc };
        const to = { x: a.x + ux * t + nx * off, y: a.y + uy * t + ny * off, z: zc };
        parts.push({
          roleKey: `forms/${e}/${k}`,
          catalogItemId: p.forms!.item,
          transform: placeLinear(from, to, { roll: Math.PI / 2 }).transform,
          dims: { kind: 'linear', length: t - s },
          layer: 'forms',
        });
      });
      const stakes = Math.max(2, Math.ceil(len / p.forms.stakeSpacing) + 1);
      for (let k = 0; k < stakes; k++) {
        const along = (len * k) / (stakes - 1);
        const x = a.x + ux * along + nx * (thin + 19);
        const y = a.y + uy * along + ny * (thin + 19);
        parts.push({
          roleKey: `stakes/${e}/${k}`,
          catalogItemId: p.forms.stakeItem,
          transform: placeLinear(
            { x, y, z: -p.thickness - 150 },
            { x, y, z: -p.thickness - 150 + 400 },
          ).transform,
          dims: { kind: 'linear', length: 400 },
          layer: 'forms',
        });
      }
      void wide;
    }
  }
  return { parts, diagnostics: [] };
}

const signedArea = (ring: readonly { x: number; y: number }[]): number =>
  ring.reduce((s, a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    return s + (a.x * b.y - b.x * a.y) / 2;
  }, 0);
const bounds = (ring: readonly { x: number; y: number }[]) => ({
  x0: Math.min(...ring.map((p) => p.x)),
  x1: Math.max(...ring.map((p) => p.x)),
  y0: Math.min(...ring.map((p) => p.y)),
  y1: Math.max(...ring.map((p) => p.y)),
});
function inside(poly: Polygon, x: number, y: number): boolean {
  let c = false;
  const r = poly.outer;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!;
    const b = r[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

export const slabDefinition: AssemblyDefinition<SlabParams> = {
  type: 'slab',
  version: 1,
  paramsSchema: SlabParams as z.ZodType<SlabParams, unknown>,
  migrations: [],
  defaults: () =>
    SlabParams.parse({
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 3048, y: 0 },
          { x: 3048, y: 3048 },
          { x: 0, y: 3048 },
        ],
      },
    }),
  generate: generateSlab,
  footprint: (p) => p.outline,
};
