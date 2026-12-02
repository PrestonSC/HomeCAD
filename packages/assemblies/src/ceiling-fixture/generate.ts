import type { Diagnostic } from '@homecad/core';
import { z } from 'zod';
import { Kit, paletteFrom, shade } from '../furnishing/kit';
import { buildModel, hasModel } from '../furnishing/models';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;

/** The kinds of light a ceiling takes, with what each is made of. A recessed light has no box: it is held to the drywall. */
export const CEILING_KINDS = {
  flush: {
    label: 'Flush-mount light',
    light: 'electrical.light.ceiling-flush',
    box: 'electrical.box.ceiling-4in',
    hole: 108,
  },
  pendant: {
    label: 'Pendant light',
    light: 'electrical.light.pendant',
    box: 'electrical.box.ceiling-4in',
    hole: 108,
  },
  chandelier: {
    label: 'Chandelier',
    light: 'electrical.light.chandelier-6',
    box: 'electrical.box.ceiling-4in',
    hole: 108,
  },
  fan: {
    label: 'Ceiling fan',
    light: 'electrical.light.fan-ceiling',
    box: 'electrical.box.fan-rated',
    hole: 114,
  },
  semiFlush: {
    label: 'Semi-flush light',
    light: 'electrical.light.semi-flush',
    box: 'electrical.box.ceiling-4in',
    hole: 108,
  },
  exhaust: {
    label: 'Bath exhaust fan (no box)',
    light: 'electrical.fan.bath-110cfm',
    box: null,
    hole: 270,
  },
  track: {
    label: 'Track light, 4 ft',
    light: 'electrical.light.track-4ft',
    box: 'electrical.box.ceiling-4in',
    hole: 108,
  },
  smoke: {
    label: 'Smoke and CO alarm',
    light: 'electrical.detector.smoke-co',
    box: 'electrical.box.ceiling-4in',
    hole: 108,
  },
  recessed: {
    label: 'Recessed light, 6 in (no box)',
    light: 'electrical.light.recessed-led-6in',
    box: null,
    hole: 159,
  },
  wafer: {
    label: 'Slim recessed light, 4 in (no box)',
    light: 'electrical.light.wafer-led-4in',
    box: null,
    hole: 108,
  },
  ap: {
    label: 'Wireless access point, U6 Pro (no box)',
    light: 'network.unifi.u6-pro',
    box: null,
    hole: 25,
    hangs: true,
  },
  apLite: {
    label: 'Wireless access point, U6 Lite (no box)',
    light: 'network.unifi.u6-lite',
    box: null,
    hole: 25,
    hangs: true,
  },
} as const;
export type CeilingKind = keyof typeof CEILING_KINDS;
export const CEILING_KIND_IDS = Object.keys(CEILING_KINDS) as [CeilingKind, ...CeilingKind[]];

/**
 * A light in a ceiling, on the ceiling (`host`), in the ceiling's frame: z = 0 is the plane the joists' underside sits on and the finished
 * face is below it. A light with a box has the box fixed beside a joist (a nail-on bracket on `joist`'s side); a recessed light has none and
 * is held to the drywall by its clips. The ceiling cuts its sheets for either.
 */
export const CeilingFixtureParams = z.object({
  kind: z.enum(CEILING_KIND_IDS).default('recessed'),
  /** Where it is in the ceiling's plan. */
  x: z.number().default(0),
  y: z.number().default(0),
  /** The side the joist is on, for a box with a bracket (`+x`: the joist is toward +x), or `none`. */
  joist: z.enum(['none', '+x', '-x', '+y', '-y']).default('none'),
  /** A different model of the same family (a particular ceiling fan from the catalog) in place of the kind's usual one. */
  item: z.string().optional(),
  /** Light colour of the fixture: white, brushed nickel, bronze… (`#rrggbb`). */
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#f4f4f0'),
});
export type CeilingFixtureParams = z.infer<typeof CeilingFixtureParams>;

const T = 2.2; // box wall, mm
const GRAY = '#9a9ea3';

type Host = { drywall?: { item?: string } };

