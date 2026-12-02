import type { Diagnostic } from '@homecad/core';
import { z } from 'zod';
import headers from '../../data/span-tables/irc-headers.json';
import { nominalOf } from '../lib/span-tables';
import { paletteFrom } from '../furnishing/kit';
import { buildModel, hasModel } from '../furnishing/models';
import { placeLinear } from '../lib/layout';
import { profileSize } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;

export const HEADER_TABLE = headers;

const HEADER_SIZES = ['2x6', '2x8', '2x10', '2x12'] as const;

/**
 * The header's lumber: the one chosen, or with `auto` the smallest of 2x6 to 2x12 that the span table (unverified) rates for this opening
 * with this many plies (the table is for two plies; more plies carry proportionally more). A span past 2x12 still gets a 2x12 and the
 * undersized warning.
 */
export function headerItemFor(p: {
  roughWidth: number;
  header: OpeningParamsIn['header'];
}): string {
  if (!p.header.auto) return p.header.item;
  const span = headers.twoPly as Record<string, number>;
  const k = Math.max(1, p.header.plies / 2);
  const size = HEADER_SIZES.find((n) => p.roughWidth <= (span[n] ?? 0) * k) ?? '2x12';
  return `lumber.spf.${size}`;
}
type OpeningParamsIn = { header: { item: string; plies: number; auto: boolean } };

/**
 * A door or window in a wall. It is built on the wall (`host`), in the wall's frame: x along the wall, y across it (interior +y),
 * z up from the wall's base. The wall frames round it; the opening itself is the fixture and its trim.
 */
export const OpeningParams = z.object({
  kind: z.enum(['door', 'window', 'cased']).default('door'),
  /** Along the wall from its start to the middle of the rough opening. */
  offset: z.number().default(914.4),
  /** Bottom of the rough opening above the wall's base (0 for a door). */
  sillHeight: z.number().min(0).default(0),
  roughWidth: z
    .number()
    .positive()
    .default(38 * IN),
  roughHeight: z
    .number()
    .positive()
    .default(82 * IN),
  header: z
    .object({
      item: z.string().default('lumber.spf.2x8'),
      plies: z.number().int().min(1).max(4).default(2),
      /** Size the header from the opening's width (the smallest 2x6 to 2x12 the span table rates for it); off keeps `item`. */
      auto: z.boolean().default(true),
    })
    .default({ item: 'lumber.spf.2x8', plies: 2, auto: true }),
  fixtureItemId: z.string().optional(),
  /** Which side a door is hinged (seen from the room). */
  hinge: z.enum(['left', 'right']).default('right'),
  /** The frame colour, when it is not the product's own. */
  frameColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .default(null),
  trim: z
    .object({
      casingItem: z.string().nullable().default('trim.casing-2_25'),
      interior: z.boolean().default(true),
    })
    .default({ casingItem: 'trim.casing-2_25', interior: true }),
});
export type OpeningParams = z.infer<typeof OpeningParams>;

/** The door or window unit that goes in a rough opening of this size, when none is named. */
export function defaultFixture(kind: 'door' | 'window' | 'cased', roughWidth: number): string {
  if (kind === 'door')
    return roughWidth > 60 * IN ? 'door.french.double-60x80' : 'door.prehung.interior-36x80';
  return roughWidth > 54 * IN
    ? 'window.vinyl.60x48-slider'
    : roughWidth > 42 * IN
      ? 'window.vinyl.48x48'
      : 'window.vinyl.36x36';
}

