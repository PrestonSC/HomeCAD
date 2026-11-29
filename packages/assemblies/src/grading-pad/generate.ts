import { TRANSFORM_IDENTITY, transformPoint, type Diagnostic } from '@homecad/core';
import { cutFill } from '@homecad/site';
import { z } from 'zod';
import type { AssemblyDefinition, GenContext, GenResult } from '../types';

const CUYD = 764_554_857.984;
const Pt = z.object({ x: z.number(), y: z.number() });

/** A level pad cut or filled into the ground. `elevation` is the finished height in the world (the ground's z). */
export const GradingPadParams = z.object({
  outline: z.object({ outer: z.array(Pt).min(3), holes: z.array(z.array(Pt).min(3)).optional() }),
  elevation: z.number().default(0),
  fillItem: z.string().default('aggregate.fill-dirt'),
  /** Size of the cells the ground is sampled at. */
  step: z.number().positive().default(250),
});
export type GradingPadParams = z.infer<typeof GradingPadParams>;

/**
 * Role keys: `fill` (bulk, the soil to bring in). The soil to cut is not bought: it is reported as an info diagnostic
 * (`GRADING_CUT`) with the volume to haul away. Daylight slopes round the pad are not modelled yet.
 */
export function generateGradingPad(p: GradingPadParams, ctx: GenContext): GenResult {
  const diagnostics: Diagnostic[] = [];
  const ground = {
    elevationAt: (x: number, y: number): number => {
      const w = transformPoint(ctx.world, { x, y, z: 0 });
      return ctx.site.elevationAt(w.x, w.y) - ctx.world.position.z;
    },
  };
  const r = cutFill(ground, p.outline, p.elevation - ctx.world.position.z, p.step);
  const yd = (mm3: number): string => (Math.round((mm3 / CUYD) * 100) / 100).toString();
  if (r.cut > 0)
    diagnostics.push({
      severity: 'info',
      code: 'GRADING_CUT',
      message: `Cut ${yd(r.cut)} cu yd of soil to haul away`,
    });
  const parts =
    r.fill > 0
      ? [
          {
            roleKey: 'fill',
            catalogItemId: p.fillItem,
            transform: { position: { x: 0, y: 0, z: 0 }, rotation: TRANSFORM_IDENTITY.rotation },
            dims: { kind: 'bulk' as const, volume: { mode: 'explicit' as const, mm3: r.fill } },
            layer: 'grading',
          },
        ]
      : [];
  return { parts, diagnostics };
}

export const gradingPadDefinition: AssemblyDefinition<GradingPadParams> = {
  type: 'gradingPad',
  version: 1,
  paramsSchema: GradingPadParams as z.ZodType<GradingPadParams, unknown>,
  migrations: [],
  defaults: () =>
    GradingPadParams.parse({
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 3048, y: 0 },
          { x: 3048, y: 3048 },
          { x: 0, y: 3048 },
        ],
      },
    }),
  generate: generateGradingPad,
  footprint: (p) => p.outline,
};