/** Role keys: `light` (the counted light), `box` (the counted box, for a boxed light), `display/…` (what is drawn). */
export function generateCeilingFixture(p: CeilingFixtureParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const base = CEILING_KINDS[p.kind];
  // a chosen fan (or other model) must be one that is tagged for this kind
  const chosen = p.item ? ctx.catalog.get(p.item) : undefined;
  const spec =
    chosen?.unit?.size && p.kind === 'fan' && chosen.tags?.includes('ceiling-fan')
      ? { ...base, light: chosen.id }
      : base;
  const lightItem = ctx.catalog.get(spec.light);
  if (!lightItem?.unit?.size) {
    diagnostics.push({
      severity: 'error',
      code: 'CEILING_FIXTURE_NO_ITEM',
      message: `“${spec.light}” is not in the catalog`,
    });
    return { parts, diagnostics };
  }
  const host = (Object.values(ctx.deps)[0]?.params ?? {}) as Host;
  const t = ctx.catalog.get(host.drywall?.item ?? 'drywall.regular.5_8')?.sheet?.thickness ?? 15.9;
  const face = -t; // the finished face of the ceiling
  const at = { x: p.x, y: p.y };
  const rot0 = { x: 0, y: 0, z: 0, w: 1 };
  parts.push({
    roleKey: 'light',
    catalogItemId: spec.light,
    transform: { position: { x: at.x, y: at.y, z: face }, rotation: rot0 },
    dims: { kind: 'unit' },
    layer: 'electrical',
    // three connectors: hot, neutral and ground to the fixture's leads
    ...(ctx.catalog.get('electrical.connector.wire-nut-pack')
      ? {
          fastening: {
            rules: [
              {
                catalogItemId: 'electrical.connector.wire-nut-pack',
                pattern: 'count',
                value: 3 / 100,
              },
            ],
          } as never,
        }
      : {}),
  });
  // the light itself, hung from the face of the ceiling
  const size = lightItem.unit.size;
  const model = lightItem.unit.model;
  if (model && hasModel(model) && ctx.lod !== 'massing') {
    const isRecessed = spec.box === null && !('hangs' in spec);
    parts.push(
      ...buildModel(
        model,
        { w: size.x, d: size.y, h: size.z },
        paletteFrom(p.color, false),
        {},
        // a hanging light's top is on the ceiling; a recessed trim's bottom is at it
        { x: at.x, y: at.y, z: isRecessed ? face : face - size.z },
      ),
    );
  }
  if (spec.box) {
    const boxItem = ctx.catalog.get(spec.box);
    const bs = boxItem?.unit?.size;
    parts.push({
      roleKey: 'box',
      catalogItemId: spec.box,
      transform: { position: { x: at.x, y: at.y, z: face }, rotation: rot0 },
      dims: { kind: 'unit' },
      layer: 'electrical',
    });
    if (bs && ctx.lod !== 'massing') {
      // an octagon box, 4 in across (a fan box a little wider and deeper), open to the room, its front flush with the finished face,
      // standing up into the joist bay; eight walls, a back, a nail-on bracket toward the joist and the cable knockouts
      const d = bs.z;
      const r = bs.x / 2 / Math.cos(Math.PI / 8); // circumradius: the flats are `bs.x` apart
      const k = new Kit();
      const ring = Array.from({ length: 8 }, (_, i) => {
        const a = (i + 0.5) * (Math.PI / 4);
        return { x: Math.cos(a) * r, y: Math.sin(a) * r, a };
      });
      ring.forEach((v, i) => {
        const w = ring[(i + 1) % 8]!;
        const mid = (v.a + w.a) / 2;
        k.bar(
          'box-wall',
          'satin',
          GRAY,
          { x: at.x + v.x, y: at.y + v.y, z: face + d / 2 },
          { x: at.x + w.x, y: at.y + w.y, z: face + d / 2 },
          d,
          T,
          // the wall's sheet faces outward; it stands up from the face
          { x: Math.cos(mid), y: Math.sin(mid), z: 0 },
        );
      });
      k.disc('box-back', 'satin', GRAY, at.x, at.y, r, face + d - T, face + d, 8);
      k.disc(
        'box-knockout',
        'matte',
        shade(GRAY, 0.78),
        at.x + r * 0.45,
        at.y,
        6,
        face + d - T - 0.3,
        face + d + 0.3,
        14,
      );
      k.disc('box-screw', 'metal', '#b9bcc0', at.x, at.y, 2, face - 0.5, face + 4, 8);
      if (p.joist !== 'none') {
        const dir =
          p.joist === '+x'
            ? [1, 0]
            : p.joist === '-x'
              ? [-1, 0]
              : p.joist === '+y'
                ? [0, 1]
                : [0, -1];
        // the bracket: a tab out to the joist's side, with a nail through it
        const tx = at.x + dir[0]! * (bs.x / 2);
        const ty = at.y + dir[1]! * (bs.x / 2);
        k.box(
          'bracket',
          'satin',
          GRAY,
          Math.min(tx, tx + dir[0]! * 14) - (dir[0] === 0 ? 10 : 0),
          Math.min(ty, ty + dir[1]! * 14) - (dir[1] === 0 ? 10 : 0),
          face + d - 22,
          Math.max(tx, tx + dir[0]! * 14) + (dir[0] === 0 ? 10 : 0),
          Math.max(ty, ty + dir[1]! * 14) + (dir[1] === 0 ? 10 : 0),
          face + d - 6,
        );
        k.bar(
          'nail',
          'metal',
          '#b9bcc0',
          { x: tx + dir[0]! * 2, y: ty + dir[1]! * 2, z: face + d - 14 },
          { x: tx + dir[0]! * 40, y: ty + dir[1]! * 40, z: face + d - 14 },
          3.4,
          3.4,
          { x: 0, y: 0, z: 1 },
        );
      }
      parts.push(...k.parts);
    }
  }
  // a fan shakes and weighs 35 lb or more: its box must be fan-rated and fixed to framing, not hung from the drywall
  if (p.kind === 'fan' && p.joist === 'none')
    diagnostics.push({
      severity: 'warning',
      code: 'CEILING_FAN_UNBRACED',
      message:
        'A ceiling fan is not fixed to a joist: a fan-rated box has to be screwed to framing, or to a brace between two joists (NEC 314.27(C))',
    });
  // not over the edge of the room's drywall is the ceiling's business; here only what the fixture itself can tell
  void IN;
  return { parts, diagnostics };
}

export const ceilingFixtureDefinition: AssemblyDefinition<CeilingFixtureParams> = {
  type: 'ceilingFixture',
  version: 1,
  paramsSchema: CeilingFixtureParams as z.ZodType<CeilingFixtureParams, unknown>,
  migrations: [],
  defaults: () => CeilingFixtureParams.parse({}),
  generate: generateCeilingFixture,
};
