import type { Diagnostic, PartOp } from '@homecad/core';
import { bounds, clipSegment, type Polygon } from '@homecad/geometry';
import { z } from 'zod';
import { longestStock, profileSize, splitRun } from '../lib/stock';
import { findSurfaces, inFrame, planePoint, surfaceDependencies } from '../lib/surfaces';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

/**
 * Trim along wall faces: baseboard, crown, chair rail. On every face it runs along a horizontal line the trim's width
 * from the bottom (or top) edge, stops where the face stops (a doorway), is mitred where it meets the end of a face (a room
 * corner), and is cut into pieces of the longest length the catalog sells.
 */
export const TrimRunParams = z.object({
  surfaces: z.array(z.string()).default([]),
  item: z.string().default('trim.baseboard-5_25'),
  /** Measure from the bottom edge of each face or from its top. */
  from: z.enum(['bottom', 'top']).default('bottom'),
  /** How far the trim's nearest edge is from that edge: 0 for baseboard on the floor, a chair rail's 36". */
  offset: z.number().min(0).default(0),
  /** Mitre the ends that are at the end of a face (the corner of the room). Other ends are cut square. */
  miter: z.boolean().default(true),
  color: z.string().optional(),
  colorName: z.string().optional(),
});
export type TrimRunParams = z.infer<typeof TrimRunParams>;

/** Role keys: `run/<surface>/<segment>/<piece>`. */
export function generateTrimRun(p: TrimRunParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const { found, missing } = findSurfaces(p.surfaces, ctx);
  for (const m of missing)
    diagnostics.push({
      severity: 'warning',
      code: 'FINISH_SURFACE_MISSING',
      message: `The surface “${m}” is gone: it has no trim`,
    });
  const item = ctx.catalog.get(p.item);
  if (!item?.profile) {
    diagnostics.push({
      severity: 'error',
      code: 'TRIM_NO_ITEM',
      message: `“${p.item}” is not a trim board in the catalog`,
    });
    return { parts, diagnostics };
  }
  const [width, thickness] = profileSize(item);
  const max = longestStock(item, 2438.4);
  found.forEach((f, si) => {
    if (f.surface.kind !== 'wall') {
      diagnostics.push({
        severity: 'info',
        code: 'TRIM_NOT_A_WALL',
        message: `${f.surface.label ?? f.id} is not a wall: no trim run`,
      });
      return;
    }
    const region: Polygon = f.surface.outline;
    const b = bounds(region.outer);
    const y = p.from === 'bottom' ? b.y0 + p.offset + width / 2 : b.y1 - p.offset - width / 2;
    const frame = inFrame(ctx.world, f.world);
    const segments = clipSegment(region, { x: b.x0 - 1, y }, { x: b.x1 + 1, y });
    segments.forEach(([s, e], seg) => {
      const a = Math.min(s.x, e.x);
      const z = Math.max(s.x, e.x);
      const len = z - a;
      if (len < 25) return;
      // the ends of a face are the corners of the room; the ends beside an opening are square
      const mitreStart = p.miter && Math.abs(a - b.x0) < 1;
      const mitreEnd = p.miter && Math.abs(z - b.x1) < 1;
      const pieces = splitRun(len, max, 0);
      pieces.forEach(([ps, pe], k) => {
        const ops: PartOp[] = [];
        // the back of the board is the long side of the cut, so the two boards of an inside corner meet
        if (k === 0 && mitreStart)
          ops.push({ op: 'miter', end: 'start', angle: Math.PI / 4, axis: 'thickness' });
        if (k === pieces.length - 1 && mitreEnd)
          ops.push({ op: 'miter', end: 'end', angle: -Math.PI / 4, axis: 'thickness' });
        const at = planePoint(frame, a + ps, y, thickness / 2);
        parts.push({
          roleKey: `run/${si}/${seg}/${k}`,
          catalogItemId: p.item,
          transform: { position: at, rotation: frame.rotation },
          dims: { kind: 'linear', length: pe - ps },
          ...(ops.length ? { ops } : {}),
          layer: 'trim',
          ...(p.color
            ? {
                finish: [
                  {
                    catalogItemId: p.item,
                    color: p.color,
                    ...(p.colorName ? { colorName: p.colorName } : {}),
                  },
                ],
              }
            : {}),
        });
      });
    });
  });
  return { parts, diagnostics };
}

export const trimRunDefinition: AssemblyDefinition<TrimRunParams> = {
  type: 'trimRun',
  version: 1,
  paramsSchema: TrimRunParams as z.ZodType<TrimRunParams, unknown>,
  migrations: [],
  defaults: () => TrimRunParams.parse({}),
  dependencies: surfaceDependencies,
  generate: generateTrimRun,
};
