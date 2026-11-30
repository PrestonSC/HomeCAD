import { discOutline, displayLayer, stripOutline } from '../lib/display';
import { TRANSFORM_IDENTITY, type PartDims } from '@homecad/core';
import type { z } from 'zod';
import { placeLinear } from '../lib/layout';
import { longestStock, profileSize, splitRun } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';
import { FootingParams, TUBE_BY_DIAMETER } from './params';

const at = (x: number, y: number, z: number) => ({
  position: { x, y, z },
  rotation: TRANSFORM_IDENTITY.rotation,
});
const bulk = (mm3: number): PartDims => ({ kind: 'bulk', volume: { mode: 'explicit', mm3 } });

/** The form tube closest to a hole diameter. */
export function tubeFor(diameter: number): string {
  let best = TUBE_BY_DIAMETER[0]!;
  for (const t of TUBE_BY_DIAMETER)
    if (Math.abs(t[0] - diameter) < Math.abs(best[0] - diameter)) best = t;
  return best[1];
}

/** Role keys: pier: `concrete`, `gravel`, `tube/<k>`; strip: `concrete/<seg>`, `rebar/<bar>/<seg>/<piece>`. */
export function generateFooting(p: FootingParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  if (p.kind === 'pier') {
    const r = p.diameter / 2;
    const disc = Math.PI * r * r;
    // the concrete fills the hole above the gravel, up to the ground
    parts.push({
      roleKey: 'concrete',
      catalogItemId: p.concreteItem,
      transform: at(0, 0, -p.depth + p.gravelBase),
      dims: bulk(disc * (p.depth - p.gravelBase + p.above)),
      layer: 'concrete',
    });
    parts.push(
      displayLayer(
        'concrete',
        'concrete',
        discOutline(r),
        -p.depth + p.gravelBase,
        p.depth - p.gravelBase + p.above,
        'concrete',
      ),
    );
    if (p.gravelBase > 0)
      parts.push({
        roleKey: 'gravel',
        catalogItemId: p.gravelItem,
        transform: at(0, 0, -p.depth),
        dims: bulk(disc * p.gravelBase),
        layer: 'base',
      });
    if (p.gravelBase > 0)
      parts.push(displayLayer('gravel', 'gravel', discOutline(r), -p.depth, p.gravelBase, 'base'));
    if (ctx.lod !== 'massing') {
      const tubeItem = p.tubeItem ?? tubeFor(p.diameter);
      const max = longestStock(ctx.catalog.get(tubeItem), 1219.2);
      const top = p.above;
      const bottom = -p.depth + p.gravelBase;
      splitRun(top - bottom, max, 0).forEach(([s, e], k) => {
        parts.push({
          roleKey: `tube/${k}`,
          catalogItemId: tubeItem,
          transform: placeLinear({ x: 0, y: 0, z: bottom + s }, { x: 0, y: 0, z: bottom + e })
            .transform,
          dims: { kind: 'linear', length: e - s },
          layer: 'concrete',
        });
      });
    }
    return { parts, diagnostics: [] };
  }

  const rebarItem = ctx.catalog.get(p.rebar.item);
  const max = longestStock(rebarItem, 6096);
  const dia = profileSize(rebarItem)[0];
  for (let s = 0; s < p.path.length - 1; s++) {
    const a = p.path[s]!;
    const b = p.path[s + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1) continue;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    parts.push({
      roleKey: `concrete/${s}`,
      catalogItemId: p.concreteItem,
      transform: at(a.x, a.y, -p.depth),
      dims: bulk(len * p.width * p.thickness),
      layer: 'concrete',
    });
    parts.push(
      displayLayer(
        `concrete/${s}`,
        'concrete',
        stripOutline(a, b, p.width),
        -p.depth,
        p.thickness,
        'concrete',
      ),
    );
    if (ctx.lod === 'massing') continue;
    for (let bar = 0; bar < p.rebar.count; bar++) {
      const across = p.rebar.count === 1 ? 0 : (bar / (p.rebar.count - 1) - 0.5) * (p.width - 150);
      const z = -p.depth + 75;
      splitRun(len, max, dia * 40).forEach(([from, to], k) => {
        const o = { x: -uy * across, y: ux * across };
        parts.push({
          roleKey: `rebar/${bar}/${s}/${k}`,
          catalogItemId: p.rebar.item,
          transform: placeLinear(
            { x: a.x + ux * from + o.x, y: a.y + uy * from + o.y, z },
            { x: a.x + ux * to + o.x, y: a.y + uy * to + o.y, z },
          ).transform,
          dims: { kind: 'linear', length: to - from },
          layer: 'reinforcement',
        });
      });
    }
  }
  return { parts, diagnostics: [] };
}

export const footingDefinition: AssemblyDefinition<FootingParams> = {
  type: 'footing',
  version: 1,
  paramsSchema: FootingParams as z.ZodType<FootingParams, unknown>,
  migrations: [],
  defaults: (ctx) =>
    FootingParams.parse({ kind: 'pier', depth: ctx.settings.defaults.frostDepth ?? 914.4 }),
  generate: generateFooting,
};
