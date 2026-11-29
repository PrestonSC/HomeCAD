import { bandAroundPath, polygonArea } from '@homecad/geometry';
import { z } from 'zod';
import { generatePatio, PatioParams } from '../patio/generate';
import type { AssemblyDefinition, GenContext, GenResult } from '../types';

const IN = 25.4;
const Pt = z.object({ x: z.number(), y: z.number() });

/** A walkway or driveway: the surface and base of a patio, laid along a centre line with a width. */
export const PathParams = PatioParams.omit({ outline: true }).extend({
  centerline: z.array(Pt).min(2),
  width: z
    .number()
    .positive()
    .default(36 * IN),
});
export type PathParams = z.infer<typeof PathParams>;

/** The patio generator's role keys, on the band round the centre line. */
export function generatePath(p: PathParams, ctx: GenContext): GenResult {
  const { centerline, width, ...rest } = p;
  const bands = bandAroundPath(centerline, width);
  const band = bands.sort((a, b) => polygonArea(b) - polygonArea(a))[0];
  if (!band)
    return {
      parts: [],
      diagnostics: [{ severity: 'error', code: 'PATH_EMPTY', message: 'The path has no length' }],
    };
  return generatePatio(
    PatioParams.parse({ ...rest, outline: { outer: band.outer.map((q) => ({ x: q.x, y: q.y })) } }),
    ctx,
  );
}

export const pathDefinition: AssemblyDefinition<PathParams> = {
  type: 'path',
  version: 1,
  paramsSchema: PathParams as z.ZodType<PathParams, unknown>,
  migrations: [],
  defaults: () =>
    PathParams.parse({
      centerline: [
        { x: 0, y: 0 },
        { x: 3048, y: 0 },
      ],
    }),
  generate: generatePath,
};