/** Role keys: `fixture`, `trim/<side>/casing/<head|left|right>` (the framing round it is the wall's: `opening:<id>/…`). */
export function generateOpening(p: OpeningParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const zb = p.sillHeight;
  const fixture = p.fixtureItemId ?? defaultFixture(p.kind, p.roughWidth);
  // an outside opening (its wall has sheathing) is flashed with self-adhesive tape round the rough opening (sill, jambs and head, with the
  // overlaps), and an outside door also needs weatherstripping and a sweep
  const outside = (
    (Object.values(ctx.deps)[0]?.params as { layers?: Array<{ kind?: string }> } | undefined)
      ?.layers ?? []
  ).some((l) => l.kind === 'sheathing');
  const rules: Array<{ catalogItemId: string; pattern: 'count'; value: number }> = [];
  if (outside && p.kind !== 'cased') {
    if (ctx.catalog.get('hardware.flashing.tape-4in'))
      rules.push({
        catalogItemId: 'hardware.flashing.tape-4in',
        pattern: 'count',
        // the perimeter and a quarter more for the overlaps, as a part of a 75 ft roll
        value: (2 * (p.roughWidth + p.roughHeight) * 1.25) / (75 * 304.8),
      });
    if (p.kind === 'door' && ctx.catalog.get('building.weatherstrip.door-kit'))
      rules.push({ catalogItemId: 'building.weatherstrip.door-kit', pattern: 'count', value: 1 });
  }
  // a cased opening is an open doorway: framed and trimmed, with no door in it
  if (p.kind !== 'cased')
    parts.push({
      roleKey: 'fixture',
      catalogItemId: fixture,
      transform: { position: { x: p.offset, y: 0, z: zb }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      dims: { kind: 'unit' },
      layer: 'fixture',
      ...(rules.length > 0 ? { fastening: { rules } as never } : {}),
    });
  // a model draws it in detail (frame, sashes, glass, grilles, hardware, panels); the counted unit is then not drawn
  const item = ctx.catalog.get(fixture);
  const model = item?.unit?.model;
  const unitSize = item?.unit?.size;
  if (p.kind !== 'cased' && model && unitSize && hasModel(model) && ctx.lod !== 'massing')
    parts.push(
      ...buildModel(
        model,
        { w: unitSize.x, d: unitSize.y, h: unitSize.z },
        paletteFrom(p.frameColor ?? item.appearance?.color ?? '#f4f4f2', false),
        { hinge: p.hinge },
        { x: p.offset, y: 0, z: zb },
      ),
    );
  if (p.kind === 'window' && p.sillHeight < 1)
    diagnostics.push({
      severity: 'warning',
      code: 'WINDOW_AT_FLOOR',
      message: 'A window with its sill on the floor is unusual: check the sill height',
    });
  if (p.kind !== 'window' && p.sillHeight > 1)
    diagnostics.push({
      severity: 'info',
      code: 'DOOR_RAISED',
      message: 'A door with a raised sill needs steps',
    });
  if (p.kind === 'window' && ctx.lod !== 'massing') {
    // egress for bedroom windows is the user's call: say what a clear opening of this size is
    const clearArea = (p.roughWidth * p.roughHeight) / (IN * IN * 144);
    if (clearArea < 5.7 && p.roughHeight > 20 * IN)
      diagnostics.push({
        severity: 'info',
        code: 'WINDOW_EGRESS',
        message: `This window is ${clearArea.toFixed(1)} sq ft: a bedroom window needs 5.7 sq ft clear to open`,
      });
  }
  const span = HEADER_TABLE.twoPly as Record<string, number>;
  const size = nominalOf(headerItemFor(p));
  const allowed = size ? span[size] : undefined;
  if (allowed !== undefined && p.roughWidth > allowed * Math.max(1, p.header.plies / 2))
    diagnostics.push({
      severity: 'warning',
      code: 'HEADER_UNDERSIZED',
      message: `A ${p.header.plies}-ply ${size} header is rated for about ${Math.round(allowed / IN)}" here; this opening is ${Math.round(p.roughWidth / IN)}" (the table is unverified: check it with the local code)`,
    });
  // a drip cap over the head of an outside opening sheds water off the trim
  if (outside && p.kind !== 'cased' && ctx.catalog.get('trim.drip-cap-2')) {
    const hostParams = Object.values(ctx.deps)[0]?.params as Record<string, unknown> | undefined;
    const studDepth = profileSize(
      ctx.catalog.get(String(hostParams?.['studItem'] ?? 'lumber.spf.2x4')),
    )[0];
    const y = -(studDepth / 2 + 12.7 + 14);
    const z = zb + p.roughHeight + 60;
    const x0 = p.offset - p.roughWidth / 2 - 50;
    const x1 = p.offset + p.roughWidth / 2 + 50;
    parts.push({
      roleKey: 'trim/exterior/drip-cap',
      catalogItemId: 'trim.drip-cap-2',
      transform: placeLinear({ x: x0, y, z }, { x: x1, y, z }).transform,
      dims: { kind: 'linear', length: x1 - x0 },
      layer: 'trim',
    });
  }
  if (p.trim.casingItem && ctx.lod !== 'massing') {
    const hostParams = Object.values(ctx.deps)[0]?.params as Record<string, unknown> | undefined;
    const studDepth = profileSize(
      ctx.catalog.get(String(hostParams?.['studItem'] ?? 'lumber.spf.2x4')),
    )[0];
    const [cw, ct] = profileSize(ctx.catalog.get(p.trim.casingItem));
    const side = p.trim.interior ? 1 : -1;
    const y = side * (studDepth / 2 + 12.7 + ct / 2);
    const left = p.offset - p.roughWidth / 2 - cw / 2;
    const right = p.offset + p.roughWidth / 2 + cw / 2;
    const top = zb + p.roughHeight;
    const name = p.trim.interior ? 'interior' : 'exterior';
    parts.push(
      {
        roleKey: `trim/${name}/casing/left`,
        catalogItemId: p.trim.casingItem,
        transform: placeLinear({ x: left, y, z: zb }, { x: left, y, z: top }).transform,
        dims: { kind: 'linear', length: p.roughHeight },
        layer: 'trim',
      },
      {
        roleKey: `trim/${name}/casing/right`,
        catalogItemId: p.trim.casingItem,
        transform: placeLinear({ x: right, y, z: zb }, { x: right, y, z: top }).transform,
        dims: { kind: 'linear', length: p.roughHeight },
        layer: 'trim',
      },
      {
        roleKey: `trim/${name}/casing/head`,
        catalogItemId: p.trim.casingItem,
        transform: placeLinear(
          { x: left - cw / 2, y, z: top + cw / 2 },
          { x: right + cw / 2, y, z: top + cw / 2 },
        ).transform,
        dims: { kind: 'linear', length: right - left + cw },
        layer: 'trim',
      },
    );
  }
  return { parts, diagnostics };
}

export const openingDefinition: AssemblyDefinition<OpeningParams> = {
  type: 'opening',
  version: 1,
  paramsSchema: OpeningParams as z.ZodType<OpeningParams, unknown>,
  migrations: [],
  defaults: () => OpeningParams.parse({}),
  generate: generateOpening,
};
